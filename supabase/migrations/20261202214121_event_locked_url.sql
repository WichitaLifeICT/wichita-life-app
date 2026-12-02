-- Staff can now fix an event's link (the "Tickets & details" button) from the app; keep that fix too
-- when the calendar syncs.
create or replace function private.keep_locked_event_fields()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if old.locked_fields = '{}' or new.synced_at is not distinct from old.synced_at then
    return new;
  end if;
  if 'starts_at' = any(old.locked_fields) then new.starts_at := old.starts_at; end if;
  if 'ends_at' = any(old.locked_fields) then new.ends_at := old.ends_at; end if;
  if 'all_day' = any(old.locked_fields) then new.all_day := old.all_day; end if;
  if 'title' = any(old.locked_fields) then new.title := old.title; end if;
  if 'venue' = any(old.locked_fields) then new.venue := old.venue; end if;
  if 'address' = any(old.locked_fields) then new.address := old.address; end if;
  if 'description' = any(old.locked_fields) then new.description := old.description; end if;
  if 'url' = any(old.locked_fields) then new.url := old.url; end if;
  new.locked_fields := old.locked_fields;
  return new;
end;
$$;
