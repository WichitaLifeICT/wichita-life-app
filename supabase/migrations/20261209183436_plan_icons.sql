-- Plans show an icon for what each thing is (a paintbrush for a pottery class, a pawn for game
-- night, a joystick for an arcade) instead of one icon for every event or activity. get_plan now
-- also returns an event's tags and an activity's kinds so the app can pick the icon.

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
              'all_day', e.all_day, 'time_tbd', e.time_tbd, 'venue', e.venue, 'address', e.address,
              'tags', e.tags, 'calendar_tags', e.calendar_tags)
            from public.events e where e.id = i.ref_id and not e.hidden)
          when 'special' then (select jsonb_build_object('title', w.title, 'kind', w.kind, 'venue', w.venue, 'address', w.address,
              'days', w.days, 'starts', w.starts, 'ends', w.ends)
            from public.weekly_specials w where w.id = i.ref_id and w.active and not w.pending)
          when 'place' then (select jsonb_build_object('title', l.name, 'address', l.address, 'website', l.website, 'cuisine', l.cuisine)
            from public.places l where l.id = i.ref_id and l.status = 'active')
          when 'meetup' then (select jsonb_build_object('title', m.title, 'starts_at', m.starts_at, 'area', m.area)
            from public.meetups m where m.id = i.ref_id and m.status in ('open', 'closed'))
          when 'activity' then (select jsonb_build_object('title', a.name, 'address', nullif(a.address, ''), 'website', a.website,
              'blurb', nullif(a.blurb, ''), 'kinds', a.kinds)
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
