-- Monthly reports for local businesses: what Wichita Life did for each one in a month. App numbers
-- (how often their events, deals, restaurant or sponsored post were seen and tapped) come from
-- PostHog through the business-reports function; saves, plan adds and giveaway entries come from
-- here. Staff see every report; a business gets a private link to its own (get_business_report).

create table public.business_reports (
  id uuid primary key default gen_random_uuid(),
  month date not null check (month = date_trunc('month', month)::date),
  business text not null,
  -- The business name made comparable ("The Monarch" = "Monarch"), so a venue, a restaurant and a
  -- giveaway prize from the same place land in one report.
  biz_key text not null,
  metrics jsonb not null,
  -- False until the PostHog numbers are in (they need the PostHog key on the function).
  with_app_stats boolean not null default false,
  share_code text not null unique default replace(gen_random_uuid()::text, '-', ''),
  updated_at timestamptz not null default now(),
  unique (month, biz_key)
);
alter table public.business_reports enable row level security;
create policy "staff read business reports" on public.business_reports for select to authenticated
  using (private.is_staff());
revoke all on public.business_reports from anon, authenticated;
grant select on public.business_reports to authenticated;

create or replace function private.biz_key(name text)
returns text language sql immutable as $$
  select nullif(regexp_replace(regexp_replace(lower(coalesce(name, '')), '^\s*the\s+', ''), '[^a-z0-9]+', '', 'g'), '')
$$;

-- Who a giveaway's prize is from: its provider or sponsor, else "Coffee Daze" from "$20 Coffee Daze gift card".
create or replace function private.giveaway_business(provider text, sponsor text, prize text)
returns text language sql immutable as $$
  select coalesce(nullif(trim(provider), ''), nullif(trim(sponsor), ''),
    substring(prize from '^\$?[0-9.,]+\s+(.+?)\s+gift\s+card'))
$$;

-- Builds (or rebuilds) every business's report for a month, Central time. app_stats is PostHog's
-- rows, [{ev, ref, action, n, people}], or null to leave the app numbers out. A rebuild without app
-- numbers never replaces a report that has them. Returns how many reports were written.
create or replace function public.build_business_reports(report_month date, app_stats jsonb default null)
returns int language plpgsql security definer set search_path = public as $$
declare
  m_start date := date_trunc('month', report_month)::date;
  t_start timestamptz := (date_trunc('month', report_month)::timestamp) at time zone 'America/Chicago';
  t_end timestamptz := (date_trunc('month', report_month)::timestamp + interval '1 month') at time zone 'America/Chicago';
  written int;
begin
  with ph as (
    select r->>'ev' as ev, r->>'ref' as ref, coalesce(r->>'action', '') as action,
      coalesce((r->>'n')::int, 0) as n, coalesce((r->>'people')::int, 0) as people
    from jsonb_array_elements(coalesce(app_stats, '[]'::jsonb)) r
    where r->>'ref' is not null
  ),
  -- Each app number, tied to the business and the listing it was about.
  app as (
    select
      coalesce(e.venue, w.venue, p.name, a.name, private.giveaway_business(g.prize_provider, g.sponsor_name, g.prize),
        case when ph.ev in ('sponsor_impression', 'sponsor_clicked', 'guide_link_opened') then ph.ref end) as business,
      case
        when e.id is not null then e.title || ' (' || to_char(e.starts_at at time zone 'America/Chicago', 'Mon FMDD') || ')'
        when w.id is not null then w.title
        when p.id is not null then 'Your spot in “Where should I eat?”'
        when a.id is not null then 'Your spot in “What should we do?”'
        when g.id is not null then g.title
        when ph.ev like 'sponsor%' then 'Sponsored post in the feed'
        else 'Local guide'
      end as item,
      case
        when ph.ev in ('event_impression', 'special_impression', 'eat_picked', 'activity_picked', 'giveaway_viewed', 'sponsor_impression') then 'views'
        when ph.action = 'directions' or ph.ev = 'event_directions' then 'directions'
        when ph.action = 'share' or ph.ev = 'event_shared' then 'shares'
        when ph.ev = 'event_clicked' then 'opened'
        when ph.ev = 'event_calendar_added' then 'calendar'
        else 'website'
      end as metric,
      ph.n, ph.people
    from ph
    left join public.events e on ph.ev like 'event\_%' and e.id::text = ph.ref
    left join public.weekly_specials w on (ph.ev = 'special_impression' or ph.ev = 'weekly_opened') and w.id::text = ph.ref
    left join public.places p on ph.ev in ('eat_picked', 'eat_opened') and p.id::text = ph.ref
    left join public.activities a on ph.ev in ('activity_picked', 'activity_opened') and a.id = ph.ref
    left join public.giveaways g on ph.ev = 'giveaway_viewed' and g.id::text = ph.ref
  ),
  -- Saves and plan adds made this month.
  db as (
    select coalesce(p.name, a.name) as business,
      case when p.id is not null then 'Your spot in “Where should I eat?”' else 'Your spot in “What should we do?”' end as item,
      'saves' as metric, 1 as n, 0 as people
    from public.saved_spots s
    left join public.places p on p.id = s.place_id
    left join public.activities a on a.id = s.activity_id
    where s.created_at >= t_start and s.created_at < t_end
    union all
    select e.venue, e.title || ' (' || to_char(e.starts_at at time zone 'America/Chicago', 'Mon FMDD') || ')', 'saves', 1, 0
    from public.saved_events s join public.events e on e.id = s.event_id
    where s.created_at >= t_start and s.created_at < t_end
    union all
    select coalesce(e.venue, w.venue, p.name, a.name),
      coalesce(e.title || ' (' || to_char(e.starts_at at time zone 'America/Chicago', 'Mon FMDD') || ')', w.title,
        case when p.id is not null then 'Your spot in “Where should I eat?”' else 'Your spot in “What should we do?”' end),
      'plan_adds', 1, 0
    from public.plan_items i
    left join public.events e on i.kind = 'event' and e.id = i.ref_id
    left join public.weekly_specials w on i.kind = 'special' and w.id = i.ref_id
    left join public.places p on i.kind = 'place' and p.id = i.ref_id
    left join public.activities a on i.kind = 'activity' and a.id = i.activity_id
    where i.created_at >= t_start and i.created_at < t_end
    union all
    -- Giveaways: people who entered and their entries, this month
    select private.giveaway_business(g.prize_provider, g.sponsor_name, g.prize), g.title, x.metric, x.n, 0
    from public.giveaways g
    cross join lateral (
      select 'entrants' as metric, count(distinct ge.user_id)::int as n
      from public.giveaway_entries ge where ge.giveaway_id = g.id and ge.created_at >= t_start and ge.created_at < t_end
      union all
      select 'entries', coalesce(sum(ge.entries), 0)::int
      from public.giveaway_entries ge where ge.giveaway_id = g.id and ge.created_at >= t_start and ge.created_at < t_end
    ) x
    where g.starts_at < t_end and g.ends_at > t_start
  ),
  acts as (
    select private.biz_key(business) as k, business, item, metric, sum(n)::int as n, max(people)::int as people
    from (select * from app union all select * from db) u
    where private.biz_key(business) is not null and n > 0
    group by 1, 2, 3, 4
  ),
  -- The name to show: the one used most for that business.
  names as (
    select distinct on (k) k, business from acts group by k, business order by k, sum(n) desc, business
  ),
  items as (
    select k, item,
      coalesce(sum(n) filter (where metric = 'views'), 0) as views,
      coalesce(max(people) filter (where metric = 'views'), 0) as people,
      coalesce(sum(n) filter (where metric in ('directions', 'website', 'shares', 'opened', 'calendar')), 0) as taps,
      coalesce(sum(n) filter (where metric = 'saves'), 0) as saves,
      coalesce(sum(n) filter (where metric = 'plan_adds'), 0) as plan_adds,
      coalesce(sum(n) filter (where metric = 'entrants'), 0) as entrants
    from acts group by k, item
  ),
  totals as (
    select k,
      jsonb_build_object(
        'views', coalesce(sum(n) filter (where metric = 'views'), 0),
        'taps', coalesce(sum(n) filter (where metric in ('directions', 'website', 'shares', 'opened', 'calendar')), 0),
        'directions', coalesce(sum(n) filter (where metric = 'directions'), 0),
        'website', coalesce(sum(n) filter (where metric = 'website'), 0),
        'shares', coalesce(sum(n) filter (where metric = 'shares'), 0),
        'opened', coalesce(sum(n) filter (where metric = 'opened'), 0),
        'calendar', coalesce(sum(n) filter (where metric = 'calendar'), 0),
        'saves', coalesce(sum(n) filter (where metric = 'saves'), 0),
        'plan_adds', coalesce(sum(n) filter (where metric = 'plan_adds'), 0),
        'entrants', coalesce(sum(n) filter (where metric = 'entrants'), 0),
        'entries', coalesce(sum(n) filter (where metric = 'entries'), 0)
      ) as t
    from acts group by k
  ),
  built as (
    select t.k, n.business,
      t.t || jsonb_build_object(
        -- The most people any one listing reached (people can't be added up across listings).
        'reach', (select coalesce(max(i.people), 0) from items i where i.k = t.k),
        'items', (select coalesce(jsonb_agg(to_jsonb(i) - 'k' order by i.views + i.taps * 10 + i.entrants desc, i.item), '[]'::jsonb)
                  from (select * from items i where i.k = t.k order by i.views + i.taps * 10 + i.entrants desc, i.item limit 15) i)
      ) as metrics
    from totals t join names n on n.k = t.k
  )
  insert into public.business_reports as r (month, business, biz_key, metrics, with_app_stats, updated_at)
  select m_start, b.business, b.k, b.metrics, app_stats is not null, now() from built b
  on conflict (month, biz_key) do update
    set business = excluded.business, metrics = excluded.metrics, with_app_stats = excluded.with_app_stats, updated_at = now()
    where excluded.with_app_stats or not r.with_app_stats;
  get diagnostics written = row_count;
  return written;
end $$;
revoke all on function public.build_business_reports(date, jsonb) from public, anon, authenticated;
grant execute on function public.build_business_reports(date, jsonb) to service_role;

-- A business's own report, by its private link. Nothing about who saw or tapped anything.
create or replace function public.get_business_report(code text)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object('business', r.business, 'month', r.month, 'metrics', r.metrics,
    'with_app_stats', r.with_app_stats, 'updated_at', r.updated_at)
  from public.business_reports r
  where length(code) >= 32 and r.share_code = code;
$$;
revoke all on function public.get_business_report(text) from public;
grant execute on function public.get_business_report(text) to anon, authenticated;

-- Every morning at 7:17 (Central standard time): this month so far, plus last month during the first
-- three days, so late numbers land before the reports go out.
select cron.schedule('business-reports', '17 13 * * *', $$
  select net.http_post(
    url := 'https://rbxmzybuduluzpvtgfil.supabase.co/functions/v1/business-reports',
    headers := jsonb_build_object('Content-Type', 'application/json',
      'x-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'cron_secret')),
    body := '{}'::jsonb,
    timeout_milliseconds := 120000
  );
$$);
