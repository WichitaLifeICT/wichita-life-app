-- Event quality check (Jan 2, 2027). An outside audit found four calendar problems the nightly checks missed:
-- - Wichita Wings games listed twice (the arena's own listing and a feed copy with the words in a different
--   order and the wrong venue): now the same game or show at the same time is one listing whatever the venue,
--   when every word of one title is in the other. A watch party is never merged with the game itself.
-- - F3 Wichita's 1 Mile Out listed twice (a club feed with no time and the calendar with 8 AM): now the same
--   title on the same day with one time and one "Time TBD" is one listing (the one with the time stays).
-- - "Grand Opening!" with no business name and "All over Wichita" as its place: events with a title that says
--   nothing on its own and no real place are held back (hidden_reason 'needs_review') until someone fixes them
--   (a hand fix with locked_fields releases it). Rechecked every hour with the other event rules.
-- - private.event_issues() lists what the daily event check should look at: held-back events, no time,
--   odd start hours, no place, no link, and the same title twice on one day at different places.
-- - Also fixed: a title that doesn't name the event ("Trivia Night", "Live Music") at two venues at the same
--   time was merged into one listing. Those are hidden again only when the venue matches.

create or replace function private.hide_duplicate_events(dry_run boolean default false)
returns table (hidden_title text, kept_title text, day date)
language plpgsql security definer set search_path = public as $$
begin
  -- A kept listing that left the calendar: show its hidden duplicates again (they're re-checked below).
  if not dry_run then
    update public.events set hidden = false, hidden_reason = null
      where hidden and hidden_reason = 'duplicate' and duplicate_of is null;
  end if;
  create temp table if not exists _dup_pairs (a uuid, b uuid) on commit drop;
  truncate _dup_pairs;
  with ev0 as (
    select e.id, e.title, private.norm_text(e.title) as t, private.norm_text(e.venue) as v,
      e.starts_at, e.ends_at, (e.starts_at at time zone 'America/Chicago')::date as d, e.source as src,
      -- A real start time (not all day, not "Time TBD") at an hour shows actually start; 12:30-6 AM is how
      -- a time-zone slip looks.
      (not coalesce(e.all_day, false) and not coalesce(e.time_tbd, false)
        and (e.starts_at at time zone 'America/Chicago')::time not between time '00:30' and time '06:00') as timed
    from public.events e
    where not e.hidden and e.starts_at > now() - interval '12 hours' and e.starts_at < now() + interval '90 days'
      and e.title !~* 'closure'  -- a street-closure notice isn't the event itself
  ),
  -- multi: the same source lists another performance of it that day, two hours or more apart (a matinee
  -- and an evening show).
  ev as (
    select a.*, a.timed and exists (
      select 1 from ev0 b where b.d = a.d and b.t = a.t and b.src = a.src and b.id <> a.id and b.timed
        and abs(extract(epoch from a.starts_at - b.starts_at)) >= 7200) as multi
    from ev0 a
  ),
  evw as (select ev.*, string_to_array(ev.t, ' ') as ws, ev.t ~ '\m(watch|viewing) party\M' as watch from ev)
  insert into _dup_pairs
  select x.id, y.id from evw x join evw y on x.d = y.d and x.id < y.id
  where (((
      x.t = y.t
      or (length(x.t) <= length(y.t) and not private.generic_title(x.t) and private.words_in(x.t, y.t))
      or (length(y.t) < length(x.t) and not private.generic_title(y.t) and private.words_in(y.t, x.t))
    )
    and (
      (x.v not in ('', 'wichita', 'wichita ks', 'tbd', 'online') and y.v not in ('', 'wichita', 'wichita ks', 'tbd', 'online')
        and (private.words_in(x.v, y.v) or private.words_in(y.v, x.v)))
      -- Same time at different venues only counts for a title that names the event ("Trivia Night" at two bars
      -- at 7 is two events).
      or (abs(extract(epoch from x.starts_at - y.starts_at)) <= 900 and x.ends_at is not null and x.ends_at = y.ends_at
        and not private.generic_title(x.t) and not private.generic_title(y.t))
      or (x.t = y.t and abs(extract(epoch from x.starts_at - y.starts_at)) <= 900 and not private.generic_title(x.t))
    )
  )
  -- The same game or show from two feeds with the words in a different order or an extra word ("Wichita Wings
  -- vs Salina Sting" and "Wichita Wings (arena soccer) vs. Salina Sting"), at the same time, whatever venue each
  -- gives. A watch party isn't the game itself.
  or (
    x.t <> y.t and least(cardinality(x.ws), cardinality(y.ws)) >= 3 and (x.ws <@ y.ws or y.ws <@ x.ws)
    and x.timed and y.timed and abs(extract(epoch from x.starts_at - y.starts_at)) <= 900 and x.watch = y.watch
  )
  -- The same event that day from one feed with a time and another with no time ("Time TBD" or midnight).
  or (x.t = y.t and not private.generic_title(x.t) and x.timed <> y.timed)
  )
    -- When a source lists two performances that day, listings two hours or more apart are different shows.
    and not (x.timed and y.timed and (x.multi or y.multi) and abs(extract(epoch from x.starts_at - y.starts_at)) >= 7200);

  return query
  with recursive edges as (
    select a, b from _dup_pairs union select b, a from _dup_pairs
  ),
  walk (root, node) as (
    select a, a from _dup_pairs union select b, b from _dup_pairs
    union
    select w.root, e.b from walk w join edges e on e.a = w.node
  ),
  groups as (
    select node as id, min(root::text) as grp from walk group by node
  ),
  ranked as (
    select g.grp, e.id, e.title, e.duplicate_of,
      row_number() over (partition by g.grp order by coalesce(e.is_sponsored, false) desc, (coalesce(cardinality(e.locked_fields), 0) > 0) desc,
        (not coalesce(e.all_day, false) and not coalesce(e.time_tbd, false)) desc, length(e.title) desc, length(coalesce(e.description, '')) desc, e.id) as rn
    from groups g join public.events e on e.id = g.id
  ),
  keep as (select grp, id, title from ranked where rn = 1),
  losers as (
    select r.id, r.title, k.id as keep_id, k.title as keep_title
    from ranked r join keep k on k.grp = r.grp
    where r.rn > 1 and r.duplicate_of is null
  ),
  done as (
    update public.events e set hidden = true, hidden_reason = 'duplicate', duplicate_of = l.keep_id
    from losers l where e.id = l.id and not dry_run
    returning e.id
  )
  select l.title, l.keep_title, (e.starts_at at time zone 'America/Chicago')::date
  from losers l join public.events e on e.id = l.id
  order by 3, 2;
end $$;

-- Titles that say nothing on their own: a grand opening of what?
create or replace function private.vague_title(t text)
returns boolean language sql immutable set search_path = pg_catalog as $$
  select private.generic_title(t)
    or t ~ '^(grand opening|soft opening|opening day|open house|ribbon cutting|event|special event|sale|fundraiser|party|celebration|meeting|performance|show|concert|festival|fair|meetup|meet up|pop up|popup|launch party|anniversary|anniversary party|customer appreciation|class|free class|info session)( \d+)?$';
$$;

-- No venue name and no street address ("Wichita", "All over Wichita", "TBD").
create or replace function private.vague_place(venue text, address text)
returns boolean language sql immutable set search_path = pg_catalog as $$
  select coalesce(address, '') !~ '\d'
    and private.norm_text(venue) in ('', 'wichita', 'wichita ks', 'wichita kansas', 'tbd', 'tba', 'various', 'various locations',
      'all over wichita', 'multiple locations');
$$;

-- Holds back upcoming events with a vague title and no real place, and lets go of held ones that were fixed.
-- Returns what changed.
create or replace function private.hold_unclear_events()
returns table (event_title text, day date, held boolean)
language plpgsql security definer set search_path = public as $$
begin
  return query
  with cand as (
    select e.id, e.hidden, e.hidden_reason,
      (coalesce(cardinality(e.locked_fields), 0) = 0 and private.vague_title(private.norm_text(e.title))
        and private.vague_place(e.venue, e.address)) as unclear
    from public.events e
    where e.starts_at > now() - interval '12 hours'
  ),
  changed as (
    update public.events e set hidden = c.unclear, hidden_reason = case when c.unclear then 'needs_review' end
    from cand c
    where e.id = c.id and ((c.unclear and not c.hidden) or (not c.unclear and c.hidden and c.hidden_reason = 'needs_review'))
    returning e.title, (e.starts_at at time zone 'America/Chicago')::date, e.hidden
  )
  select * from changed;
end $$;

-- What the daily event check looks at, for the next p_days days.
create or replace function private.event_issues(p_days int default 14)
returns table (id uuid, day date, title text, venue text, issue text)
language sql stable security definer set search_path = public as $$
  with ev as (
    select e.*, private.norm_text(e.title) as t, (e.starts_at at time zone 'America/Chicago') as l
    from public.events e
    where e.starts_at > now() - interval '6 hours' and e.starts_at < now() + make_interval(days => p_days)
  )
  select * from (
    select id, l::date, title, venue, 'Held back: no real name or place' from ev
    where hidden and hidden_reason = 'needs_review'
    union all
    select id, l::date, title, venue, 'No time (Time TBD)' from ev
    where not hidden and coalesce(time_tbd, false) and not coalesce(all_day, false)
    union all
    select id, l::date, title, venue, 'Odd start time (12:30-6 AM)' from ev
    where not hidden and not coalesce(all_day, false) and not coalesce(time_tbd, false) and l::time between time '00:30' and time '06:00'
    union all
    select id, l::date, title, venue, 'No venue or address' from ev
    where not hidden and private.vague_place(venue, address)
    union all
    select id, l::date, title, venue, 'No link' from ev
    where not hidden and url is null and website is null
    union all
    select x.id, x.l::date, x.title, x.venue, 'Maybe listed twice: also at ' || coalesce(y.venue, 'no venue') || to_char(y.l, ', HH:MI AM')
    from ev x join ev y on x.l::date = y.l::date and x.id < y.id and x.t = y.t and not private.generic_title(x.t)
    where not x.hidden and not y.hidden and private.norm_text(x.venue) is distinct from private.norm_text(y.venue)
  ) r
  order by 2, 3;
$$;

select cron.schedule('event-rules', '35 * * * *',
  'select count(*) from private.apply_venue_rules(); select count(*) from private.hide_duplicate_events(); select count(*) from private.hold_unclear_events();');

-- Show again the generic-title listings hidden as a copy of one at another venue; the run below re-hides any
-- that are still duplicates under the rules above.
update public.events e set hidden = false, hidden_reason = null, duplicate_of = null
from public.events k
where k.id = e.duplicate_of and e.hidden and e.hidden_reason = 'duplicate' and e.starts_at > now() - interval '12 hours'
  and private.generic_title(private.norm_text(e.title))
  and private.norm_text(e.venue) is distinct from private.norm_text(k.venue);
select count(*) from private.hide_duplicate_events();
select count(*) from private.hold_unclear_events();
