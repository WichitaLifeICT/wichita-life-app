-- The directory's monthly OpenStreetMap import (sync-directory), the day after the restaurant import, and its own
-- line in the staff health check. The restaurant line now only counts food places.
create or replace function private.health_problems()
 returns table(key text, problem text)
 language plpgsql
 stable security definer
 set search_path to 'public'
as $function$
#variable_conflict use_column
begin
  return query
  with checks(key, label, last_run, max_age) as (
    values
      ('events', 'Events calendar sync', (select max(synced_at) from public.events where source = 'wichitalife_events'), interval '8 hours'),
      ('news', 'Local news sync', (select max(last_fetched_at) from public.news_sources), interval '3 hours'),
      ('newsletter', 'Newsletter stories sync', (select max(synced_at) from public.posts), interval '30 hours'),
      ('guides', 'Local guides sync', (select max(synced_at) from public.guides), interval '36 hours'),
      ('places', 'Restaurants sync', (select max(synced_at) from public.places where kind <> 'business'), interval '40 days'),
      ('directory', 'Business directory sync', (select max(synced_at) from public.places where kind = 'business' and source = 'osm'), interval '40 days'),
      ('shop', 'Shop products sync', (select max(synced_at) from public.shop_products), interval '2 days'),
      ('weather', 'Weather sync', (select max(synced_at) from public.weather), interval '2 hours')
  ),
  stale as (
    select c.key, format('%s hasn''t updated since %s Central (it normally runs every %s).',
      c.label, coalesce(to_char(c.last_run at time zone 'America/Chicago', 'Mon DD at FMHH12:MI am'), 'it was set up'),
      case c.key when 'events' then '3 hours' when 'news' then '30 minutes' when 'places' then 'month' when 'directory' then 'month'
        when 'shop' then '6 hours' when 'weather' then '20 minutes' else 'day' end) as problem
    from checks c
    where c.last_run is null or c.last_run < now() - c.max_age
  ),
  failed as (
    select 'cron:' || j.jobname as key,
      format('The scheduled job "%s" failed %s time(s) in the last 3 hours: %s', j.jobname, count(*),
        left(max(d.return_message), 160)) as problem
    from cron.job_run_details d join cron.job j on j.jobid = d.jobid
    where d.status = 'failed' and d.start_time > now() - interval '3 hours'
    group by j.jobname
  )
  select * from stale union all select * from failed;
end $function$;

select cron.schedule('sync-directory', '37 9 2 * *', $$
  select net.http_post(
    url := 'https://rbxmzybuduluzpvtgfil.supabase.co/functions/v1/sync-directory',
    headers := jsonb_build_object('Content-Type', 'application/json',
      'x-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'cron_secret')),
    body := '{}'::jsonb,
    timeout_milliseconds := 200000
  );
$$);
