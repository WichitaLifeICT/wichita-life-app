-- Owner stats: the monthly business reports now count what people did on a business's directory page
-- (opened it, called, went to the website, got directions, shared it, reviewed it) and list the events
-- held there that month. Owners of a claimed listing see their own report from their listing
-- (my_listing_reports); a monthly email with the link is ready but switched off
-- (directory_settings.owner_report_emails) until staff turn it on.

alter table public.directory_settings add column if not exists owner_report_emails boolean not null default false;

-- The monthly owner emails already sent, so a rerun never sends twice.
create table if not exists public.owner_report_sends (
  place_id uuid not null references public.places(id) on delete cascade,
  month date not null,
  email text not null,
  sent_at timestamptz not null default now(),
  primary key (place_id, month)
);
alter table public.owner_report_sends enable row level security;
create policy "staff read owner report sends" on public.owner_report_sends for select to authenticated
  using (private.is_staff());
revoke all on public.owner_report_sends from anon, authenticated;
grant select on public.owner_report_sends to authenticated;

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
        coalesce(dp.name, d.name),
        case when ph.ev in ('sponsor_impression', 'sponsor_clicked', 'guide_link_opened') then ph.ref end) as business,
      case
        when e.id is not null then e.title || ' (' || to_char(e.starts_at at time zone 'America/Chicago', 'Mon FMDD') || ')'
        when w.id is not null then w.title
        when p.id is not null then 'Your spot in “Where should I eat?”'
        when a.id is not null then 'Your spot in “What should we do?”'
        when g.id is not null then g.title
        when d.id is not null then 'Your directory listing'
        when ph.ev like 'sponsor%' then 'Sponsored post in the feed'
        else 'Local guide'
      end as item,
      case
        when ph.ev = 'directory_business_viewed' then 'page_views'
        when ph.ev = 'directory_business_action' and ph.action = 'call' then 'calls'
        when ph.ev = 'directory_business_action' and ph.action in ('directions', 'map') then 'directions'
        when ph.ev = 'directory_business_action' and ph.action = 'share' then 'shares'
        when ph.ev = 'directory_shared' then 'shares'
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
    -- Directory pages are counted by slug; a branch counts toward its main listing.
    left join public.places d on ph.ev in ('directory_business_viewed', 'directory_business_action', 'directory_shared') and d.slug = ph.ref
    left join public.places dp on dp.id = d.parent_id
  ),
  -- Saves, plan adds, reviews and events listed this month.
  db as (
    select coalesce(pp.name, p.name, a.name) as business,
      case when p.id is not null and p.kind = 'business' then 'Your directory listing'
           when p.id is not null then 'Your spot in “Where should I eat?”'
           else 'Your spot in “What should we do?”' end as item,
      'saves' as metric, 1 as n, 0 as people
    from public.saved_spots s
    left join public.places p on p.id = s.place_id
    left join public.places pp on pp.id = p.parent_id
    left join public.activities a on a.id = s.activity_id
    where s.created_at >= t_start and s.created_at < t_end
    union all
    select coalesce(pp.name, p.name), 'Your directory listing', 'reviews', 1, 0
    from public.place_reviews r join public.places p on p.id = r.place_id
    left join public.places pp on pp.id = p.parent_id
    where r.created_at >= t_start and r.created_at < t_end and not r.hidden
    union all
    -- Events held there this month, whether or not anyone tapped them yet.
    select e.venue, e.title || ' (' || to_char(e.starts_at at time zone 'America/Chicago', 'Mon FMDD') || ')', 'events_listed', 1, 0
    from public.events e
    where e.starts_at >= t_start and e.starts_at < t_end and not e.hidden and e.duplicate_of is null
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
  -- A business whose only line is "events listed" (no one saw or tapped anything) gets no report.
  active as (
    select k from acts group by k having bool_or(metric <> 'events_listed')
  ),
  -- The name to show: the one used most for that business.
  names as (
    select distinct on (k) k, business from acts group by k, business order by k, sum(n) desc, business
  ),
  items as (
    select k, item,
      coalesce(sum(n) filter (where metric = 'views'), 0) as views,
      coalesce(max(people) filter (where metric = 'views'), 0) as people,
      coalesce(sum(n) filter (where metric = 'page_views'), 0) as page_views,
      coalesce(sum(n) filter (where metric in ('directions', 'website', 'shares', 'opened', 'calendar', 'calls')), 0) as taps,
      coalesce(sum(n) filter (where metric = 'saves'), 0) as saves,
      coalesce(sum(n) filter (where metric = 'plan_adds'), 0) as plan_adds,
      coalesce(sum(n) filter (where metric = 'entrants'), 0) as entrants,
      coalesce(sum(n) filter (where metric = 'reviews'), 0) as reviews,
      bool_or(metric = 'events_listed') as event
    from acts group by k, item
  ),
  totals as (
    select k,
      jsonb_build_object(
        'views', coalesce(sum(n) filter (where metric = 'views'), 0),
        'taps', coalesce(sum(n) filter (where metric in ('directions', 'website', 'shares', 'opened', 'calendar', 'calls')), 0),
        'directions', coalesce(sum(n) filter (where metric = 'directions'), 0),
        'website', coalesce(sum(n) filter (where metric = 'website'), 0),
        'shares', coalesce(sum(n) filter (where metric = 'shares'), 0),
        'opened', coalesce(sum(n) filter (where metric = 'opened'), 0),
        'calendar', coalesce(sum(n) filter (where metric = 'calendar'), 0),
        'calls', coalesce(sum(n) filter (where metric = 'calls'), 0),
        'page_views', coalesce(sum(n) filter (where metric = 'page_views'), 0),
        'reviews', coalesce(sum(n) filter (where metric = 'reviews'), 0),
        'events_listed', coalesce(sum(n) filter (where metric = 'events_listed'), 0),
        'saves', coalesce(sum(n) filter (where metric = 'saves'), 0),
        'plan_adds', coalesce(sum(n) filter (where metric = 'plan_adds'), 0),
        'entrants', coalesce(sum(n) filter (where metric = 'entrants'), 0),
        'entries', coalesce(sum(n) filter (where metric = 'entries'), 0)
      ) as t
    from acts where k in (select k from active) group by k
  ),
  built as (
    select t.k, n.business,
      t.t || jsonb_build_object(
        -- The most people any one listing reached (people can't be added up across listings).
        'reach', (select coalesce(max(i.people), 0) from items i where i.k = t.k),
        'items', (select coalesce(jsonb_agg(to_jsonb(i) - 'k' order by i.views + i.page_views + i.taps * 10 + i.entrants desc, i.item), '[]'::jsonb)
                  from (select * from items i where i.k = t.k
                        order by i.views + i.page_views + i.taps * 10 + i.entrants desc, i.item limit 20) i)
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

-- For the owner of a claimed listing (or staff): that business's reports, newest month first, with the
-- private link to each. Null when they don't own it.
create or replace function public.my_listing_reports(listing_slug text)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  p public.places;
  k text;
begin
  select * into p from public.places where slug = listing_slug;
  if p.id is null then return null; end if;
  if p.parent_id is not null then select * into p from public.places where id = p.parent_id; end if;
  if not (private.is_staff() or (auth.uid() is not null and p.owner_user_id = auth.uid() and p.claim_status = 'claimed')) then
    return null;
  end if;
  k := private.biz_key(p.name);
  return (select coalesce(jsonb_agg(jsonb_build_object('month', r.month, 'metrics', r.metrics, 'with_app_stats', r.with_app_stats,
      'share_code', r.share_code, 'updated_at', r.updated_at) order by r.month desc), '[]'::jsonb)
    from (select * from public.business_reports r where r.biz_key = k order by r.month desc limit 6) r);
end $$;
revoke all on function public.my_listing_reports(text) from public, anon;
grant execute on function public.my_listing_reports(text) to authenticated;

-- Claimed listings to email last month's report to: the owner's claim email, once per month, only while
-- directory_settings.owner_report_emails is on. Used by the business-reports function (service role).
create or replace function public.owner_report_recipients(report_month date)
returns table (place_id uuid, business text, slug text, email text, contact_name text, share_code text, metrics jsonb)
language sql stable security definer set search_path = '' as $$
  select distinct on (p.id) p.id, p.name, p.slug, c.email, c.contact_name, r.share_code, r.metrics
  from public.places p
  join public.listing_claims c on c.place_id = p.id and c.status = 'approved' and c.email is not null
  join public.business_reports r on r.biz_key = private.biz_key(p.name) and r.month = date_trunc('month', report_month)::date
  where p.claim_status = 'claimed' and p.parent_id is null
    and coalesce((select s.owner_report_emails from public.directory_settings s where s.id), false)
    and not exists (select 1 from public.owner_report_sends x where x.place_id = p.id and x.month = date_trunc('month', report_month)::date)
  order by p.id, c.reviewed_at desc nulls last, c.created_at desc;
$$;
revoke all on function public.owner_report_recipients(date) from public, anon, authenticated;
grant execute on function public.owner_report_recipients(date) to service_role;
