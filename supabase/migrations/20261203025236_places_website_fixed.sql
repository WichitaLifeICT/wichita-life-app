-- Staff fixes to a restaurant's website (a dead link removed, a wrong one corrected) must survive the
-- monthly OpenStreetMap sync, which otherwise copies the map's website back.
alter table public.places add column website_fixed boolean not null default false;

create or replace function private.keep_fixed_place_website()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  -- Sync updates always set a new synced_at; staff edits don't.
  if old.website_fixed and new.synced_at is distinct from old.synced_at then
    new.website := old.website;
    new.website_fixed := true;
  end if;
  return new;
end;
$$;
revoke execute on function private.keep_fixed_place_website() from public, anon, authenticated;
create trigger places_keep_fixed_website before update on public.places
  for each row execute function private.keep_fixed_place_website();
