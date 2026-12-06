-- Comments and likes on your board posts (group boards and the community board) now notify you.
-- Comments: at most one push per post an hour, bundled ("3 new comments on your post"). Likes: at most
-- one a day per post ("5 people liked your post"). Your own comments and likes, and people you blocked,
-- don't count. A new switch, notification_prefs.posts ("Comments and likes on my posts"), is on by
-- default. Nothing goes out 9pm–8am Wichita time: it waits and is bundled into the first morning run.
-- The post-activity edge function writes the words and sends.

alter table public.notification_prefs add column posts boolean not null default true;
grant select (posts), insert (posts), update (posts) on public.notification_prefs to authenticated;

-- When each post's author was last told about its comments and its likes. New activity is what came
-- after that (or after the post went up).
create table private.post_activity_sent (
  thread_id uuid not null references public.threads(id) on delete cascade,
  kind text not null check (kind in ('comments', 'likes')),
  sent_at timestamptz not null,
  primary key (thread_id, kind)
);
-- Start from now: comments and likes from before this don't notify anyone.
insert into private.post_activity_sent (thread_id, kind, sent_at)
select t.id, k, now() from public.threads t cross join unnest(array['comments', 'likes']) k;

create or replace function private.post_activity_push(payload jsonb)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  perform net.http_post(
    url := 'https://rbxmzybuduluzpvtgfil.supabase.co/functions/v1/post-activity',
    headers := jsonb_build_object('Content-Type', 'application/json',
      'x-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'cron_secret')),
    body := payload,
    timeout_milliseconds := 30000
  );
end;
$$;
revoke execute on function private.post_activity_push(jsonb) from public, anon, authenticated;

-- Every 10 minutes: one push per post that has new comments (an hour since its last) or new likes (a day
-- since its last). Returns how many pushes it asked post-activity to send.
create or replace function private.queue_post_activity(at timestamptz default now())
returns int
language plpgsql
security definer
set search_path = public
as $$
declare
  r record;
  n int := 0;
begin
  if private.quiet_hours(at) then return 0; end if;

  for r in
    select t.id as thread_id, t.author_id, count(*) as cnt,
      (array_agg(rp.author_id order by rp.created_at desc))[1] as last_from,
      (array_agg(rp.body order by rp.created_at desc))[1] as last_body
    from public.threads t
    join public.replies rp on rp.thread_id = t.id and rp.status = 'approved' and rp.author_id <> t.author_id
    left join private.post_activity_sent s on s.thread_id = t.id and s.kind = 'comments'
    where t.status = 'approved'
      and rp.created_at > coalesce(s.sent_at, t.created_at)
      and rp.created_at <= at
      and (s.sent_at is null or s.sent_at <= at - interval '1 hour')
      and not exists (select 1 from public.blocks b where b.blocker_id = t.author_id and b.blocked_id = rp.author_id)
    group by t.id, t.author_id
    limit 200
  loop
    insert into private.post_activity_sent (thread_id, kind, sent_at) values (r.thread_id, 'comments', at)
      on conflict (thread_id, kind) do update set sent_at = excluded.sent_at;
    if coalesce((select p.posts from public.notification_prefs p where p.user_id = r.author_id), true) then
      perform private.post_activity_push(jsonb_build_object('kind', 'comments', 'thread', r.thread_id,
        'to', r.author_id, 'count', r.cnt, 'from', r.last_from, 'snippet', left(r.last_body, 120)));
      n := n + 1;
    end if;
  end loop;

  for r in
    select t.id as thread_id, t.author_id, count(*) as cnt,
      (array_agg(l.user_id order by l.created_at desc))[1] as last_from
    from public.threads t
    join public.thread_likes l on l.thread_id = t.id and l.user_id <> t.author_id
    left join private.post_activity_sent s on s.thread_id = t.id and s.kind = 'likes'
    where t.status = 'approved'
      and l.created_at > coalesce(s.sent_at, t.created_at)
      and l.created_at <= at
      -- 23 hours, so a run a few minutes early still counts as a day.
      and (s.sent_at is null or s.sent_at <= at - interval '23 hours')
      and not exists (select 1 from public.blocks b where b.blocker_id = t.author_id and b.blocked_id = l.user_id)
    group by t.id, t.author_id
    limit 200
  loop
    insert into private.post_activity_sent (thread_id, kind, sent_at) values (r.thread_id, 'likes', at)
      on conflict (thread_id, kind) do update set sent_at = excluded.sent_at;
    if coalesce((select p.posts from public.notification_prefs p where p.user_id = r.author_id), true) then
      perform private.post_activity_push(jsonb_build_object('kind', 'likes', 'thread', r.thread_id,
        'to', r.author_id, 'count', r.cnt, 'from', r.last_from));
      n := n + 1;
    end if;
  end loop;

  return n;
end;
$$;
revoke execute on function private.queue_post_activity(timestamptz) from public, anon, authenticated;

select cron.schedule('post-activity', '*/10 * * * *', 'select private.queue_post_activity()');
