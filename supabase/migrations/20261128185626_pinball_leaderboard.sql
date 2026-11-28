-- Air Capital Pinball leaderboards: this week's high scores (the week ends Sunday at 11:59 PM Wichita
-- time) and all-time high scores. Each member keeps one best score per week; their all-time best is the
-- highest of those.
--
-- Scores come from the game in the member's browser, so the database guards them: a game has to be
-- started first (pinball_start), and a score can't be more than a fast player could make in the time
-- since then. One score per game.

create table public.pinball_scores (
  member_id uuid not null references public.profiles (id) on delete cascade,
  -- Monday of the week (Wichita time) the score was made.
  week_start date not null,
  best integer not null check (best between 0 and 99999999),
  -- When they first got their best: ties go to whoever got there first.
  best_at timestamptz not null default now(),
  games integer not null default 1,
  last_at timestamptz not null default now(),
  primary key (member_id, week_start)
);
create index pinball_scores_week on public.pinball_scores (week_start, best desc, best_at);
create index pinball_scores_best on public.pinball_scores (member_id, best desc);
alter table public.pinball_scores enable row level security;
revoke all on public.pinball_scores from anon, authenticated;

-- When each member's current game started (cleared when its score is posted).
create table private.pinball_games (
  member_id uuid primary key references public.profiles (id) on delete cascade,
  started_at timestamptz not null default now()
);
alter table private.pinball_games enable row level security;
revoke all on private.pinball_games from anon, authenticated;

-- Monday of this week in Wichita (the weekly board starts over at midnight Sunday night).
create or replace function private.pinball_week(at timestamptz default now())
returns date language sql stable set search_path = public as $$
  select date_trunc('week', at at time zone 'America/Chicago')::date;
$$;

-- The game calls this when a game starts.
create or replace function public.pinball_start()
returns void
language plpgsql
security definer
set search_path = public
as $$
declare me uuid := auth.uid();
begin
  if me is null then raise exception 'Sign in to play' using errcode = '28000'; end if;
  insert into private.pinball_games (member_id, started_at) values (me, now())
  on conflict (member_id) do update set started_at = now();
end;
$$;

-- Records a finished game. Keeps this week's best and returns it with both places.
create or replace function public.pinball_post_score(p_score int)
returns table (week_best int, week_place bigint, all_best int, all_place bigint, new_week_best boolean, new_all_best boolean)
language plpgsql
security definer
set search_path = public
as $$
#variable_conflict use_column
declare
  me uuid := auth.uid();
  wk date := private.pinball_week();
  started timestamptz;
  secs numeric;
  prev public.pinball_scores;
  prev_all int;
  mine_all int;
  mine_all_at timestamptz;
begin
  if me is null then raise exception 'Sign in to post a score' using errcode = '28000'; end if;
  if p_score is null or p_score not between 0 and 99999999 then
    raise exception 'That score doesn''t fit' using errcode = '22023';
  end if;
  delete from private.pinball_games g where g.member_id = me returning g.started_at into started;
  if started is null then raise exception 'Start a game first' using errcode = '22023'; end if;
  -- Even a great player scores well under 100,000 a second, and a game takes a few seconds at least.
  secs := extract(epoch from now() - started);
  if secs < 3 or p_score > secs * 100000 then
    raise exception 'That score doesn''t fit' using errcode = '22023';
  end if;

  select coalesce(max(s.best), -1) into prev_all from public.pinball_scores s where s.member_id = me;
  select * into prev from public.pinball_scores s where s.member_id = me and s.week_start = wk for update;
  if prev.member_id is null then
    insert into public.pinball_scores (member_id, week_start, best) values (me, wk, p_score);
  else
    update public.pinball_scores s
    set games = s.games + 1,
        last_at = now(),
        best = greatest(s.best, p_score),
        best_at = case when p_score > s.best then now() else s.best_at end
    where s.member_id = me and s.week_start = wk;
  end if;

  -- Their all-time best is their best week (the earliest time they reached it breaks ties).
  select s.best, s.best_at into mine_all, mine_all_at
  from public.pinball_scores s where s.member_id = me order by s.best desc, s.best_at limit 1;

  return query
  select s.best,
         (select count(*) + 1 from public.pinball_scores o join public.profiles p on p.id = o.member_id
          where o.week_start = wk and o.member_id <> me and not p.test_account
            and (o.best > s.best or (o.best = s.best and o.best_at < s.best_at))),
         mine_all,
         (select count(*) + 1 from (
            select distinct on (o.member_id) o.member_id, o.best, o.best_at
            from public.pinball_scores o join public.profiles p on p.id = o.member_id
            where o.member_id <> me and not p.test_account
            order by o.member_id, o.best desc, o.best_at
          ) t where t.best > mine_all or (t.best = mine_all and t.best_at < mine_all_at)),
         prev.member_id is null or p_score > prev.best,
         p_score > prev_all
  from public.pinball_scores s where s.member_id = me and s.week_start = wk;
end;
$$;

-- The top of a board ('week' or 'all'), plus your own row if you're further down. Names only, never emails.
create or replace function public.pinball_leaderboard(p_board text default 'week', p_limit int default 10)
returns table (place bigint, name text, score int, scored_at timestamptz, is_me boolean, players bigint)
language sql
stable
security definer
set search_path = public
as $$
  with bests as (
    select distinct on (s.member_id) s.member_id, s.best, s.best_at
    from public.pinball_scores s
    where p_board = 'all' or s.week_start = private.pinball_week()
    order by s.member_id, s.best desc, s.best_at
  ),
  ranked as (
    select row_number() over (order by b.best desc, b.best_at, b.member_id) as place,
           coalesce(nullif(btrim(p.display_name), ''), 'Player') as name,
           b.best as score,
           b.best_at as scored_at,
           b.member_id = auth.uid() as is_me,
           count(*) over () as players
    from bests b
    join public.profiles p on p.id = b.member_id
    -- Test accounts stay off the board (they still see their own score).
    where not p.test_account or b.member_id = auth.uid()
  )
  select place, name, score, scored_at, coalesce(is_me, false), players
  from ranked
  where place <= least(greatest(coalesce(p_limit, 10), 1), 50) or is_me
  order by place;
$$;

revoke execute on function private.pinball_week(timestamptz) from public, anon, authenticated;
revoke execute on function public.pinball_start() from public, anon;
revoke execute on function public.pinball_post_score(int) from public, anon;
revoke execute on function public.pinball_leaderboard(text, int) from public;
grant execute on function public.pinball_start() to authenticated;
grant execute on function public.pinball_post_score(int) to authenticated;
grant execute on function public.pinball_leaderboard(text, int) to anon, authenticated;
