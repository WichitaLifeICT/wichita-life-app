-- The map (beta, app.wichitalifeict.com/map/): events, weekly specials, restaurants and things to do,
-- pinned where they are. Restaurants mostly have a pin from OpenStreetMap; everything else gets one
-- from its address, looked up once by the geocode-addresses function (US Census geocoder) and kept
-- here. A listing without a usable address borrows the pin of a restaurant with the same name.

create table public.geocodes (
  address_key text primary key,
  address text not null,
  -- Null when the lookup found nothing in the Wichita area (tried again after 30 days).
  lat double precision,
  lng double precision,
  matched text,
  looked_up_at timestamptz not null default now()
);
alter table public.geocodes enable row level security;
revoke all on public.geocodes from anon, authenticated;

create or replace function private.address_key(a text)
returns text language sql immutable as $$
  select nullif(trim(regexp_replace(lower(coalesce(a, '')), '[^a-z0-9]+', ' ', 'g')), '')
$$;

-- Addresses that still need a pin, for geocode-addresses (service role only).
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

-- Everything with a pin: events from now through the next week (and ones going on now), weekly
-- specials, restaurants and things to do. Public, like the lists they come from.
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
      jsonb_build_object('starts_at', e.starts_at, 'ends_at', e.ends_at, 'all_day', e.all_day, 'time_tbd', e.time_tbd) as extra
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
      jsonb_build_object('cuisine', p.cuisine, 'place_kind', p.kind, 'local_pick', p.local_pick, 'chain', p.chain, 'website', p.website)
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

-- New events get their pins each morning, after the event syncs.
select cron.schedule('geocode-addresses', '41 12 * * *', $$
  select net.http_post(
    url := 'https://rbxmzybuduluzpvtgfil.supabase.co/functions/v1/geocode-addresses',
    headers := jsonb_build_object('Content-Type', 'application/json',
      'x-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'cron_secret')),
    body := '{}'::jsonb,
    timeout_milliseconds := 150000
  );
$$);
