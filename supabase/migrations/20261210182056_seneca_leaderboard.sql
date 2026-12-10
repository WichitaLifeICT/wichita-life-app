-- Seneca Street Liquor (beta game at /beta/seneca-street-liquor/) gets high score boards like Troll
-- Patrol's: this week's best (the week ends Sunday at 11:59 PM Wichita time) and all time, by member
-- name. Anyone can play; signed-in members' scores go on the boards. Each member keeps one best per
-- week, with the level it reached; their all-time best is the highest of those.
-- A score has to come from a round started on the server (seneca_start), and has to fit the levels
-- reached: a crossing is worth at most 320 points (100 for the rows, 100 for making it, 3 a second
-- left on the 40-second clock), each of the 3 lives can earn at most 90 more before it's lost, and a
-- crossing takes at least about 2.8 seconds.

create table public.seneca_scores (
  member_id uuid not null references public.profiles (id) on delete cascade,
  week_start date not null,
  best integer not null check (best between 0 and 200000),
  best_level integer not null check (best_level between 1 and 600),
  best_at timestamptz not null default now(),
  games integer not null default 1,
  last_at timestamptz not null default now(),
  primary key (member_id, week_start)
);
create index seneca_scores_week on public.seneca_scores (week_start, best desc, best_at);
create index seneca_scores_best on public.seneca_scores (member_id, best desc);
alter table public.seneca_scores enable row level security;
revoke all on public.seneca_scores from anon, authenticated;

create table private.seneca_games (
  member_id uuid primary key references public.profiles (id) on delete cascade,
  started_at timestamptz not null default now()
);
alter table private.seneca_games enable row level security;
revoke all on private.seneca_games from anon, authenticated;

create or replace function public.seneca_start()
returns void
language plpgsql
security definer
set search_path = public
as $$
declare me uuid := auth.uid();
begin
  if me is null then raise exception 'Sign in to save scores' using errcode = '28000'; end if;
  insert into private.seneca_games (member_id, started_at) values (me, now())
  on conflict (member_id) do update set started_at = now();
end;
$$;

create or replace function public.seneca_post_score(p_score int, p_level int)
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
  prev public.seneca_scores;
  prev_all int;
  mine_all int;
  mine_all_at timestamptz;
begin
  if me is null then raise exception 'Sign in to save scores' using errcode = '28000'; end if;
  if p_score is null or p_level is null or p_level not between 1 and 600
     or p_score not between 0 and least(200000, 320 * (p_level - 1) + 270) then
    raise exception 'That score doesn''t fit' using errcode = '22023';
  end if;
  delete from private.seneca_games g where g.member_id = me returning g.started_at into started;
  if started is null then raise exception 'Start a round first' using errcode = '22023'; end if;
  -- Each level cleared takes at least ~2.8 seconds; a round expires after 3 hours (it can be paused).
  if now() - started < make_interval(secs => (p_level - 1) * 2.5) or now() - started > interval '3 hours' then
    raise exception 'That score doesn''t fit' using errcode = '22023';
  end if;

  select coalesce(max(s.best), -1) into prev_all from public.seneca_scores s where s.member_id = me;
  select * into prev from public.seneca_scores s where s.member_id = me and s.week_start = wk for update;
  if prev.member_id is null then
    insert into public.seneca_scores (member_id, week_start, best, best_level) values (me, wk, p_score, p_level);
  else
    update public.seneca_scores s
    set games = s.games + 1,
        last_at = now(),
        best = greatest(s.best, p_score),
        best_level = case when p_score > s.best then p_level else s.best_level end,
        best_at = case when p_score > s.best then now() else s.best_at end
    where s.member_id = me and s.week_start = wk;
  end if;

  select s.best, s.best_at into mine_all, mine_all_at
  from public.seneca_scores s where s.member_id = me order by s.best desc, s.best_at limit 1;

  return query
  select s.best,
         (select count(*) + 1 from public.seneca_scores o join public.profiles p on p.id = o.member_id
          where o.week_start = wk and o.member_id <> me and not p.test_account
            and (o.best > s.best or (o.best = s.best and o.best_at < s.best_at))),
         mine_all,
         (select count(*) + 1 from (
            select distinct on (o.member_id) o.member_id, o.best, o.best_at
            from public.seneca_scores o join public.profiles p on p.id = o.member_id
            where o.member_id <> me and not p.test_account
            order by o.member_id, o.best desc, o.best_at
          ) t where t.best > mine_all or (t.best = mine_all and t.best_at < mine_all_at)),
         prev.member_id is null or p_score > prev.best,
         p_score > prev_all
  from public.seneca_scores s where s.member_id = me and s.week_start = wk;
end;
$$;

create or replace function public.seneca_leaderboard(p_board text default 'week', p_limit int default 10)
returns table (place bigint, name text, score int, level int, scored_at timestamptz, is_me boolean, players bigint)
language sql
stable
security definer
set search_path = public
as $$
  with bests as (
    select distinct on (s.member_id) s.member_id, s.best, s.best_level, s.best_at
    from public.seneca_scores s
    where p_board = 'all' or s.week_start = private.pinball_week()
    order by s.member_id, s.best desc, s.best_at
  ),
  ranked as (
    select row_number() over (order by b.best desc, b.best_at, b.member_id) as place,
           coalesce(nullif(btrim(p.display_name), ''), 'Player') as name,
           b.best as score,
           b.best_level as level,
           b.best_at as scored_at,
           b.member_id = auth.uid() as is_me,
           count(*) over () as players
    from bests b
    join public.profiles p on p.id = b.member_id
    where not p.test_account or b.member_id = auth.uid()
  )
  select place, name, score, level, scored_at, coalesce(is_me, false), players
  from ranked
  where place <= least(greatest(coalesce(p_limit, 10), 1), 50) or is_me
  order by place;
$$;

revoke execute on function public.seneca_start() from public, anon;
revoke execute on function public.seneca_post_score(int, int) from public, anon;
revoke execute on function public.seneca_leaderboard(text, int) from public;
grant execute on function public.seneca_start() to authenticated;
grant execute on function public.seneca_post_score(int, int) to authenticated;
grant execute on function public.seneca_leaderboard(text, int) to anon, authenticated;
