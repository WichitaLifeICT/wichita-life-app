-- Google's business status for each listing (from the google-place-check function), so closed places can
-- be found and hidden. Only Google's place ID and the status are kept. Staff can read it.
create table if not exists public.place_google_checks (
  place_id uuid primary key references public.places(id) on delete cascade,
  google_place_id text,
  business_status text,
  match text not null check (match in ('matched', 'weak', 'not_found')),
  distance_m int,
  checked_at timestamptz not null default now()
);
alter table public.place_google_checks enable row level security;
create policy "staff read google checks" on public.place_google_checks for select to authenticated
  using (private.is_staff());
revoke all on public.place_google_checks from anon, authenticated;
grant select on public.place_google_checks to authenticated;
