-- The restaurant watch list (supabase/places/watchlist.json: spots from Overture we couldn't confirm yet)
-- checked against Google by the google-place-check function: Google's place ID and status per spot.
-- add_watchlist_place adds one that Google shows open, unless the app already has it (same name nearby).
create table if not exists public.place_watch_checks (
  overture_id text primary key,
  name text not null,
  verdict text,
  google_place_id text,
  business_status text,
  match text not null check (match in ('matched', 'weak', 'not_found')),
  distance_m int,
  added_place_id uuid references public.places(id) on delete set null,
  checked_at timestamptz not null default now()
);
alter table public.place_watch_checks enable row level security;
create policy "staff read watch checks" on public.place_watch_checks for select to authenticated
  using (private.is_staff());
revoke all on public.place_watch_checks from anon, authenticated;
grant select on public.place_watch_checks to authenticated;

create or replace function public.add_watchlist_place(
  p_overture_id text, p_name text, p_kind text, p_cuisine text[], p_categories text[], p_address text,
  p_lat double precision, p_lng double precision, p_website text, p_phone text)
returns text language plpgsql security definer set search_path = '' as $$
declare
  hit record;
  new_id uuid;
begin
  -- Already in the app (any status, including hidden or closed): same business name within about 300 m.
  select id, status into hit from public.places p
  where private.biz_key(p.name) = private.biz_key(p_name)
    and (p.lat is null or p_lat is null or (abs(p.lat - p_lat) < 0.003 and abs(p.lng - p_lng) < 0.0035))
  limit 1;
  if hit.id is not null then return 'exists:' || hit.status; end if;
  insert into public.places (name, kind, cuisine, categories, address, lat, lng, website, phone, source, status, chain,
    categories_fixed, website_fixed, checked_at)
  values (p_name, p_kind, p_cuisine, p_categories, p_address, p_lat, p_lng, p_website, p_phone, 'staff', 'active', false,
    true, true, current_date)
  returning id into new_id;
  update public.place_watch_checks set added_place_id = new_id where overture_id = p_overture_id;
  return 'added';
end $$;
revoke all on function public.add_watchlist_place(text, text, text, text[], text[], text, double precision, double precision, text, text) from public, anon, authenticated;
grant execute on function public.add_watchlist_place(text, text, text, text[], text[], text, double precision, double precision, text, text) to service_role;
