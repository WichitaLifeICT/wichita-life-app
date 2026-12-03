-- Troll Patrol leaderboards, kept like pinball's: this week's high scores (the week ends Sunday at
-- 11:59 PM Wichita time) and all-time high scores, by member name. Each member keeps one best score per
-- week; their all-time best is the highest of those. A round has to be started first (troll_start) and
-- lasts at least 30 seconds; no round scores more than 60,000.

create table public.troll_scores (
  member_id uuid not null references public.profiles (id) on delete cascade,
  week_start date not null,
  best integer not null check (best between 0 and 60000),
  best_at timestamptz not null default now(),
  games integer not null default 1,
  last_at timestamptz not null default now(),
  primary key (member_id, week_start)
);
create index troll_scores_week on public.troll_scores (week_start, best desc, best_at);
create index troll_scores_best on public.troll_scores (member_id, best desc);
alter table public.troll_scores enable row level security;
revoke all on public.troll_scores from anon, authenticated;

create table private.troll_games (
  member_id uuid primary key references public.profiles (id) on delete cascade,
  started_at timestamptz not null default now()
);
alter table private.troll_games enable row level security;
revoke all on private.troll_games from anon, authenticated;

create or replace function public.troll_start()
returns void
language plpgsql
security definer
set search_path = public
as $$
declare me uuid := auth.uid();
begin
  if me is null then raise exception 'Sign in to play' using errcode = '28000'; end if;
  insert into private.troll_games (member_id, started_at) values (me, now())
  on conflict (member_id) do update set started_at = now();
end;
$$;

create or replace function public.troll_post_score(p_score int)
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
  prev public.troll_scores;
  prev_all int;
  mine_all int;
  mine_all_at timestamptz;
begin
  if me is null then raise exception 'Sign in to post a score' using errcode = '28000'; end if;
  if p_score is null or p_score not between 0 and 60000 then
    raise exception 'That score doesn''t fit' using errcode = '22023';
  end if;
  delete from private.troll_games g where g.member_id = me returning g.started_at into started;
  if started is null then raise exception 'Start a round first' using errcode = '22023'; end if;
  -- A round is 30 seconds (a few seconds of slack for slow phones), and expires after 15 minutes.
  if now() - started < interval '26 seconds' or now() - started > interval '15 minutes' then
    raise exception 'That score doesn''t fit' using errcode = '22023';
  end if;

  select coalesce(max(s.best), -1) into prev_all from public.troll_scores s where s.member_id = me;
  select * into prev from public.troll_scores s where s.member_id = me and s.week_start = wk for update;
  if prev.member_id is null then
    insert into public.troll_scores (member_id, week_start, best) values (me, wk, p_score);
  else
    update public.troll_scores s
    set games = s.games + 1,
        last_at = now(),
        best = greatest(s.best, p_score),
        best_at = case when p_score > s.best then now() else s.best_at end
    where s.member_id = me and s.week_start = wk;
  end if;

  select s.best, s.best_at into mine_all, mine_all_at
  from public.troll_scores s where s.member_id = me order by s.best desc, s.best_at limit 1;

  return query
  select s.best,
         (select count(*) + 1 from public.troll_scores o join public.profiles p on p.id = o.member_id
          where o.week_start = wk and o.member_id <> me and not p.test_account
            and (o.best > s.best or (o.best = s.best and o.best_at < s.best_at))),
         mine_all,
         (select count(*) + 1 from (
            select distinct on (o.member_id) o.member_id, o.best, o.best_at
            from public.troll_scores o join public.profiles p on p.id = o.member_id
            where o.member_id <> me and not p.test_account
            order by o.member_id, o.best desc, o.best_at
          ) t where t.best > mine_all or (t.best = mine_all and t.best_at < mine_all_at)),
         prev.member_id is null or p_score > prev.best,
         p_score > prev_all
  from public.troll_scores s where s.member_id = me and s.week_start = wk;
end;
$$;

create or replace function public.troll_leaderboard(p_board text default 'week', p_limit int default 10)
returns table (place bigint, name text, score int, scored_at timestamptz, is_me boolean, players bigint)
language sql
stable
security definer
set search_path = public
as $$
  with bests as (
    select distinct on (s.member_id) s.member_id, s.best, s.best_at
    from public.troll_scores s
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
    where not p.test_account or b.member_id = auth.uid()
  )
  select place, name, score, scored_at, coalesce(is_me, false), players
  from ranked
  where place <= least(greatest(coalesce(p_limit, 10), 1), 50) or is_me
  order by place;
$$;

revoke execute on function public.troll_start() from public, anon;
revoke execute on function public.troll_post_score(int) from public, anon;
revoke execute on function public.troll_leaderboard(text, int) from public;
grant execute on function public.troll_start() to authenticated;
grant execute on function public.troll_post_score(int) to authenticated;
grant execute on function public.troll_leaderboard(text, int) to anon, authenticated;
