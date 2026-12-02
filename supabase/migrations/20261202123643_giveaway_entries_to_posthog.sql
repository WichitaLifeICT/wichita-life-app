-- Giveaway entries go to PostHog as they're earned (event giveaway_entries_earned: giveaway_id, kind,
-- entries = how many were just added), so PostHog can chart total entries next to the people entering.
-- The daily question bumps one row's count each day, so only the increase is sent. Staff and test
-- accounts aren't sent. Uses the app's public PostHog key (it can only send events). pg_net sends it
-- after the entry is saved, and a failed send never stops an entry.
create or replace function private.report_giveaway_entries()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  added int := new.entries - case when tg_op = 'UPDATE' then old.entries else 0 end;
begin
  if added <= 0 or private.uncounted(new.user_id) then return null; end if;
  begin
    perform net.http_post(
      url := 'https://us.i.posthog.com/capture/',
      headers := '{"Content-Type": "application/json"}'::jsonb,
      body := jsonb_build_object(
        'api_key', 'phc_w3N7n3ku3tnsBfgyZKqfpUs9iSH7D7Stk6ZX5mTbWB6E',
        'event', 'giveaway_entries_earned',
        'distinct_id', new.user_id::text,
        'properties', jsonb_build_object('giveaway_id', new.giveaway_id, 'kind', new.kind, 'entries', added, 'source', 'server')
      )
    );
  exception when others then
    null; -- analytics must never block an entry
  end;
  return null;
end;
$$;
revoke execute on function private.report_giveaway_entries() from public, anon, authenticated;

create trigger giveaway_entries_to_posthog after insert or update of entries on public.giveaway_entries
  for each row execute function private.report_giveaway_entries();
