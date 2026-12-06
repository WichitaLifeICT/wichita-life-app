-- Likes on board posts (group boards and the community board). Anyone signed in can like a live post
-- once and take it back. The post keeps a like_count, the way it keeps reply_count, so boards don't count
-- rows. Who liked what is private: members only ever see their own likes.

alter table public.threads add column like_count int not null default 0;

create table public.thread_likes (
  thread_id uuid not null references public.threads(id) on delete cascade,
  user_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (thread_id, user_id)
);
create index thread_likes_user_idx on public.thread_likes (user_id);

alter table public.thread_likes enable row level security;
create policy "see own likes" on public.thread_likes for select to authenticated using (user_id = auth.uid());
create policy "like live posts" on public.thread_likes for insert to authenticated
  with check (
    user_id = auth.uid()
    and exists (select 1 from public.threads t where t.id = thread_id and t.status = 'approved')
  );
create policy "take back own likes" on public.thread_likes for delete to authenticated using (user_id = auth.uid());
revoke all on public.thread_likes from anon, authenticated;
-- anon can select (and sees nothing) so the boards' "did I like this" lookup works signed out too.
grant select on public.thread_likes to anon, authenticated;
grant insert, delete on public.thread_likes to authenticated;

create or replace function private.refresh_thread_like_count()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  tid uuid := coalesce(new.thread_id, old.thread_id);
begin
  update public.threads set like_count = (select count(*) from public.thread_likes where thread_id = tid)
  where id = tid;
  return null;
end;
$$;
revoke execute on function private.refresh_thread_like_count() from public, anon, authenticated;
create trigger thread_likes_refresh_count after insert or delete on public.thread_likes
  for each row execute function private.refresh_thread_like_count();

-- A new post starts with no likes, whatever the app sends.
create or replace function private.thread_starts_unliked()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if current_user in ('authenticated', 'anon') then
    new.like_count := 0;
  end if;
  return new;
end;
$$;
revoke execute on function private.thread_starts_unliked() from public, anon, authenticated;
create trigger threads_start_unliked before insert on public.threads
  for each row execute function private.thread_starts_unliked();
