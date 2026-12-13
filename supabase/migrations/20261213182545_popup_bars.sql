-- Holiday pop-up bars on the map (app.wichitalifeict.com/map/?show=bars): the bars that dress up as a
-- themed Christmas bar for the season, from Wichita Life's Holiday Pop-Up Bar Guide (also in the app as
-- the guide holiday-pop-up-bars). Like the holiday lights, each one shows from show_from through
-- show_until (Central time) and leaves the map on its own after its last night. Staff edit them in the
-- table (no app screen yet). Pins come from the address (geocode-addresses); lat/lng here, when set,
-- override that.

create table public.popup_bars (
  id text primary key default gen_random_uuid()::text,
  -- The pop-up's own name ("Miracle on Mosley Street") and the bar it's in.
  name text not null check (char_length(name) between 2 and 120),
  venue text not null check (char_length(venue) between 2 and 120),
  address text not null check (char_length(address) between 5 and 200),
  blurb text not null default '' check (char_length(blurb) <= 400),
  -- When it runs and when it's open, as people read it ("Through Dec. 31", "Wed–Sat from 4pm").
  dates text not null default '' check (char_length(dates) <= 200),
  hours text not null default '' check (char_length(hours) <= 300),
  website text check (website is null or website ~ '^https?://'),
  lat double precision,
  lng double precision,
  show_from date not null default '2026-11-20',
  show_until date not null,
  active boolean not null default true,
  sort int not null default 0,
  created_at timestamptz not null default now(),
  check (show_until >= show_from)
);

alter table public.popup_bars enable row level security;
create policy "see active pop-up bars" on public.popup_bars for select using (active or private.is_staff());
create policy "staff manage pop-up bars" on public.popup_bars for all using (private.is_staff()) with check (private.is_staff());

-- The pop-up bars' addresses get pins too (only ones still in season and without a pin of their own).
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

-- The map gets a "popup" kind: the bar it's in, blurb, dates, hours and website.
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
  )
  select jsonb_build_object(
    'generated_at', now(),
    'items', coalesce(jsonb_agg(to_jsonb(i) - 'extra' || i.extra), '[]'::jsonb)
  )
  from items i
  where i.lat is not null and i.lng is not null;
$$;
