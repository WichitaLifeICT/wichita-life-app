-- A map at the top of each app guide (app.wichitalifeict.com/map/guide/?slug=…, embedded in the guide
-- screen): every spot in the guide that has a pin, in the guide's order, with its section, note, address and
-- link. Pins come from the spot's address like the rest of the map (geocode-addresses), so the guides'
-- addresses are now looked up too; a spot can also carry its own lat/lng in the guide for one the geocoder
-- can't find.

create or replace function public.guide_map(p_slug text)
returns jsonb language sql stable security definer set search_path = public as $$
  with gd as (
    select g.title, g.sections from public.guides g
    where g.slug = p_slug and g.source = 'app' and g.active and not g.archived
    limit 1
  ),
  spot as (
    select s.n as section_no, s.sec->>'title' as section, i.n as item_no, i.item
    from gd
    cross join lateral jsonb_array_elements(case when jsonb_typeof(gd.sections) = 'array' then gd.sections else '[]' end) with ordinality s(sec, n)
    cross join lateral jsonb_array_elements(case when jsonb_typeof(s.sec->'items') = 'array' then s.sec->'items' else '[]' end) with ordinality i(item, n)
  ),
  pinned as (
    select sp.*,
      coalesce(case when jsonb_typeof(sp.item->'lat') = 'number' then (sp.item->>'lat')::float8 end, g.lat) as lat,
      coalesce(case when jsonb_typeof(sp.item->'lng') = 'number' then (sp.item->>'lng')::float8 end, g.lng) as lng
    from spot sp
    left join public.geocodes g
      on g.address_key = private.address_key(nullif(sp.item->>'address', '')) and g.lat is not null
  )
  select jsonb_build_object(
    'title', (select title from gd),
    'items', coalesce((
      select jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
          'section', p.section, 'name', p.item->>'name', 'note', p.item->>'note', 'address', p.item->>'address',
          'url', p.item->>'url', 'link_label', p.item->>'link_label', 'lat', p.lat, 'lng', p.lng))
        order by p.section_no, p.item_no)
      from pinned p where p.lat is not null and p.lng is not null), '[]'::jsonb)
  );
$$;
revoke all on function public.guide_map(text) from public;
grant execute on function public.guide_map(text) to anon, authenticated, service_role;

-- The guides' addresses get pins too (app guides that are up, spots without a pin of their own).
create or replace function public.addresses_to_geocode(max_rows int default 150)
returns table (address_key text, address text)
language sql stable security definer set search_path = public as $$
  with wanted as (
    select e.address from public.events e
    where not e.hidden and e.duplicate_of is null and e.address is not null
      and e.starts_at < now() + interval '60 days' and coalesce(e.ends_at, e.starts_at) > now() - interval '1 day'
    union select w.address from public.weekly_specials w where w.active and not w.pending and w.address is not null
    union select nullif(a.address, '') from public.activities a where a.active
    union select p.address from public.places p where p.status = 'active' and p.lat is null and p.address is not null
    union select h.address from public.holiday_lights h
      where h.active and h.lat is null and h.show_until >= (now() at time zone 'America/Chicago')::date
    union select b.address from public.popup_bars b
      where b.active and b.lat is null and b.show_until >= (now() at time zone 'America/Chicago')::date
    union select nullif(i.item->>'address', '') from public.guides g
      cross join lateral jsonb_array_elements(case when jsonb_typeof(g.sections) = 'array' then g.sections else '[]' end) s(sec)
      cross join lateral jsonb_array_elements(case when jsonb_typeof(s.sec->'items') = 'array' then s.sec->'items' else '[]' end) i(item)
      where g.source = 'app' and g.active and not g.archived and jsonb_typeof(i.item->'lat') is distinct from 'number'
  )
  select distinct on (private.address_key(w.address)) private.address_key(w.address), w.address
  from wanted w
  left join public.geocodes g on g.address_key = private.address_key(w.address)
  where private.address_key(w.address) is not null
    and (g.address_key is null or (g.lat is null and g.looked_up_at < now() - interval '30 days'))
  order by private.address_key(w.address)
  limit max_rows;
$$;
revoke all on function public.addresses_to_geocode(int) from public, anon, authenticated;
grant execute on function public.addresses_to_geocode(int) to service_role;
