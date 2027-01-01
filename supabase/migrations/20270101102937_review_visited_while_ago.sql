-- Reviews: "A while ago" as an answer to "When did you go?", for a visit someone remembers but can't put a day on.
-- It's kept apart from "Rather not say" (no date, no flag) and shows as "Went a while ago".

alter table public.place_reviews add column if not exists visited_while_ago boolean not null default false;

create or replace function private.place_reviews_check() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.body := nullif(btrim(new.body), '');
  new.dish := nullif(btrim(new.dish), '');
  new.updated_at := now();
  -- "A while ago" has no day; picking a day means it isn't "a while ago".
  if new.visited_while_ago then new.visited_on := null; end if;
  -- A visit can't be in the future (a day's grace for time zones).
  if new.visited_on > (now() at time zone 'America/Chicago')::date + 1 then
    raise exception 'Pick the day you went (not a future date).' using errcode = 'check_violation';
  end if;
  -- Members (not staff, not the database itself) can't hide or unhide reviews.
  if current_user in ('authenticated', 'anon') and not private.is_staff() then
    new.hidden := case when tg_op = 'UPDATE' then old.hidden else false end;
    if tg_op = 'UPDATE' and (new.place_id <> old.place_id or new.user_id <> old.user_id) then
      raise exception 'A review stays with its place and author.' using errcode = 'check_violation';
    end if;
  end if;
  if tg_op = 'INSERT' or new.place_id <> old.place_id then
    if not private.place_reviewable(new.place_id) then
      raise exception 'Reviews are for places to eat and drink.' using errcode = 'check_violation';
    end if;
  end if;
  -- Plenty for anyone; stops a runaway script.
  if tg_op = 'INSERT' and (select count(*) from public.place_reviews r
                           where r.user_id = new.user_id and r.created_at > now() - interval '1 day') >= 20 then
    raise exception 'That''s a lot of reviews for one day. Try again tomorrow.' using errcode = 'check_violation';
  end if;
  return new;
end $$;

create or replace function public.directory_business(p_slug text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  p public.places;
  twin text;
  me uuid := auth.uid();
  staff boolean := private.is_staff();
  main uuid;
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
  -- The family this page belongs to: its main listing (itself, or the one it's a branch of).
  main := case when private.directory_branch(p) then p.parent_id else p.id end;
  return private.directory_card(p) || jsonb_build_object(
    'description', p.description, 'email', p.email, 'hours', p.hours, 'opening_hours', p.opening_hours,
    'social', p.social_links, 'cover', p.cover_image_url, 'photos', p.photos, 'deals', p.deals,
    'opened_on', p.opened_on, 'opened_precision', p.opened_precision,
    'claimed', p.claim_status = 'claimed', 'local_pick', coalesce(p.local_pick, false),
    'category_slug', (select c.slug from public.directory_categories c where c.id = p.directory_category_id),
    'also', (select coalesce(jsonb_agg(jsonb_build_object('slug', c.slug, 'name', c.name) order by c.sort), '[]'::jsonb)
             from public.directory_categories c where c.id = any(p.additional_category_ids) and c.active),
    'neighborhood_slug', (select n.slug from public.neighborhoods n where n.id = p.neighborhood_id),
    -- Every location, on a main listing's page (null for a single location).
    'location_list', case when main = p.id and exists (select 1 from public.places k where k.parent_id = p.id and private.directory_listed(k)) then
        (select jsonb_agg(jsonb_build_object(
            'slug', k.slug, 'address', k.address, 'phone', k.phone, 'lat', k.lat, 'lng', k.lng,
            'opening_hours', k.opening_hours, 'website', k.website, 'neighborhood', n.name)
          order by n.name nulls last, k.address nulls last, k.slug)
         from public.places k left join public.neighborhoods n on n.id = k.neighborhood_id
         where (k.id = p.id or k.parent_id = p.id) and private.directory_listed(k)) end,
    -- On a branch's page: its main listing.
    'parent', case when main <> p.id then
        (select jsonb_build_object('slug', m.slug, 'name', m.name,
                  'locations', 1 + (select count(*) from public.places k where k.parent_id = m.id and private.directory_listed(k)))
         from public.places m where m.id = main) end,
    'nearby', (select coalesce(jsonb_agg(private.directory_card(x) order by x.is_featured desc, x.name), '[]'::jsonb)
               from public.places x
               where x.id in (select q.id from public.places q
                              where q.id <> p.id and private.directory_listed(q) and q.directory_category_id = p.directory_category_id
                                and q.neighborhood_id is not distinct from p.neighborhood_id
                                -- Not its own other branches.
                                and q.id <> main and q.parent_id is distinct from main
                              order by coalesce(q.is_featured, false) desc, random() limit 6)),
    'price_monthly', (select s.price_monthly from public.directory_settings s where s.id),
    'food', private.place_is_food(p),
    'price_votes', (select count(*) from public.place_reviews r where r.place_id = p.id and not r.hidden and r.price is not null),
    -- Most-recommended dishes, spelled the way most people spelled them.
    'dishes', (select coalesce(jsonb_agg(jsonb_build_object('dish', d.dish, 'count', d.n) order by d.n desc, d.dish), '[]'::jsonb)
               from (select mode() within group (order by r.dish) dish, count(*) n
                     from public.place_reviews r where r.place_id = p.id and not r.hidden and r.dish is not null
                     group by lower(r.dish) order by count(*) desc, lower(r.dish) limit 6) d),
    -- Newest first; your own review (and, for staff, hidden ones) included, marked.
    'review_list', (select coalesce(jsonb_agg(jsonb_build_object(
                      'id', r.id, 'rating', r.rating, 'body', r.body, 'dish', r.dish, 'created_at', r.created_at,
                      'visited_on', r.visited_on, 'visited_while_ago', r.visited_while_ago, 'price', r.price,
                      'name', private.review_name(pr.display_name), 'mine', r.user_id = me, 'hidden', r.hidden)
                    order by (r.user_id = me) desc, coalesce(r.visited_on, r.created_at::date) desc, r.created_at desc), '[]'::jsonb)
                    from (select * from public.place_reviews r0
                          where r0.place_id = p.id and (not r0.hidden or r0.user_id = me or staff)
                          order by (r0.user_id = me) desc, coalesce(r0.visited_on, r0.created_at::date) desc, r0.created_at desc limit 40) r
                    left join public.profiles pr on pr.id = r.user_id));
end $$;

create or replace function public.my_spots() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  dir boolean := private.directory_open();
begin
  if me is null then return null; end if;
  return jsonb_build_object(
    'to_try', (select coalesce(jsonb_agg(x.item order by x.saved_at desc), '[]'::jsonb) from (
      select s.created_at saved_at, jsonb_build_object(
        'id', s.id, 'kind', 'place', 'ref_id', p.id, 'name', p.name, 'saved_at', s.created_at,
        'slug', case when dir and private.directory_listed(p) then p.slug end,
        'category', (select c.name from public.directory_categories c where c.id = p.directory_category_id),
        'neighborhood', (select n.name from public.neighborhoods n where n.id = p.neighborhood_id),
        'cuisine', p.cuisine, 'place_kind', p.kind, 'address', p.address, 'phone', p.phone, 'website', p.website,
        'food', private.place_is_food(p),
        'lat', round(p.lat::numeric, 5), 'lng', round(p.lng::numeric, 5), 'chain', coalesce(p.chain, false),
        'icon', (select coalesce(c.icon, pc.icon) from public.directory_categories c
                 left join public.directory_categories pc on pc.id = c.parent_id where c.id = p.directory_category_id)) item
      from public.saved_spots s join public.places p on p.id = s.place_id
      where s.user_id = me and p.closed_at is null and (p.status = 'active' or (dir and private.directory_listed(p)))
      union all
      select s.created_at, jsonb_build_object(
        'id', s.id, 'kind', 'activity', 'ref_id', a.id, 'name', a.name, 'saved_at', s.created_at,
        'about', nullif(a.blurb, ''), 'address', nullif(a.address, ''), 'website', a.website)
      from public.saved_spots s join public.activities a on a.id = s.activity_id
      where s.user_id = me) x),
    'reviews', (select coalesce(jsonb_agg(jsonb_build_object(
        'id', r.id, 'place_id', p.id, 'name', p.name, 'slug', case when dir and private.directory_listed(p) then p.slug end,
        'category', (select c.name from public.directory_categories c where c.id = p.directory_category_id),
        'neighborhood', (select n.name from public.neighborhoods n where n.id = p.neighborhood_id),
        'rating', r.rating, 'body', r.body, 'dish', r.dish, 'price', r.price, 'visited_on', r.visited_on, 'visited_while_ago', r.visited_while_ago,
        'created_at', r.created_at, 'hidden', r.hidden)
      order by coalesce(r.visited_on, r.created_at::date) desc, r.created_at desc), '[]'::jsonb)
      from public.place_reviews r join public.places p on p.id = r.place_id
      where r.user_id = me));
end $$;
revoke all on function public.my_spots() from public, anon;
grant execute on function public.my_spots() to authenticated;
