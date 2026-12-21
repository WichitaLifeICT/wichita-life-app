-- Shows with two performances in a day (a 2 PM matinee and a 7:30 show) lost one to the duplicate filter:
-- same title, same day, same venue counted as one listing. Now, when any source lists two performances of a
-- show that day at least two hours apart, listings that far apart are kept as separate shows. A single show
-- listed twice (say doors at 5 and the show at 8 from two sources) and a time-zone slip (12:30-6 AM) are
-- still caught as before.

-- Returns the events it hid and the listing it kept for each. dry_run = true only reports them.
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
  )
  insert into _dup_pairs
  select x.id, y.id from ev x join ev y on x.d = y.d and x.id < y.id
  where (
      x.t = y.t
      or (length(x.t) <= length(y.t) and not private.generic_title(x.t) and private.words_in(x.t, y.t))
      or (length(y.t) < length(x.t) and not private.generic_title(y.t) and private.words_in(y.t, x.t))
    )
    and (
      (x.v not in ('', 'wichita', 'wichita ks', 'tbd', 'online') and y.v not in ('', 'wichita', 'wichita ks', 'tbd', 'online')
        and (private.words_in(x.v, y.v) or private.words_in(y.v, x.v)))
      or (abs(extract(epoch from x.starts_at - y.starts_at)) <= 900 and x.ends_at is not null and x.ends_at = y.ends_at)
      or (x.t = y.t and abs(extract(epoch from x.starts_at - y.starts_at)) <= 900)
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

-- Re-check the ones hidden two hours or more from the listing they were hidden for. Those that are still
-- duplicates under the new rule are hidden again by the run below; staff un-hides aren't touched.
update public.events e set hidden = false, hidden_reason = null, duplicate_of = null
from public.events k
where k.id = e.duplicate_of and e.hidden and e.hidden_reason = 'duplicate' and e.starts_at > now()
  and abs(extract(epoch from e.starts_at - k.starts_at)) >= 7200;
select count(*) from private.hide_duplicate_events();
