-- Staff reply to a member's feedback inside the app (Staff tools → Feedback → Reply in app). The member gets
-- a push ("Wichita Life replied to your feedback"), held overnight like friend notifications, and reads the
-- reply on Your feedback (my_feedback()). Guests' feedback (no account) can only be answered by email.
create table public.feedback_replies (
  id uuid primary key default gen_random_uuid(),
  feedback_id uuid not null references public.feedback (id) on delete cascade,
  author_id uuid default auth.uid() references public.profiles (id) on delete set null,
  body text not null check (char_length(btrim(body)) between 1 and 2000),
  created_at timestamptz not null default now()
);
create index feedback_replies_feedback_idx on public.feedback_replies (feedback_id, created_at);
alter table public.feedback_replies enable row level security;
create policy "staff read feedback replies" on public.feedback_replies for select using (private.is_staff());
create policy "staff reply to member feedback" on public.feedback_replies for insert to authenticated
  with check (
    private.is_staff() and author_id = auth.uid()
    and exists (select 1 from public.feedback f where f.id = feedback_id and f.user_id is not null)
  );
create policy "staff delete feedback replies" on public.feedback_replies for delete using (private.is_staff());
revoke all on public.feedback_replies from anon, authenticated;
grant select, insert, delete on public.feedback_replies to authenticated;

-- A member's own feedback with the replies to it, newest conversation first. Members never read the feedback
-- table itself (it has staff notes), and replies show as from Wichita Life, not a staff member's name.
create or replace function public.my_feedback()
returns table (id uuid, kind text, message text, created_at timestamptz, replies jsonb)
language sql
stable
security definer
set search_path = public
as $$
  select f.id, f.kind, f.message, f.created_at,
    coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'body', r.body, 'created_at', r.created_at) order by r.created_at)
              from public.feedback_replies r where r.feedback_id = f.id), '[]'::jsonb)
  from public.feedback f
  where auth.uid() is not null and f.user_id = auth.uid()
  order by coalesce((select max(r.created_at) from public.feedback_replies r where r.feedback_id = f.id), f.created_at) desc
  limit 50;
$$;
revoke execute on function public.my_feedback() from public, anon;
grant execute on function public.my_feedback() to authenticated;

-- Each reply tells its member (private.notify holds it during quiet hours, 9pm to 8am).
create or replace function private.feedback_reply_notify()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  perform private.notify('feedback_reply', jsonb_build_object('reply', new.id));
  return null;
end;
$$;
revoke execute on function private.feedback_reply_notify() from public, anon, authenticated;
create trigger feedback_reply_notify after insert on public.feedback_replies
  for each row execute function private.feedback_reply_notify();

-- Feedback replies are sent by send-push (the other person-to-person pushes by push-jobs).
create or replace function private.post_push(job text, payload jsonb)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  perform net.http_post(
    url := 'https://rbxmzybuduluzpvtgfil.supabase.co/functions/v1/'
      || case when job = 'feedback_reply' then 'send-push' else 'push-jobs' end,
    headers := jsonb_build_object('Content-Type', 'application/json',
      'x-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'cron_secret')),
    body := jsonb_build_object('job', job) || payload,
    timeout_milliseconds := 30000
  );
end $$;
