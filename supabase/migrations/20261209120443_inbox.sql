-- Notifications screen: every push a member was sent stays in the app (the 🔔 in the header), so one they
-- swiped away, or one that never reached their phone (notifications off, website only), can still be seen.
-- The push functions save one row per member per send (_shared/push.ts), whether or not they have a phone set up.
create table public.inbox (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.profiles (id) on delete cascade,
  -- The send it came from, the same for everyone in one send; tapping the push marks it read.
  notice uuid,
  title text not null check (char_length(title) <= 200),
  body text not null default '' check (char_length(body) <= 1000),
  -- What a tap opens (path, url, reply_to), as in the push itself.
  data jsonb not null default '{}',
  job text,
  created_at timestamptz not null default now(),
  read_at timestamptz
);
create index inbox_user_recent_idx on public.inbox (user_id, created_at desc);
create index inbox_unread_idx on public.inbox (user_id) where read_at is null;
create index inbox_notice_idx on public.inbox (notice) where notice is not null;
alter table public.inbox enable row level security;
create policy "members read their notifications" on public.inbox for select to authenticated
  using (user_id = auth.uid());
revoke all on public.inbox from anon, authenticated;
grant select on public.inbox to authenticated;

/** Marks your notifications read: one send (a tapped push), or all of them (opening the Notifications screen). */
create function public.mark_inbox_read(p_notice uuid default null)
returns void language sql security definer set search_path = public as $$
  update public.inbox set read_at = now()
  where user_id = auth.uid() and read_at is null and (p_notice is null or notice = p_notice);
$$;
revoke all on function public.mark_inbox_read(uuid) from public, anon;
grant execute on function public.mark_inbox_read(uuid) to authenticated;

-- Kept for 60 days.
select cron.schedule('inbox-cleanup', '23 9 * * *', $$
  delete from public.inbox where created_at < now() - interval '60 days';
$$);
