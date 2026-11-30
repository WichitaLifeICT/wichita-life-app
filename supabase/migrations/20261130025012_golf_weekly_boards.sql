-- Mini golf: a weekly board next to the all-time one, for each hole and for all 9 holes. The week ends Sunday
-- at 11:59 PM Wichita time (the same week as Air Capital Pinball's board).
-- The all-time functions stay as they were; the weekly ones are added beside them.

create or replace function private.wichita_week(at timestamptz default now())
returns date language sql stable set search_path = public as $$
  select date_trunc('week', at at time zone 'America/Chicago')::date;
$$;
revoke execute on function private.wichita_week(timestamptz) from public, anon, authenticated;

-- Each member's best on each hole, each week.
create table public.golf_week_scores (
  member_id uuid not null references public.profiles (id) on delete cascade,
  -- Monday of the week (Wichita time).
  week_start date not null,
  hole smallint not null check (hole between 1 and 9),
  best smallint not null check (best between 1 and 99),
  -- When they first got it: ties go to whoever got there first.
  best_at timestamptz not null default now(),
  primary key (member_id, week_start, hole)
);
create index golf_week_scores_board on public.golf_week_scores (week_start, hole, best, best_at);
alter table public.golf_week_scores enable row level security;
revoke all on public.golf_week_scores from anon, authenticated;

-- This week so far: all-time bests made this week are this week's bests too.
insert into public.golf_week_scores (member_id, week_start, hole, best, best_at)
select g.member_id, private.wichita_week(), g.hole, g.best, g.best_at
from public.golf_scores g
where g.best_at >= (private.wichita_week()::timestamp at time zone 'America/Chicago');

-- Records a finished hole: keeps the all-time best (returned with its place, as before) and this week's best.
create or replace function public.golf_post_score(p_hole int, p_strokes int)
returns table (best int, place bigint, improved boolean)
language plpgsql
security definer
set search_path = public
as $$
#variable_conflict use_column
declare
  me uuid := auth.uid();
  prev public.golf_scores;
  repeat boolean := false;
begin
  if me is null then raise exception 'Sign in to post a score' using errcode = '28000'; end if;
  if p_hole is null or p_hole not between 1 and 9 or p_strokes is null or p_strokes not between 1 and 99 then
    raise exception 'That score doesn''t fit' using errcode = '22023';
  end if;
  select * into prev from public.golf_scores g where g.member_id = me and g.hole = p_hole for update;
  if prev.member_id is null then
    insert into public.golf_scores (member_id, hole, best) values (me, p_hole, p_strokes);
  elsif prev.last_at > now() - interval '3 seconds' then
    repeat := true; -- a repeat tap or a script: ignore it
  else
    update public.golf_scores g
    set rounds = g.rounds + 1,
        last_at = now(),
        best = least(g.best, p_strokes),
        best_at = case when p_strokes < g.best then now() else g.best_at end
    where g.member_id = me and g.hole = p_hole;
  end if;
  if not repeat then
    insert into public.golf_week_scores as w (member_id, week_start, hole, best)
    values (me, private.wichita_week(), p_hole, p_strokes)
    on conflict (member_id, week_start, hole) do update
      set best = least(w.best, excluded.best),
          best_at = case when excluded.best < w.best then now() else w.best_at end;
  end if;
  return query
  select s.best::int,
         (select count(*) + 1 from public.golf_scores o join public.profiles p on p.id = o.member_id
          where o.hole = p_hole and o.member_id <> me and not p.test_account
            and (o.best < s.best or (o.best = s.best and o.best_at < s.best_at))),
         prev.member_id is null or p_strokes < prev.best
  from public.golf_scores s where s.member_id = me and s.hole = p_hole;
end;
$$;

-- Your best on a hole this week, and your place on this week's board.
create or replace function public.golf_week_best(p_hole int)
returns table (week_best int, week_place bigint)
language sql
stable
security definer
set search_path = public
as $$
  select w.best::int,
         (select count(*) + 1 from public.golf_week_scores o join public.profiles p on p.id = o.member_id
          where o.week_start = w.week_start and o.hole = w.hole and o.member_id <> w.member_id and not p.test_account
            and (o.best < w.best or (o.best = w.best and o.best_at < w.best_at)))
  from public.golf_week_scores w
  where w.member_id = auth.uid() and w.week_start = private.wichita_week() and w.hole = p_hole;
$$;

-- One hole's board, this week ('week') or all time ('all'). Every argument is required, so it never gets
-- mixed up with the older golf_leaderboard(p_hole, p_limit), which stays as the all-time board.
create or replace function public.golf_leaderboard(p_hole int, p_limit int, p_board text)
returns table (place bigint, name text, best int, best_at timestamptz, is_me boolean, players bigint)
language sql
stable
security definer
set search_path = public
as $$
  with src as (
    select g.member_id, g.best, g.best_at from public.golf_scores g
    where coalesce(p_board, 'all') <> 'week' and g.hole = p_hole
    union all
    select w.member_id, w.best, w.best_at from public.golf_week_scores w
    where p_board = 'week' and w.week_start = private.wichita_week() and w.hole = p_hole
  ),
  ranked as (
    select row_number() over (order by s.best, s.best_at, s.member_id) as place,
           coalesce(nullif(btrim(p.display_name), ''), 'Golfer') as name,
           s.best::int as best,
           s.best_at,
           s.member_id = auth.uid() as is_me,
           count(*) over () as players
    from src s
    join public.profiles p on p.id = s.member_id
    -- Test accounts stay off the board (they still see their own score).
    where not p.test_account or s.member_id = auth.uid()
  )
  select place, name, best, best_at, coalesce(is_me, false), players
  from ranked
  where place <= least(greatest(coalesce(p_limit, 10), 1), 50) or is_me
  order by place;
$$;

-- All 9 holes, this week or all time: each member's best on every hole, added up. Only members who've
-- sunk all 9 are ranked (ties go to whoever finished their set first); a member partway through gets their
-- own progress. The older golf_course_leaderboard(p_limit) stays as the all-time board.
create or replace function public.golf_course_leaderboard(p_limit int, p_board text)
returns table (place bigint, name text, total int, holes int, finished_at timestamptz, is_me boolean, players bigint)
language sql
stable
security definer
set search_path = public
as $$
  with src as (
    select g.member_id, g.best, g.best_at from public.golf_scores g
    where coalesce(p_board, 'all') <> 'week'
    union all
    select w.member_id, w.best, w.best_at from public.golf_week_scores w
    where p_board = 'week' and w.week_start = private.wichita_week()
  ),
  per as (
    select s.member_id, sum(s.best)::int as total, count(*)::int as holes, max(s.best_at) as finished_at
    from src s
    join public.profiles p on p.id = s.member_id
    -- Test accounts stay off the board (they still see their own progress).
    where not p.test_account or s.member_id = auth.uid()
    group by s.member_id
  ),
  ranked as (
    select per.*, row_number() over (order by total, finished_at, member_id) as place, count(*) over () as players
    from per
    where holes = 9
  )
  select r.place, coalesce(nullif(btrim(p.display_name), ''), 'Golfer'), r.total, r.holes, r.finished_at,
         coalesce(r.member_id = auth.uid(), false), r.players
  from ranked r
  join public.profiles p on p.id = r.member_id
  where r.place <= least(greatest(coalesce(p_limit, 10), 1), 50) or r.member_id = auth.uid()
  union all
  select null, coalesce(nullif(btrim(p.display_name), ''), 'Golfer'), per.total, per.holes, per.finished_at, true,
         (select count(*) from per where holes = 9)
  from per
  join public.profiles p on p.id = per.member_id
  where per.member_id = auth.uid() and per.holes < 9
  order by 1 nulls last;
$$;

revoke execute on function public.golf_week_best(int) from public, anon;
revoke execute on function public.golf_leaderboard(int, int, text) from public;
revoke execute on function public.golf_course_leaderboard(int, text) from public;
grant execute on function public.golf_week_best(int) to authenticated;
grant execute on function public.golf_leaderboard(int, int, text) to anon, authenticated;
grant execute on function public.golf_course_leaderboard(int, text) to anon, authenticated;
