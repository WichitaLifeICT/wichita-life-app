-- The map's Cocktails tab (owner, Dec 17): its pins are the spots in the Wichita cocktail bars guide, so
-- adding a bar to the guide puts it on the map. Same map_items as before plus kind 'cocktail'.

create or replace function public.map_items()
returns jsonb language sql stable security definer set search_path = public as $$
  with name_pins as (
    select distinct on (private.biz_key(name)) private.biz_key(name) as k, lat, lng
    from public.places where status = 'active' and lat is not null and private.biz_key(name) is not null
    order by private.biz_key(name), local_pick desc
  ),
  pin as (
    select g.address_key, g.lat, g.lng from public.geocodes g where g.lat is not null
  ),
  items as (
    select 'event' as kind, e.id::text as id, e.title, e.venue, e.address,
      coalesce(g.lat, n.lat) as lat, coalesce(g.lng, n.lng) as lng,
      jsonb_build_object('starts_at', e.starts_at, 'ends_at', e.ends_at, 'all_day', e.all_day, 'time_tbd', e.time_tbd,
        'tags', e.tags, 'calendar_tags', e.calendar_tags,
        -- Only where the app's arts rule reads it: shows the calendar tags Performing Arts or Comedy.
        'description', case when e.calendar_tags && array['Performing Arts', 'Comedy'] then left(e.description, 800) end) as extra
    from public.events e
    left join pin g on g.address_key = private.address_key(e.address)
    left join name_pins n on n.k = private.biz_key(e.venue)
    where not e.hidden and e.duplicate_of is null
      and e.starts_at < now() + interval '8 days'
      and coalesce(e.ends_at, e.starts_at + interval '3 hours') > now()
    union all
    select 'special', w.id::text, w.title, w.venue, w.address,
      coalesce(g.lat, n.lat), coalesce(g.lng, n.lng),
      jsonb_build_object('special_kind', w.kind, 'days', w.days, 'starts', w.starts, 'ends', w.ends, 'details', w.details)
    from public.weekly_specials w
    left join pin g on g.address_key = private.address_key(w.address)
    left join name_pins n on n.k = private.biz_key(w.venue)
    where w.active and not w.pending
    union all
    select 'place', p.id::text, p.name, null, p.address,
      coalesce(p.lat, g.lat), coalesce(p.lng, g.lng),
      jsonb_build_object('cuisine', p.cuisine, 'categories', p.categories, 'place_kind', p.kind, 'local_pick', p.local_pick,
        'chain', p.chain, 'website', p.website)
    from public.places p
    left join pin g on g.address_key = private.address_key(p.address)
    where p.status = 'active'
    union all
    select 'activity', a.id, a.name, null, nullif(a.address, ''),
      coalesce(g.lat, n.lat), coalesce(g.lng, n.lng),
      jsonb_build_object('blurb', nullif(a.blurb, ''), 'kinds', a.kinds, 'website', a.website)
    from public.activities a
    left join pin g on g.address_key = private.address_key(nullif(a.address, ''))
    left join name_pins n on n.k = private.biz_key(a.name)
    where a.active
    union all
    -- Holiday lights while they're in season (Central time).
    select 'lights', h.id, h.name, null, h.address,
      coalesce(h.lat, g.lat), coalesce(h.lng, g.lng),
      jsonb_build_object('area', h.area, 'blurb', nullif(h.blurb, ''), 'hours', nullif(h.hours, ''),
        'cost', nullif(h.cost, ''), 'radio', h.radio, 'website', h.website)
    from public.holiday_lights h
    left join pin g on g.address_key = private.address_key(h.address)
    where h.active and (now() at time zone 'America/Chicago')::date between h.show_from and h.show_until
    union all
    -- Holiday pop-up bars while they're open for the season (Central time).
    select 'popup', b.id, b.name, b.venue, b.address,
      coalesce(b.lat, g.lat), coalesce(b.lng, g.lng),
      jsonb_build_object('blurb', nullif(b.blurb, ''), 'dates', nullif(b.dates, ''), 'hours', nullif(b.hours, ''),
        'website', b.website, 'sort', b.sort)
    from public.popup_bars b
    left join pin g on g.address_key = private.address_key(b.address)
    where b.active and (now() at time zone 'America/Chicago')::date between b.show_from and b.show_until
    union all
    -- Cocktail bars: the spots in the Wichita cocktail bars guide (guides.slug 'cocktail-bars'), so the map's
    -- Cocktails tab and the guide always match. A spot's section ("Old Town", "Delano"…) is its area.
    select 'cocktail', 'cocktail-' || s.n || '-' || i.n, i.item->>'name', null, nullif(i.item->>'address', ''),
      coalesce(case when jsonb_typeof(i.item->'lat') = 'number' then (i.item->>'lat')::float8 end, g.lat),
      coalesce(case when jsonb_typeof(i.item->'lng') = 'number' then (i.item->>'lng')::float8 end, g.lng),
      jsonb_build_object('blurb', nullif(i.item->>'note', ''), 'section', s.sec->>'title', 'website', nullif(i.item->>'url', ''),
        'sort', s.n * 100 + i.n)
    from public.guides gd
    cross join lateral jsonb_array_elements(case when jsonb_typeof(gd.sections) = 'array' then gd.sections else '[]' end) with ordinality s(sec, n)
    cross join lateral jsonb_array_elements(case when jsonb_typeof(s.sec->'items') = 'array' then s.sec->'items' else '[]' end) with ordinality i(item, n)
    left join pin g on g.address_key = private.address_key(nullif(i.item->>'address', ''))
    where gd.slug = 'cocktail-bars' and gd.source = 'app' and gd.active and not gd.archived
  )
  select jsonb_build_object(
    'generated_at', now(),
    'items', coalesce(jsonb_agg(to_jsonb(i) - 'extra' || i.extra), '[]'::jsonb)
  )
  from items i
  where i.lat is not null and i.lng is not null;
$$;
