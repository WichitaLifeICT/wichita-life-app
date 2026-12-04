-- The map's events carry their tags (and a show's description), so the map can sort them into
-- sports, performing arts, live music and other with the same rules as the app's Events tab.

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
  )
  select jsonb_build_object(
    'generated_at', now(),
    'items', coalesce(jsonb_agg(to_jsonb(i) - 'extra' || i.extra), '[]'::jsonb)
  )
  from items i
  where i.lat is not null and i.lng is not null;
$$;
revoke all on function public.map_items() from public;
grant execute on function public.map_items() to anon, authenticated;
