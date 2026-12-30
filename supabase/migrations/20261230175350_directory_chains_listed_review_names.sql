-- Directory: chains count as basic listings (the earlier pick: "chains as basic listings with a Locally owned
-- filter"). Explore keeps national chains off its food map (status hidden, chain true, no note); the directory
-- now lists them, tagged as not locally owned. Ones hidden for a reason (closed, inside the zoo) stay out.
-- Reviews show a first name and last initial ("Sam T."), not a full name.

create or replace function private.directory_listed(p public.places) returns boolean
language sql immutable set search_path = '' as $$
  select coalesce(p.directory_visible, false)
    and ((p.kind <> 'business' and (p.status = 'active' or (p.status = 'hidden' and coalesce(p.chain, false) and p.note is null)))
      or (p.kind = 'business' and p.status = 'listed'));
$$;

/** "Sam T." from "Sam Taylor"; "Sam" from "Sam"; "A member" when there's no name. */
create or replace function private.review_name(n text) returns text
language sql immutable set search_path = '' as $$
  select case
    when nullif(btrim(n), '') is null then 'A member'
    when split_part(btrim(regexp_replace(n, '\s+', ' ', 'g')), ' ', 2) = '' then btrim(n)
    else split_part(btrim(regexp_replace(n, '\s+', ' ', 'g')), ' ', 1) || ' '
      || upper(left(split_part(btrim(regexp_replace(n, '\s+', ' ', 'g')), ' ', 2), 1)) || '.'
  end;
$$;

create or replace function public.directory_business(p_slug text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  p public.places;
  twin text;
  me uuid := auth.uid();
  staff boolean := private.is_staff();
begin
  if not private.directory_open() then return null; end if;
  select * into p from public.places where slug = p_slug;
  if p.id is null then return null; end if;
  if p.redirect_to_slug is not null then return jsonb_build_object('redirect', p.redirect_to_slug); end if;
  if not private.directory_listed(p) then
    -- A second copy of a place (or one only in Explore's hidden list): send people to the copy that's listed.
    select q.slug into twin from public.places q
    where q.id <> p.id and private.directory_listed(q) and p.lat is not null and q.lat is not null
      and abs(q.lat - p.lat) < 0.0007 and abs(q.lng - p.lng) < 0.0009 and private.place_key(q.name) = private.place_key(p.name)
    limit 1;
    return case when twin is null then null else jsonb_build_object('redirect', twin) end;
  end if;
  return private.directory_card(p) || jsonb_build_object(
    'description', p.description, 'email', p.email, 'hours', p.hours, 'opening_hours', p.opening_hours,
    'social', p.social_links, 'cover', p.cover_image_url, 'photos', p.photos, 'deals', p.deals,
    'opened_on', p.opened_on, 'opened_precision', p.opened_precision,
    'claimed', p.claim_status = 'claimed', 'local_pick', coalesce(p.local_pick, false),
    'category_slug', (select c.slug from public.directory_categories c where c.id = p.directory_category_id),
    'also', (select coalesce(jsonb_agg(jsonb_build_object('slug', c.slug, 'name', c.name) order by c.sort), '[]'::jsonb)
             from public.directory_categories c where c.id = any(p.additional_category_ids) and c.active),
    'neighborhood_slug', (select n.slug from public.neighborhoods n where n.id = p.neighborhood_id),
    'nearby', (select coalesce(jsonb_agg(private.directory_card(x) order by x.is_featured desc, x.name), '[]'::jsonb)
               from public.places x
               where x.id in (select q.id from public.places q
                              where q.id <> p.id and private.directory_listed(q) and q.directory_category_id = p.directory_category_id
                                and q.neighborhood_id is not distinct from p.neighborhood_id
                              order by coalesce(q.is_featured, false) desc, random() limit 6)),
    'price_monthly', (select s.price_monthly from public.directory_settings s where s.id),
    'food', private.place_is_food(p),
    -- Most-recommended dishes, spelled the way most people spelled them.
    'dishes', (select coalesce(jsonb_agg(jsonb_build_object('dish', d.dish, 'count', d.n) order by d.n desc, d.dish), '[]'::jsonb)
               from (select mode() within group (order by r.dish) dish, count(*) n
                     from public.place_reviews r where r.place_id = p.id and not r.hidden and r.dish is not null
                     group by lower(r.dish) order by count(*) desc, lower(r.dish) limit 6) d),
    -- Newest first; your own review (and, for staff, hidden ones) included, marked.
    'review_list', (select coalesce(jsonb_agg(jsonb_build_object(
                      'id', r.id, 'rating', r.rating, 'body', r.body, 'dish', r.dish, 'created_at', r.created_at,
                      'name', private.review_name(pr.display_name), 'mine', r.user_id = me, 'hidden', r.hidden)
                    order by (r.user_id = me) desc, r.created_at desc), '[]'::jsonb)
                    from (select * from public.place_reviews r0
                          where r0.place_id = p.id and (not r0.hidden or r0.user_id = me or staff)
                          order by (r0.user_id = me) desc, r0.created_at desc limit 40) r
                    left join public.profiles pr on pr.id = r.user_id));
end $$;
