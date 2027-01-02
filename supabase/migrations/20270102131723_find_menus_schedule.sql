-- Every morning, find-menus rechecks the 30 places to eat whose menu link was checked longest ago (new places
-- first), so menu links stay current and new restaurants get theirs. Owner- and staff-set links are never touched.
select cron.schedule('find-menus', '52 10 * * *', $$
  select net.http_post(
    url := 'https://rbxmzybuduluzpvtgfil.supabase.co/functions/v1/find-menus',
    headers := jsonb_build_object('Content-Type', 'application/json',
      'x-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'cron_secret')),
    body := '{"stale": true}'::jsonb,
    timeout_milliseconds := 150000
  );
$$);
