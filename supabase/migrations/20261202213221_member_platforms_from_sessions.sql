-- New iPhone installs run the App Store build's own code until their first update arrives, and that
-- code doesn't note the platform, so launch-day iPhone members showed as "not seen". Also count the
-- phone their notifications go to and the app their signed-in sessions come from (okhttp = Android
-- app, CFNetwork/Darwin = iPhone app, Mozilla = a browser).
create or replace function public.member_platforms()
returns table (members bigint, iphone bigint, android bigint, web_only bigint, not_seen bigint)
language sql stable security definer set search_path = public as $$
  with m as (
    select p.platforms
      || coalesce((select array_agg(distinct t.platform) from public.push_tokens t where t.user_id = p.id), '{}')
      || coalesce((select array_agg(distinct x.k) from (
           select case when s.user_agent ~* 'okhttp' then 'android'
                       when s.user_agent ~* 'cfnetwork|darwin' then 'ios'
                       when s.user_agent ~* 'mozilla' then 'web' end as k
           from auth.sessions s where s.user_id = p.id) x
         where x.k is not null), '{}') as seen
    from public.profiles p
    where private.is_staff() and not private.uncounted(p.id))
  select count(*),
    count(*) filter (where 'ios' = any(seen)),
    count(*) filter (where 'android' = any(seen)),
    count(*) filter (where 'web' = any(seen) and not ('ios' = any(seen) or 'android' = any(seen))),
    count(*) filter (where not ('ios' = any(seen) or 'android' = any(seen) or 'web' = any(seen)))
  from m;
$$;
