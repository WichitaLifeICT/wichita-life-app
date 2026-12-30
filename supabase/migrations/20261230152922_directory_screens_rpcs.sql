-- Directory screens: what the app reads. Three functions, each answering only while the directory is open to the
-- caller (live, or staff, or a beta tester); everyone else gets null. Directory-only businesses (status 'listed')
-- stay out of the places table's public policy, so these functions are the only way the app sees them.
--   directory_home()      categories and neighborhoods with how many places each has, and the directory settings
--   directory_list(...)   places for a category, a neighborhood, a search, or a mix; Featured first
--   directory_business()  one place's page, with more like it nearby

/** In the directory: listed businesses and the restaurants shown in Explore, one copy of each place. */
create or replace function private.directory_listed(p public.places) returns boolean
language sql immutable set search_path = '' as $$
  select coalesce(p.directory_visible, false)
    and ((p.kind <> 'business' and p.status = 'active') or (p.kind = 'business' and p.status = 'listed'));
$$;

/** A category and the ones under it (Restaurants takes in every cuisine). */
create or replace function private.directory_category_ids(p_slug text) returns uuid[]
language sql stable security definer set search_path = '' as $$
  select array_agg(c.id) from public.directory_categories c
  where c.active and (c.slug = p_slug or c.parent_id in (select k.id from public.directory_categories k where k.slug = p_slug));
$$;

/** The short form of a place, for lists. */
create or replace function private.directory_card(p public.places) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'slug', p.slug, 'name', p.name, 'kind', p.kind,
    'category', (select c.name from public.directory_categories c where c.id = p.directory_category_id),
    'neighborhood', (select n.name from public.neighborhoods n where n.id = p.neighborhood_id),
    'address', p.address, 'phone', p.phone, 'website', p.website,
    'chain', coalesce(p.chain, false), 'featured', coalesce(p.is_featured, false),
    'blurb', p.short_description, 'logo', p.logo_url, 'lat', p.lat, 'lng', p.lng);
$$;

create or replace function public.directory_home() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.directory_open() then return null; end if;
  return (
    with v as (select p.id, p.directory_category_id, p.additional_category_ids, p.neighborhood_id
               from public.places p where private.directory_listed(p))
    select jsonb_build_object(
      'total', (select count(*) from v),
      'settings', (select jsonb_build_object('live', s.live, 'price_monthly', s.price_monthly, 'price_yearly', s.price_yearly,
                     'neighborhood_min', s.neighborhood_min_listings) from public.directory_settings s where s.id),
      'categories', (select coalesce(jsonb_agg(jsonb_build_object(
                       'slug', c.slug, 'name', c.name, 'group', c.grp, 'parent', par.slug, 'icon', c.icon,
                       'count', (select count(*) from v where v.directory_category_id = any(ids.a) or v.additional_category_ids && ids.a))
                     order by c.sort, c.name), '[]'::jsonb)
                     from public.directory_categories c
                     left join public.directory_categories par on par.id = c.parent_id
                     cross join lateral (select private.directory_category_ids(c.slug) a) ids
                     where c.active),
      'neighborhoods', (select coalesce(jsonb_agg(jsonb_build_object('slug', n.slug, 'name', n.name, 'kind', n.kind,
                          'count', (select count(*) from v where v.neighborhood_id = n.id)) order by n.sort), '[]'::jsonb)
                        from public.neighborhoods n where n.active)));
end $$;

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

create or replace function public.directory_business(p_slug text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  p public.places;
  twin text;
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
    'opened_on', p.opened_on, 'claimed', p.claim_status = 'claimed', 'local_pick', coalesce(p.local_pick, false),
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
    'price_monthly', (select s.price_monthly from public.directory_settings s where s.id));
end $$;

revoke all on function public.directory_home() from public;
revoke all on function public.directory_list(text, text, text, boolean, integer, integer) from public;
revoke all on function public.directory_business(text) from public;
grant execute on function public.directory_home() to anon, authenticated;
grant execute on function public.directory_list(text, text, text, boolean, integer, integer) to anon, authenticated;
grant execute on function public.directory_business(text) to anon, authenticated;
