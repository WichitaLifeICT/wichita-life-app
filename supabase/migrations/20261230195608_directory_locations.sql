-- One main listing for a business with several locations (banks and credit unions first): each branch points at its
-- main listing with parent_id. Category lists, search and the category counts show the main listing once, with how
-- many locations it has; its page lists every location. Neighborhood pages still show the branch in that
-- neighborhood, and a branch's own page links back to the main listing.

alter table public.places add column parent_id uuid references public.places (id) on delete set null;
alter table public.places add constraint places_parent_not_self check (parent_id <> id);
create index places_parent on public.places (parent_id) where parent_id is not null;
comment on column public.places.parent_id is 'Main listing this location belongs to (one header for all of a bank''s branches).';

/** Whether a listed place is a branch shown under a listed main listing (so lists show the main listing instead). */
create or replace function private.directory_branch(p public.places) returns boolean
language sql stable security definer set search_path = '' as $$
  select p.parent_id is not null
     and exists (select 1 from public.places m where m.id = p.parent_id and private.directory_listed(m));
$$;

/** The short form of a place, for lists: with how many locations a main listing has. */
create or replace function private.directory_card(p public.places) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'id', p.id, 'slug', p.slug, 'name', p.name, 'kind', p.kind,
    'category', (select c.name from public.directory_categories c where c.id = p.directory_category_id),
    'neighborhood', (select n.name from public.neighborhoods n where n.id = p.neighborhood_id),
    'address', p.address, 'phone', p.phone, 'website', p.website,
    'chain', coalesce(p.chain, false), 'featured', coalesce(p.is_featured, false),
    'blurb', p.short_description, 'logo', p.logo_url, 'lat', p.lat, 'lng', p.lng,
    'rating', (select round(avg(r.rating), 1) from public.place_reviews r where r.place_id = p.id and not r.hidden),
    'reviews', (select count(*) from public.place_reviews r where r.place_id = p.id and not r.hidden),
    'price', (select mode() within group (order by r.price) from public.place_reviews r
              where r.place_id = p.id and not r.hidden and r.price is not null),
    'locations', (select count(*) + 1 from public.places k where k.parent_id = p.id and private.directory_listed(k)
                  having count(*) > 0));
$$;

create or replace function public.directory_list(p_category text default null, p_neighborhood text default null,
  p_query text default null, p_local boolean default false, p_limit integer default 60, p_offset integer default 0)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  ids uuid[];
  hood uuid;
  q text := nullif(trim(coalesce(p_query, '')), '');
begin
  if not private.directory_open() then return null; end if;
  if p_category is not null then
    ids := private.directory_category_ids(p_category);
    if ids is null then return jsonb_build_object('total', 0, 'items', '[]'::jsonb); end if;
  end if;
  if p_neighborhood is not null then
    select n.id into hood from public.neighborhoods n where n.slug = p_neighborhood and n.active;
    if hood is null then return jsonb_build_object('total', 0, 'items', '[]'::jsonb); end if;
  end if;
  -- Searched words match literally (a % or _ in the search isn't a wildcard).
  q := replace(replace(replace(q, '\', '\\'), '%', '\%'), '_', '\_');
  return (
    with m as (
      select p.id, coalesce(p.is_featured, false) featured, (q is not null and p.name ilike q || '%') starts,
             p.featured_order forder, lower(p.name) lname
      from public.places p
      left join public.directory_categories c on c.id = p.directory_category_id
      where private.directory_listed(p)
        -- Branches show under their main listing, except on their own neighborhood's page.
        and (hood is not null or not private.directory_branch(p))
        and (ids is null or p.directory_category_id = any(ids) or p.additional_category_ids && ids)
        and (hood is null or p.neighborhood_id = hood)
        and (not coalesce(p_local, false) or not coalesce(p.chain, false))
        and (q is null or p.name ilike '%' || q || '%' or c.name ilike '%' || q || '%'
             or p.short_description ilike '%' || q || '%' or array_to_string(p.cuisine, ' ') ilike '%' || q || '%')
    ), pg as (
      select * from m order by featured desc, starts desc, forder nulls last, lname
      limit least(greatest(coalesce(p_limit, 60), 1), 200) offset greatest(coalesce(p_offset, 0), 0)
    )
    select jsonb_build_object(
      'total', (select count(*) from m),
      'items', coalesce((select jsonb_agg(private.directory_card(p) order by pg.featured desc, pg.starts desc, pg.forder nulls last, pg.lname)
                         from pg join public.places p on p.id = pg.id), '[]'::jsonb)));
end $$;

/** The directory front page: businesses count once (branches under their main listing); neighborhoods count every location. */
create or replace function public.directory_home() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.directory_open() then return null; end if;
  return (
    with every as materialized (select p.id, p.directory_category_id, p.additional_category_ids, p.neighborhood_id, p.parent_id
               from public.places p where private.directory_listed(p)),
    v as materialized (select * from every e where e.parent_id is null or not exists (select 1 from every m where m.id = e.parent_id)),
    cats as materialized (select c.id, c.slug, c.name, c.grp, c.icon, c.sort, c.parent_id,
                                 private.directory_category_ids(c.slug) a
               from public.directory_categories c where c.active)
    select jsonb_build_object(
      'total', (select count(*) from v),
      'settings', (select jsonb_build_object('live', s.live, 'price_monthly', s.price_monthly, 'price_yearly', s.price_yearly,
                     'neighborhood_min', s.neighborhood_min_listings) from public.directory_settings s where s.id),
      'categories', (select coalesce(jsonb_agg(jsonb_build_object(
                       'slug', c.slug, 'name', c.name, 'group', c.grp, 'parent', par.slug, 'icon', c.icon,
                       'count', (select count(*) from v where v.directory_category_id = any(c.a) or v.additional_category_ids && c.a))
                     order by c.sort, c.name), '[]'::jsonb)
                     from cats c
                     left join public.directory_categories par on par.id = c.parent_id),
      'neighborhoods', (select coalesce(jsonb_agg(jsonb_build_object('slug', n.slug, 'name', n.name, 'kind', n.kind,
                          'count', (select count(*) from every e where e.neighborhood_id = n.id)) order by n.sort), '[]'::jsonb)
                        from public.neighborhoods n where n.active)));
end $$;

/** A business's page: a main listing lists all its locations; a branch links back to its main listing. */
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
                      'visited_on', r.visited_on, 'price', r.price,
                      'name', private.review_name(pr.display_name), 'mine', r.user_id = me, 'hidden', r.hidden)
                    order by (r.user_id = me) desc, coalesce(r.visited_on, r.created_at::date) desc, r.created_at desc), '[]'::jsonb)
                    from (select * from public.place_reviews r0
                          where r0.place_id = p.id and (not r0.hidden or r0.user_id = me or staff)
                          order by (r0.user_id = me) desc, coalesce(r0.visited_on, r0.created_at::date) desc, r0.created_at desc limit 40) r
                    left join public.profiles pr on pr.id = r.user_id));
end $$;
