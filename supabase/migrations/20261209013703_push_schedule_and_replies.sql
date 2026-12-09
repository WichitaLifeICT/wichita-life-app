-- Staff tools → Send a push, part 2:
--  * Schedule a push for later. A minute-by-minute job posts to send-push only when one is due, and
--    send-push claims each push (status 'sending') so it can only go out once.
--  * A tap can open any app screen or any web page (staff_pushes.opens: 'app', 'shop', a shop product's
--    handle, an app path like '/meet', or an https link).
--  * Let members reply. Replies are feedback (kind 'push_reply') linked to the push: only staff can read
--    them, in Staff tools → Feedback, and staff can answer there like any feedback.

-- Scheduling and the send record ------------------------------------------------------------------
alter table public.staff_pushes drop constraint staff_pushes_status_check;
alter table public.staff_pushes add constraint staff_pushes_status_check
  check (status in ('draft', 'scheduled', 'sending', 'sent'));
alter table public.staff_pushes
  add column send_at timestamptz,
  add column allow_replies boolean not null default false,
  -- Why the last try didn't go out (the push goes back to Drafts with this shown on it).
  add column last_error text check (last_error is null or char_length(last_error) <= 500),
  add constraint staff_pushes_opens_check check (char_length(opens) <= 500),
  -- Members are promised nothing arrives between 9pm and 8am Wichita time.
  add constraint staff_pushes_scheduled_check check (
    status <> 'scheduled'
    or (send_at is not null and extract(hour from send_at at time zone 'America/Chicago') between 8 and 20)
  );
create index staff_pushes_due_idx on public.staff_pushes (send_at) where status = 'scheduled';

select cron.schedule('push-scheduled', '* * * * *', $$
  select net.http_post(
    url := 'https://rbxmzybuduluzpvtgfil.supabase.co/functions/v1/send-push',
    headers := jsonb_build_object('Content-Type', 'application/json',
      'x-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'cron_secret')),
    body := '{"scheduled":true}'::jsonb,
    timeout_milliseconds := 120000
  )
  where exists (select 1 from public.staff_pushes where status = 'scheduled' and send_at <= now());
$$);

-- Replies -----------------------------------------------------------------------------------------
alter table public.feedback drop constraint feedback_kind_check;
alter table public.feedback add constraint feedback_kind_check
  check (kind in ('idea', 'bug', 'love', 'other', 'spotlight', 'push_reply'));
-- A reply can be as short as "Yes!" or "🙌"; other feedback still needs a few words.
alter table public.feedback drop constraint feedback_message_check;
alter table public.feedback add constraint feedback_message_check check (
  char_length(message) <= 4000 and (char_length(message) >= 3 or (kind = 'push_reply' and char_length(btrim(message)) >= 1))
);
alter table public.feedback add column staff_push_id uuid references public.staff_pushes (id) on delete set null;
create index feedback_staff_push_idx on public.feedback (staff_push_id) where staff_push_id is not null;
-- Replies only come through reply_to_push, which checks the push takes replies.
alter policy "anyone can send feedback" on public.feedback with check (
  (user_id is null or user_id = auth.uid()) and status = 'new' and staff_note is null
  and kind <> 'push_reply' and staff_push_id is null
);

/** What a push said, for the screen its notification opens. Only pushes that went out; nothing to list. */
create function public.push_message(p_id uuid)
returns table (id uuid, title text, body text, opens text, allow_replies boolean, sent_at timestamptz, group_slug text)
language sql stable security definer set search_path = public as $$
  select s.id, s.title, s.body, s.opens, s.allow_replies, s.sent_at, g.slug
  from public.staff_pushes s
  left join public.groups g on g.id = s.group_id
  where s.id = p_id and s.status = 'sent' and auth.uid() is not null;
$$;
revoke all on function public.push_message(uuid) from public, anon;
grant execute on function public.push_message(uuid) to authenticated;

/**
 * A member's reply to a push that takes replies. It goes to the staff feedback inbox (only staff can read
 * it), tagged with the push's title. At most 5 replies per member per push.
 */
create function public.reply_to_push(p_id uuid, p_message text, p_platform text default null, p_app_version text default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  me uuid := auth.uid();
  push record;
  msg text := btrim(coalesce(p_message, ''));
  new_id uuid;
begin
  if me is null then raise exception 'Sign in to reply.' using errcode = '42501'; end if;
  select s.title, s.status, s.allow_replies into push from public.staff_pushes s where s.id = p_id;
  if not found or push.status <> 'sent' or not push.allow_replies then
    raise exception 'This notification doesn''t take replies.' using errcode = 'check_violation';
  end if;
  if msg = '' then raise exception 'Write your reply first.' using errcode = 'check_violation'; end if;
  if char_length(msg) > 1000 then raise exception 'Keep it under 1,000 characters.' using errcode = 'check_violation'; end if;
  if (select count(*) from public.feedback f where f.staff_push_id = p_id and f.user_id = me) >= 5 then
    raise exception 'You''ve replied to this one a few times. We''ll get back to you.' using errcode = 'check_violation';
  end if;
  insert into public.feedback (user_id, kind, message, screen, platform, app_version, status, staff_push_id)
  values (me, 'push_reply', msg, left(push.title, 200), left(p_platform, 40), left(p_app_version, 40), 'new', p_id)
  returning id into new_id;
  return new_id;
end $$;
revoke all on function public.reply_to_push(uuid, text, text, text) from public, anon;
grant execute on function public.reply_to_push(uuid, text, text, text) to authenticated;
