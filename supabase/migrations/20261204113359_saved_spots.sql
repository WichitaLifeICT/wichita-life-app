-- Members can save restaurants (places) and things to do (activities) to try later, like saving an
-- event. Each member sees only their own; staff reports count saves per spot (never who saved).

create table public.saved_spots (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  place_id uuid references public.places (id) on delete cascade,
  activity_id text references public.activities (id) on delete cascade,
  created_at timestamptz not null default now(),
  check ((place_id is null) <> (activity_id is null)),
  unique nulls not distinct (user_id, place_id, activity_id)
);
create index saved_spots_place on public.saved_spots (place_id) where place_id is not null;
create index saved_spots_activity on public.saved_spots (activity_id) where activity_id is not null;

alter table public.saved_spots enable row level security;
create policy "own saved spots" on public.saved_spots for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
revoke all on public.saved_spots from anon, authenticated;
grant select, insert, delete on public.saved_spots to authenticated;

-- Plenty for anyone; stops a runaway script.
create or replace function private.saved_spots_limit()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if (select count(*) from public.saved_spots where user_id = new.user_id) >= 500 then
    raise exception 'You can save up to 500 spots. Remove a few first.' using errcode = 'check_violation';
  end if;
  return new;
end $$;
create trigger saved_spots_limit before insert on public.saved_spots
  for each row execute function private.saved_spots_limit();
