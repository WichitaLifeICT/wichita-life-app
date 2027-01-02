-- Troll Patrol: every bonk takes 2 seconds off the 30-second clock, so a round with a few bonks really lasts
-- well under 30 seconds (the shortest possible is about 12, countdown included), and those scores were being
-- rejected as "That score doesn't fit". Accept rounds from 10 seconds, and up to an hour (a round paused while
-- the phone was in the background).
create or replace function public.troll_post_score(p_score integer)
 returns table(week_best integer, week_place bigint, all_best integer, all_place bigint, new_week_best boolean, new_all_best boolean)
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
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
  -- A round is 30 seconds on the clock, but bonks take time off it (about 12 seconds at the very least), and it
  -- expires after an hour.
  if now() - started < interval '10 seconds' or now() - started > interval '60 minutes' then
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
$function$;
