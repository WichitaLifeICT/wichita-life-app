-- Plan items get an optional end time ("1:10 – 3pm"), set next to the start time under "When".
-- An end at or before the start means it runs past midnight. Plans show it, copies keep it, and
-- the calendar uses it (before a happy hour's usual end).

alter table public.plan_items add column ends_time time;

create or replace function public.get_plan(plan uuid default null, code text default null)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'id', p.id,
    'title', p.title,
    'starts_on', p.starts_on,
    'ends_on', p.ends_on,
    'mine', p.owner_id = auth.uid(),
    'owner_id', p.owner_id,
    'share_code', case when p.owner_id = auth.uid() then p.share_code end,
    'public_status', case when p.owner_id = auth.uid() or private.is_staff() then p.public_status
      when p.public_status = 'approved' then 'approved' end,
    'friends_can_see', case when p.owner_id = auth.uid() then p.friends_can_see end,
    'staff_pick', p.staff_pick,
    'owner_name', split_part(pr.display_name, ' ', 1),
    'im_in', exists (select 1 from public.plan_joins j where j.plan_id = p.id and j.user_id = auth.uid()),
    'going', coalesce((
      select jsonb_agg(jsonb_build_object('id', j.user_id, 'name', split_part(jp.display_name, ' ', 1)) order by j.created_at)
      from public.plan_joins j join public.profiles jp on jp.id = j.user_id
      where j.plan_id = p.id
        and not exists (select 1 from public.blocks b where b.blocker_id = auth.uid() and b.blocked_id = j.user_id)
    ), '[]'::jsonb),
    'items', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', i.id, 'kind', i.kind, 'ref_id', i.ref_id, 'on_date', i.on_date, 'at_time', i.at_time,
        'ends_time', i.ends_time, 'note', i.note,
        'ref', case i.kind
          when 'event' then (select jsonb_build_object('title', e.title, 'starts_at', e.starts_at, 'ends_at', e.ends_at,
              'all_day', e.all_day, 'time_tbd', e.time_tbd, 'venue', e.venue, 'address', e.address)
            from public.events e where e.id = i.ref_id and not e.hidden)
          when 'special' then (select jsonb_build_object('title', w.title, 'kind', w.kind, 'venue', w.venue, 'address', w.address,
              'days', w.days, 'starts', w.starts, 'ends', w.ends)
            from public.weekly_specials w where w.id = i.ref_id and w.active and not w.pending)
          when 'place' then (select jsonb_build_object('title', l.name, 'address', l.address, 'website', l.website, 'cuisine', l.cuisine)
            from public.places l where l.id = i.ref_id and l.status = 'active')
          when 'meetup' then (select jsonb_build_object('title', m.title, 'starts_at', m.starts_at, 'area', m.area)
            from public.meetups m where m.id = i.ref_id and m.status in ('open', 'closed'))
          when 'activity' then (select jsonb_build_object('title', a.name, 'address', nullif(a.address, ''), 'website', a.website,
              'blurb', nullif(a.blurb, ''))
            from public.activities a where a.id = i.activity_id and a.active)
          when 'spot' then jsonb_build_object('title', i.note, 'address', i.address)
        end
      ) order by i.created_at)
      from public.plan_items i where i.plan_id = p.id
    ), '[]'::jsonb)
  )
  from public.plans p
  join public.profiles pr on pr.id = p.owner_id
  where (get_plan.plan is not null and p.id = get_plan.plan
          and (private.can_see_plan(p, auth.uid()) or (p.public_status <> 'private' and private.is_staff())))
     or (get_plan.code is not null and p.share_code = get_plan.code);
$$;

create or replace function public.copy_plan(plan uuid default null, code text default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare src public.plans; new_id uuid;
begin
  if auth.uid() is null then
    raise exception 'Sign in to copy plans' using errcode = 'insufficient_privilege';
  end if;
  select * into src from public.plans p
  where (copy_plan.plan is not null and p.id = copy_plan.plan and private.can_see_plan(p, auth.uid()))
     or (copy_plan.code is not null and p.share_code = copy_plan.code);
  if src.id is null then
    raise exception 'Plan not found' using errcode = 'no_data_found';
  end if;
  insert into public.plans (owner_id, title, starts_on, ends_on)
    values (auth.uid(), src.title, src.starts_on, src.ends_on) returning id into new_id;
  insert into public.plan_items (plan_id, kind, ref_id, activity_id, address, on_date, at_time, ends_time, note)
    select new_id, kind, ref_id, activity_id, address, on_date, at_time, ends_time, note from public.plan_items where plan_id = src.id
    order by created_at limit 100;
  return new_id;
end $$;

create or replace function public.calendar_items(token text, plan uuid default null)
returns table (
  uid text, title text, starts_at timestamptz, ends_at timestamptz, all_day_on date, all_day_until date,
  location text, url text, details text, calendar_name text
)
language plpgsql stable security definer set search_path = public as $$
declare
  member uuid;
  today date := (now() at time zone 'America/Chicago')::date;
  one public.plans;
begin
  select id into member from public.profiles where calendar_token = token;
  if member is null or token is null or length(token) < 32 then return; end if;

  if plan is not null then
    select * into one from public.plans p where p.id = plan
      and (private.can_see_plan(p, member) or exists (select 1 from public.plan_joins j where j.plan_id = p.id and j.user_id = member));
    if one.id is null then return; end if;
  end if;

  return query
  with my_plans as (
    select p.* from public.plans p
    where (plan is not null and p.id = one.id)
       or (plan is null and (p.owner_id = member
           or exists (select 1 from public.plan_joins j where j.plan_id = p.id and j.user_id = member)))
  ),
  items as (
    select i.id, i.kind, i.note, p.id as plan_id, p.title as plan_title, p.starts_on, p.ends_on,
      e.id as event_id, e.title as e_title, e.starts_at as e_starts, e.ends_at as e_ends, (e.all_day or e.time_tbd) as e_untimed,
      e.venue as e_venue, e.address as e_address,
      m.title as m_title, m.starts_at as m_starts, m.area as m_area,
      w.id as special_id, w.title as w_title, w.venue as w_venue, w.address as w_address, w.days as w_days, w.starts as w_starts,
      -- your own end time first, then a happy hour's usual end
      coalesce(i.ends_time, w.ends) as w_ends,
      l.name as l_name, l.address as l_address,
      a.name as a_name, nullif(a.address, '') as a_address,
      i.address as spot_address,
      -- the day: the event's own day, the day picked on the plan, or a weekly special's next night
      case
        when i.kind in ('event', 'meetup') then null
        when i.on_date is not null then i.on_date
        when i.kind = 'special' and w.days is not null then (
          select d::date from generate_series(greatest(coalesce(p.starts_on, today), today), greatest(coalesce(p.starts_on, today), today) + 6, interval '1 day') d
          where extract(dow from d)::smallint = any (w.days) and (p.ends_on is null or d::date <= p.ends_on)
          order by d limit 1)
      end as on_day,
      coalesce(i.at_time, case when i.kind = 'special' then w.starts end) as at_time
    from my_plans p
    join public.plan_items i on i.plan_id = p.id
    left join public.events e on i.kind = 'event' and e.id = i.ref_id and not e.hidden
    left join public.meetups m on i.kind = 'meetup' and m.id = i.ref_id and m.status in ('open', 'closed')
    left join public.weekly_specials w on i.kind = 'special' and w.id = i.ref_id and w.active and not w.pending
    left join public.places l on i.kind = 'place' and l.id = i.ref_id and l.status = 'active'
    left join public.activities a on i.kind = 'activity' and a.id = i.activity_id and a.active
  ),
  entries as (
    select
      'planitem-' || x.id as uid,
      coalesce(x.e_title, x.m_title, x.w_title, x.l_name, x.a_name, x.note) as title,
      case
        when x.e_starts is not null and not x.e_untimed then x.e_starts
        when x.m_starts is not null then x.m_starts
        when x.on_day is not null and x.at_time is not null then (x.on_day + x.at_time) at time zone 'America/Chicago'
      end as starts_at,
      case
        when x.e_starts is not null and not x.e_untimed then x.e_ends
        when x.on_day is not null and x.at_time is not null and x.w_ends is not null then
          (x.on_day + x.w_ends + case when x.w_ends <= x.at_time then interval '1 day' else interval '0' end) at time zone 'America/Chicago'
      end as ends_at,
      case
        when x.e_starts is not null and x.e_untimed then (x.e_starts at time zone 'America/Chicago')::date
        when x.on_day is not null and x.at_time is null then x.on_day
      end as all_day_on,
      x.kind, x.note, x.plan_id, x.plan_title, x.event_id, x.special_id,
      nullif(concat_ws(', ', coalesce(x.e_venue, x.w_venue, case when x.kind = 'spot' then x.note end),
        coalesce(x.e_address, x.w_address, x.l_address, x.a_address, x.spot_address, x.m_area)), '') as location
    from items x
    where coalesce(x.e_title, x.m_title, x.w_title, x.l_name, x.a_name, x.note) is not null
  )
  select r.uid, r.title, r.starts_at, r.ends_at, r.all_day_on, r.all_day_on,
    r.location,
    case when r.event_id is not null then 'https://app.wichitalifeict.com/event/' || r.event_id
         when r.special_id is not null then 'https://app.wichitalifeict.com/special/' || r.special_id
         else 'https://app.wichitalifeict.com/p/' || r.plan_id end,
    concat_ws(E'\n\n', case when r.kind not in ('note', 'spot') then nullif(r.note, '') end,
      'From your Wichita Life plan “' || r.plan_title || '”'),
    case when plan is not null then one.title else 'Wichita Life' end
  from entries r
  where (r.starts_at is not null or r.all_day_on is not null)
    and coalesce(r.all_day_on, (r.starts_at at time zone 'America/Chicago')::date) >= today - 30

  union all
  -- One plan: a banner across the plan's days listing the things with no day picked yet.
  select 'plan-' || one.id, one.title, null, null, one.starts_on, coalesce(one.ends_on, one.starts_on), null,
    'https://app.wichitalifeict.com/p/' || one.id,
    'Also on this plan, any time: ' || string_agg(r.title, ', '),
    one.title
  from entries r
  where plan is not null and one.starts_on is not null and r.starts_at is null and r.all_day_on is null
  group by one.id, one.title, one.starts_on, one.ends_on
  having count(*) > 0

  union all
  -- The feed also has saved events (skipping ones already in a plan above).
  select 'saved-' || e.id, e.title,
    case when e.all_day or e.time_tbd then null else e.starts_at end,
    case when e.all_day or e.time_tbd then null else e.ends_at end,
    case when e.all_day or e.time_tbd then (e.starts_at at time zone 'America/Chicago')::date end,
    case when e.all_day or e.time_tbd then (e.starts_at at time zone 'America/Chicago')::date end,
    nullif(concat_ws(', ', e.venue, e.address), ''),
    'https://app.wichitalifeict.com/event/' || e.id,
    'Saved on Wichita Life',
    'Wichita Life'
  from public.saved_events s
  join public.events e on e.id = s.event_id and not e.hidden
  where plan is null and s.user_id = member
    and e.starts_at >= now() - interval '30 days'
    and not exists (select 1 from entries r where r.event_id = e.id);
end $$;
