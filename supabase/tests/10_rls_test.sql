-- Security rules: run after the migration (see .github/workflows/ci.yml).
-- Each block raises an exception if a rule doesn't hold.
grant select, insert, update, delete on all tables in schema public to anon, authenticated;
-- Pushes sent right away plus those held overnight (quiet hours depend on when the tests run).
create view public.test_sent_pushes as
  select body from net.requests
  union all select jsonb_build_object('job', job) || payload from private.push_queue;

insert into auth.users (id, raw_user_meta_data) values
  ('11111111-1111-1111-1111-111111111111', '{"display_name":"Ana"}'),
  ('22222222-2222-2222-2222-222222222222', '{}'),
  ('33333333-3333-3333-3333-333333333333', '{}');
insert into public.giveaways (id, title, prize, starts_at, ends_at, rules_url)
  values ('aaaaaaaa-0000-0000-0000-000000000001', 'Test', '$100', now() - interval '1 day', now() + interval '1 day', 'https://example.com');
insert into public.meetups (id, title, starts_at, area, capacity)
  values ('bbbbbbbb-0000-0000-0000-000000000001', 'Walk', now() + interval '1 day', 'Riverside', 2);

-- New accounts get a profile and notification settings
do $$ begin
  if (select count(*) from public.profiles) <> 3 then raise exception 'profiles not created'; end if;
  if (select display_name from public.profiles where id = '11111111-1111-1111-1111-111111111111') <> 'Ana' then raise exception 'display name not copied'; end if;
  if (select count(*) from public.notification_prefs) <> 3 then raise exception 'prefs not created'; end if;
end $$;

set role authenticated;
select set_config('request.jwt.claim.sub', '11111111-1111-1111-1111-111111111111', false);

-- Members can enter, but can't award themselves bonus entries
insert into public.giveaway_entries (giveaway_id, user_id, kind) values ('aaaaaaaa-0000-0000-0000-000000000001', '11111111-1111-1111-1111-111111111111', 'enter');
do $$ begin
  begin
    insert into public.giveaway_entries (giveaway_id, user_id, kind, entries) values ('aaaaaaaa-0000-0000-0000-000000000001', '11111111-1111-1111-1111-111111111111', 'referral', 3);
    raise exception 'bonus entry was allowed';
  exception when insufficient_privilege then null; end;
end $$;

-- Members can't RSVP for someone else
do $$ begin
  begin
    insert into public.rsvps (meetup_id, user_id) values ('bbbbbbbb-0000-0000-0000-000000000001', '22222222-2222-2222-2222-222222222222');
    raise exception 'rsvp for someone else was allowed';
  exception when insufficient_privilege then null; end;
end $$;

-- Board posts must start as pending
do $$ begin
  begin
    insert into public.threads (author_id, category, title, status) values ('11111111-1111-1111-1111-111111111111', 'ask', 'Skip review', 'approved');
    raise exception 'approved post was allowed';
  exception when insufficient_privilege then null; end;
end $$;
insert into public.threads (author_id, category, title) values ('11111111-1111-1111-1111-111111111111', 'ask', 'Best tacos?');

-- Members can't make themselves admin
do $$ begin
  begin
    update public.profiles set role = 'admin' where id = '11111111-1111-1111-1111-111111111111';
    raise exception 'self-promotion was allowed';
  exception when insufficient_privilege then null; end;
end $$;

-- ...but can change their own name, interests and onboarding (broken Dec 28 to Jan 1, 2027)
update public.profiles set display_name = 'Ana B', interests = array['music'], onboarded_at = now()
where id = '11111111-1111-1111-1111-111111111111';
do $$ begin
  if (select display_name from public.profiles where id = '11111111-1111-1111-1111-111111111111') <> 'Ana B' then
    raise exception 'member could not change their own name';
  end if;
end $$;
update public.profiles set display_name = 'Ana' where id = '11111111-1111-1111-1111-111111111111';

-- Capacity: two going, the third waitlisted, and moved up when someone cancels
insert into public.rsvps (meetup_id, user_id) values ('bbbbbbbb-0000-0000-0000-000000000001', '11111111-1111-1111-1111-111111111111');
select set_config('request.jwt.claim.sub', '22222222-2222-2222-2222-222222222222', false);
insert into public.rsvps (meetup_id, user_id) values ('bbbbbbbb-0000-0000-0000-000000000001', '22222222-2222-2222-2222-222222222222');
-- Someone else's pending post stays hidden
do $$ begin
  if exists (select 1 from public.threads) then raise exception 'pending post visible to others'; end if;
end $$;
select set_config('request.jwt.claim.sub', '33333333-3333-3333-3333-333333333333', false);
insert into public.rsvps (meetup_id, user_id) values ('bbbbbbbb-0000-0000-0000-000000000001', '33333333-3333-3333-3333-333333333333');
reset role;

do $$ begin
  if (select status from public.rsvps where user_id = '33333333-3333-3333-3333-333333333333') <> 'waitlist' then raise exception 'third rsvp not waitlisted'; end if;
  if (select going_count from public.meetups where id = 'bbbbbbbb-0000-0000-0000-000000000001') <> 2 then raise exception 'going_count wrong'; end if;
  if (select waitlist_count from public.meetups where id = 'bbbbbbbb-0000-0000-0000-000000000001') <> 1 then raise exception 'waitlist_count wrong'; end if;
  if (select entrant_count from public.giveaways where id = 'aaaaaaaa-0000-0000-0000-000000000001') <> 1 then raise exception 'entrant_count wrong'; end if;
end $$;
delete from public.rsvps where user_id = '11111111-1111-1111-1111-111111111111';
do $$ begin
  if (select status from public.rsvps where user_id = '33333333-3333-3333-3333-333333333333') <> 'going' then raise exception 'waitlist not promoted'; end if;
  if (select going_count from public.meetups where id = 'bbbbbbbb-0000-0000-0000-000000000001') <> 2 then raise exception 'going_count not updated after cancel'; end if;
  if (select waitlist_count from public.meetups where id = 'bbbbbbbb-0000-0000-0000-000000000001') <> 0 then raise exception 'waitlist_count not updated after cancel'; end if;
end $$;

-- Members can't edit counts directly
set role authenticated;
select set_config('request.jwt.claim.sub', '11111111-1111-1111-1111-111111111111', false);
update public.meetups set going_count = 0 where id = 'bbbbbbbb-0000-0000-0000-000000000001';
reset role;
do $$ begin
  if (select going_count from public.meetups where id = 'bbbbbbbb-0000-0000-0000-000000000001') <> 2 then raise exception 'member changed a count'; end if;
end $$;

-- Helper functions are out of the API schema
do $$ begin
  if exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
             where n.nspname = 'public' and p.proname in ('is_staff', 'handle_new_user', 'rsvp_apply_capacity', 'rsvp_promote_waitlist'))
  then raise exception 'helper function still in public schema'; end if;
end $$;

-- Scheduled-job secret: only the real secret passes, and members can't call the check
do $$ begin
  if not public.verify_cron_secret((select decrypted_secret from vault.decrypted_secrets where name = 'cron_secret')) then raise exception 'cron secret rejected'; end if;
  if public.verify_cron_secret('wrong') then raise exception 'wrong cron secret accepted'; end if;
  if has_function_privilege('authenticated', 'public.verify_cron_secret(text)', 'execute') then raise exception 'members can call verify_cron_secret'; end if;
  if has_function_privilege('authenticated', 'public.verify_club_updates_key(text)', 'execute') then raise exception 'members can check the club bot key'; end if;
  if public.verify_club_updates_key('wrong') then raise exception 'wrong club bot key accepted'; end if;
  if has_function_privilege('authenticated', 'public.whatsgood_api_key()', 'execute') or has_function_privilege('anon', 'public.whatsgood_api_key()', 'execute') then raise exception 'members can read the What''s Good key'; end if;
  if (select count(*) from cron.job where jobname in ('sync-beehiiv', 'sync-news')) <> 2 then raise exception 'sync jobs not scheduled'; end if;
end $$;

-- Google sign-ins get a short display name
insert into auth.users (id, raw_user_meta_data) values ('44444444-4444-4444-4444-444444444444', '{"full_name":"Maria de la Cruz"}');
do $$ begin
  if (select display_name from public.profiles where id = '44444444-4444-4444-4444-444444444444') <> 'Maria C.' then raise exception 'google name not shortened'; end if;
end $$;

-- Saving an upcoming event earns the bonus entry, but only after entering
insert into public.events (id, source, source_id, title, starts_at)
  values ('cccccccc-0000-0000-0000-000000000001', 'manual', 'bonus-test', 'Bonus test', now() + interval '2 day');
set role authenticated;
select set_config('request.jwt.claim.sub', '44444444-4444-4444-4444-444444444444', false);
insert into public.saved_events (user_id, event_id) values ('44444444-4444-4444-4444-444444444444', 'cccccccc-0000-0000-0000-000000000001');
reset role;
do $$ begin
  if exists (select 1 from public.giveaway_entries where user_id = '44444444-4444-4444-4444-444444444444') then raise exception 'bonus given without entering'; end if;
end $$;
set role authenticated;
select set_config('request.jwt.claim.sub', '44444444-4444-4444-4444-444444444444', false);
insert into public.giveaway_entries (giveaway_id, user_id, kind) values ('aaaaaaaa-0000-0000-0000-000000000001', '44444444-4444-4444-4444-444444444444', 'enter');
reset role;
do $$ begin
  if (select coalesce(sum(entries), 0) from public.giveaway_entries where user_id = '44444444-4444-4444-4444-444444444444') <> 2 then raise exception 'save-event bonus not given'; end if;
end $$;

-- Staff emails become admins on sign-up; everyone gets an invite code
insert into auth.users (id, email, raw_user_meta_data) values
  ('55555555-5555-5555-5555-555555555555', 'WichitaLifeICT@gmail.com', '{"display_name":"Staff"}'),
  ('66666666-6666-6666-6666-666666666666', 'friend@example.com', '{"display_name":"Friend"}');
do $$ begin
  if (select role from public.profiles where id = '55555555-5555-5555-5555-555555555555') <> 'admin' then raise exception 'staff email not made admin'; end if;
  if (select role from public.profiles where id = '66666666-6666-6666-6666-666666666666') <> 'member' then raise exception 'member made staff'; end if;
  if exists (select 1 from public.profiles where referral_code !~ '^[A-Z2-9]{6}$') then raise exception 'bad invite code'; end if;
end $$;

-- Refer a friend: Maria (entered) refers Friend, gets +3; can't claim twice or use own code
update public.profiles set referral_code = 'MARIA2' where id = '44444444-4444-4444-4444-444444444444';
set role authenticated;
select set_config('request.jwt.claim.sub', '44444444-4444-4444-4444-444444444444', false);
do $$ begin
  if public.claim_referral('MARIA2') <> 'own_code' then raise exception 'own code accepted'; end if;
end $$;
select set_config('request.jwt.claim.sub', '66666666-6666-6666-6666-666666666666', false);
do $$ begin
  if public.claim_referral('nope00') <> 'not_found' then raise exception 'bad code accepted'; end if;
  if public.claim_referral(' maria2 ') <> 'friends' then raise exception 'referral not claimed'; end if;
  if public.claim_referral('MARIA2') <> 'already_claimed' then raise exception 'referral claimed twice'; end if;
end $$;
reset role;
-- A member's invite code makes them friends, and Maria hears about it
do $$ begin
  if not private.are_friends('44444444-4444-4444-4444-444444444444', '66666666-6666-6666-6666-666666666666') then
    raise exception 'invite code did not make them friends';
  end if;
  if (select count(*) from public.test_sent_pushes where body ->> 'job' = 'friend' and body ->> 'kind' = 'invited'
      and body ->> 'to' = '44444444-4444-4444-4444-444444444444') <> 1 then
    raise exception 'inviter not told about the new friend';
  end if;
end $$;
-- A staff invite code still counts for the giveaway but never adds staff as a friend
update public.profiles set referral_code = 'STAFF2' where id = '55555555-5555-5555-5555-555555555555';
insert into auth.users (id, raw_user_meta_data) values
  ('abababab-0000-0000-0000-000000000001', '{"display_name":"New One"}'),
  ('abababab-0000-0000-0000-000000000002', '{"display_name":"New Two"}');
-- ...and a blocked pair isn't made friends either
insert into public.blocks (blocker_id, blocked_id) values ('abababab-0000-0000-0000-000000000002', '44444444-4444-4444-4444-444444444444');
set role authenticated;
select set_config('request.jwt.claim.sub', 'abababab-0000-0000-0000-000000000001', false);
do $$ begin
  if public.claim_referral('STAFF2') <> 'ok' then raise exception 'staff invite code not claimed'; end if;
end $$;
select set_config('request.jwt.claim.sub', 'abababab-0000-0000-0000-000000000002', false);
do $$ begin
  if public.claim_referral('MARIA2') <> 'ok' then raise exception 'blocked invite code not claimed'; end if;
end $$;
reset role;
do $$ begin
  if private.are_friends('55555555-5555-5555-5555-555555555555', 'abababab-0000-0000-0000-000000000001') then
    raise exception 'staff invite code added a friend';
  end if;
  if private.are_friends('44444444-4444-4444-4444-444444444444', 'abababab-0000-0000-0000-000000000002') then
    raise exception 'invite code made a blocked pair friends';
  end if;
  if not exists (select 1 from public.referrals where referred_id = 'abababab-0000-0000-0000-000000000001' and referrer_id = '55555555-5555-5555-5555-555555555555') then
    raise exception 'staff referral not recorded';
  end if;
end $$;
delete from public.blocks where blocker_id = 'abababab-0000-0000-0000-000000000002';
do $$ begin
  if exists (select 1 from public.giveaway_entries where user_id = '44444444-4444-4444-4444-444444444444' and kind = 'referral' and entries > 0) then
    raise exception 'referral bonus given before the friend entered';
  end if;
end $$;
-- The friend enters, so Maria gets her +3
set role authenticated;
select set_config('request.jwt.claim.sub', '66666666-6666-6666-6666-666666666666', false);
insert into public.giveaway_entries (giveaway_id, user_id, kind) values ('aaaaaaaa-0000-0000-0000-000000000001', '66666666-6666-6666-6666-666666666666', 'enter');
reset role;
do $$ begin
  if (select entries from public.giveaway_entries where user_id = '44444444-4444-4444-4444-444444444444' and kind = 'referral') <> 3 then raise exception 'referral bonus not given'; end if;
end $$;
-- An invite from the same Gmail inbox (dots, +tags) doesn't count
insert into auth.users (id, email, raw_user_meta_data) values
  ('77777777-7777-7777-7777-777777777777', 'jane.doe@gmail.com', '{}'),
  ('88888888-8888-8888-8888-888888888888', 'JaneDoe+win@gmail.com', '{}');
update public.profiles set referral_code = 'JANE22' where id = '77777777-7777-7777-7777-777777777777';
set role authenticated;
select set_config('request.jwt.claim.sub', '88888888-8888-8888-8888-888888888888', false);
do $$ begin
  if public.claim_referral('JANE22') <> 'own_code' then raise exception 'same-inbox referral accepted'; end if;
end $$;
reset role;

-- Only staff can draw winners or see attendee emails
set role authenticated;
select set_config('request.jwt.claim.sub', '11111111-1111-1111-1111-111111111111', false);
do $$ begin
  begin
    perform public.draw_giveaway_winner('aaaaaaaa-0000-0000-0000-000000000001');
    raise exception 'member drew a winner';
  exception when insufficient_privilege then null; end;
  begin
    perform public.meetup_attendees('bbbbbbbb-0000-0000-0000-000000000001');
    raise exception 'member saw attendees';
  exception when insufficient_privilege then null; end;
end $$;
select set_config('request.jwt.claim.sub', '55555555-5555-5555-5555-555555555555', false);
do $$ begin
  if (select count(*) from public.draw_giveaway_winner('aaaaaaaa-0000-0000-0000-000000000001')) <> 1 then raise exception 'no winner drawn'; end if;
  -- A redraw clears the old winner's name in the app and their "You won" notification record.
  update public.giveaways set winner_label = 'Old W.', winner_notified_at = now(), entrants_notified_at = now() where id = 'aaaaaaaa-0000-0000-0000-000000000001';
  perform public.draw_giveaway_winner('aaaaaaaa-0000-0000-0000-000000000001');
  if exists (select 1 from public.giveaways where id = 'aaaaaaaa-0000-0000-0000-000000000001' and (winner_label is not null or winner_notified_at is not null or entrants_notified_at is not null)) then
    raise exception 'redraw kept the old winner name or notification';
  end if;
  if (select count(*) from public.meetup_attendees('bbbbbbbb-0000-0000-0000-000000000001')) = 0 then raise exception 'staff cannot see attendees'; end if;
end $$;
reset role;

-- News filter: blocked words hide headlines (whole words only) and re-check when the list changes
insert into public.news_items (source_name, title, url, published_at) values
 ('KSN','Trump rally draws crowd','u1',now()), ('KSN','Two killed in crash on Kellogg','u2',now()),
 ('KSN','New brewery opens in Delano','u3',now()), ('KSN','Deadline extended for property tax','u4',now()),
 ('KSN','Skill-building workshop at library','u5',now()), ('KSN','Police: man shot and killed','u6',now());
do $$ begin
  if (select string_agg(url, ',' order by url) from public.news_items where url like 'u_' and filtered) <> 'u1,u2,u6' then
    raise exception 'news filter wrong: %', (select string_agg(url, ',' order by url) from public.news_items where url like 'u_' and filtered);
  end if;
end $$;
-- The sync jobs save news as service_role, which can't use the private schema; the filter must still run.
grant select, insert, update on public.news_items to service_role;
set role service_role;
insert into public.news_items (source_name, title, url, published_at) values ('KSN', 'Man killed on I-135', 'u7', now());
reset role;
do $$ begin
  if not (select filtered from public.news_items where url = 'u7') then raise exception 'filter skipped for service_role'; end if;
end $$;
delete from public.news_blocked_words where word = 'trump';
do $$ begin
  if (select filtered from public.news_items where url = 'u1') then raise exception 'refilter after removing a word failed'; end if;
end $$;

-- Feedback: anyone can send it, nobody can send it as someone else, only staff read it
set role anon;
select set_config('request.jwt.claim.sub', '', false);
insert into public.feedback (kind, message) values ('idea', 'Add a live music tab please');
insert into public.feedback (kind, message) values ('spotlight', 'Nominee: The baker on Douglas');
do $$ begin
  begin
    insert into public.feedback (user_id, message) values ('11111111-1111-1111-1111-111111111111', 'Pretending to be Ana');
    raise exception 'feedback as someone else was allowed';
  exception when insufficient_privilege then null; end;
  if exists (select 1 from public.feedback) then raise exception 'guest can read feedback'; end if;
end $$;
reset role;
set role authenticated;
select set_config('request.jwt.claim.sub', '11111111-1111-1111-1111-111111111111', false);
insert into public.feedback (user_id, kind, message) values ('11111111-1111-1111-1111-111111111111', 'bug', 'Map is blank');
do $$ begin
  if exists (select 1 from public.feedback) then raise exception 'member can read feedback'; end if;
end $$;
select set_config('request.jwt.claim.sub', '55555555-5555-5555-5555-555555555555', false);
do $$ begin
  if (select count(*) from public.feedback) <> 3 then raise exception 'staff cannot read feedback'; end if;
  if (select count(*) from public.feedback_inbox('new')) <> 3 then raise exception 'feedback inbox wrong'; end if;
end $$;
select set_config('request.jwt.claim.sub', '11111111-1111-1111-1111-111111111111', false);
do $$ begin
  begin
    perform public.feedback_inbox('all');
    raise exception 'member opened the feedback inbox';
  exception when insufficient_privilege then null; end;
end $$;
reset role;

-- Push drafts and sent pushes (Staff tools → Send a push): staff only
set role authenticated;
select set_config('request.jwt.claim.sub', '55555555-5555-5555-5555-555555555555', false);
insert into public.staff_pushes (title, body) values ('Puzzles for Christmas', 'Check out our cityscape puzzles');
do $$ begin
  if (select count(*) from public.staff_pushes) <> 1 then raise exception 'staff cannot read push drafts'; end if;
  update public.staff_pushes set status = 'sent', sent_count = 12, sent_at = now();
  if (select status from public.staff_pushes limit 1) <> 'sent' then raise exception 'staff cannot mark a push sent'; end if;
end $$;
select set_config('request.jwt.claim.sub', '11111111-1111-1111-1111-111111111111', false);
do $$ begin
  if exists (select 1 from public.staff_pushes) then raise exception 'member read staff pushes'; end if;
  begin
    insert into public.staff_pushes (title, body) values ('Hi', 'From a member');
    raise exception 'member saved a push draft';
  exception when insufficient_privilege then null; end;
end $$;
reset role;
set role anon;
do $$ begin
  begin
    if exists (select 1 from public.staff_pushes) then raise exception 'anon read staff pushes'; end if;
  exception when insufficient_privilege then null; end;
end $$;
reset role;

-- Feedback replies: staff answer members in the app (they get a push); members read only their own
delete from net.requests;
set role authenticated;
select set_config('request.jwt.claim.sub', '11111111-1111-1111-1111-111111111111', false);
do $$ declare mine uuid := (select id from public.my_feedback() limit 1); begin
  if mine is null or (select message from public.my_feedback() limit 1) <> 'Map is blank' then raise exception 'member cannot see own feedback'; end if;
  begin
    insert into public.feedback_replies (feedback_id, body) values (mine, 'Replying to myself');
    raise exception 'member wrote a staff reply';
  exception when insufficient_privilege then null; end;
end $$;
select set_config('request.jwt.claim.sub', '55555555-5555-5555-5555-555555555555', false);
insert into public.feedback_replies (feedback_id, body)
  select id, 'Thanks Ana! Fixed in today''s update.' from public.feedback where message = 'Map is blank';
do $$ begin
  begin
    insert into public.feedback_replies (feedback_id, body)
      select id, 'Hello guest' from public.feedback where message = 'Add a live music tab please';
    raise exception 'replied in the app to a guest (no account to tell)';
  exception when insufficient_privilege then null; end;
  begin
    insert into public.feedback_replies (feedback_id, body, author_id)
      select id, 'Signed as Ana', '11111111-1111-1111-1111-111111111111' from public.feedback where message = 'Map is blank';
    raise exception 'staff reply signed as someone else';
  exception when insufficient_privilege then null; end;
  if (select count(*) from public.feedback_replies) <> 1 then raise exception 'staff cannot read replies'; end if;
end $$;
select set_config('request.jwt.claim.sub', '11111111-1111-1111-1111-111111111111', false);
do $$ begin
  if (select jsonb_array_length(replies) from public.my_feedback() where message = 'Map is blank') <> 1
    then raise exception 'member cannot read the reply'; end if;
  if (select replies -> 0 ->> 'body' from public.my_feedback() where message = 'Map is blank') <> 'Thanks Ana! Fixed in today''s update.'
    then raise exception 'reply text wrong'; end if;
  if exists (select 1 from public.feedback_replies) then raise exception 'member read the replies table directly'; end if;
end $$;
select set_config('request.jwt.claim.sub', '22222222-2222-2222-2222-222222222222', false);
do $$ begin
  if exists (select 1 from public.my_feedback() where message = 'Map is blank') then raise exception 'saw someone else''s feedback'; end if;
end $$;
reset role;
do $$ begin
  if not exists (select 1 from public.test_sent_pushes where body ->> 'job' = 'feedback_reply'
                 and body ->> 'reply' = (select id::text from public.feedback_replies limit 1))
    then raise exception 'reply did not notify the member'; end if;
  if exists (select 1 from net.requests where body ->> 'job' = 'feedback_reply' and url not like '%/send-push')
    then raise exception 'feedback reply push not sent by send-push'; end if;
end $$;
-- Held overnight like friend pushes: posted to send-push when the queue flushes at 8am.
delete from net.requests;
insert into private.push_queue (job, payload) values ('feedback_reply', '{"reply":"r-test"}');
do $$ begin
  perform private.flush_push_queue('2026-11-10 14:05+00');
  if not exists (select 1 from net.requests where url like '%/send-push' and body ->> 'reply' = 'r-test') then raise exception 'held feedback reply not sent'; end if;
end $$;

-- Scheduled pushes: the minute job posts to send-push only when one is due; never during quiet hours
delete from net.requests;
do $$ begin
  execute (select command from cron.job where jobname = 'push-scheduled');
  if exists (select 1 from net.requests) then raise exception 'scheduled job posted with nothing due'; end if;
end $$;
insert into public.staff_pushes (title, body, status, send_at) values ('Later', 'A scheduled one', 'scheduled', '2026-11-10 17:00+00');
do $$ begin
  execute (select command from cron.job where jobname = 'push-scheduled');
  if not exists (select 1 from net.requests where url like '%/send-push' and body ->> 'scheduled' = 'true')
    then raise exception 'due scheduled push not posted'; end if;
  begin
    insert into public.staff_pushes (title, body, status, send_at) values ('Late', 'At 10pm', 'scheduled', '2026-11-11 04:00+00');
    raise exception 'scheduled a push for 10pm';
  exception when check_violation then null; end;
  begin
    insert into public.staff_pushes (title, body, status) values ('When?', 'No time', 'scheduled');
    raise exception 'scheduled a push with no time';
  exception when check_violation then null; end;
end $$;
delete from public.staff_pushes where title = 'Later';
delete from net.requests;

-- Replies to a push: only to pushes that take them, only through reply_to_push, and only staff read them
update public.staff_pushes set allow_replies = true where title = 'Puzzles for Christmas';
insert into public.staff_pushes (title, body) values ('Draft only', 'Not sent');
-- Members can't see staff_pushes, so the ids are looked up here first.
create temporary table push_ids as
  select (select id from public.staff_pushes where title = 'Puzzles for Christmas') sent_id,
         (select id from public.staff_pushes where title = 'Draft only') draft_id;
grant select on push_ids to authenticated, anon;
set role authenticated;
select set_config('request.jwt.claim.sub', '11111111-1111-1111-1111-111111111111', false);
do $$
declare s uuid := (select sent_id from push_ids); d uuid := (select draft_id from push_ids); i int;
begin
  if (select title from public.push_message(s)) <> 'Puzzles for Christmas' then raise exception 'member cannot read a sent push'; end if;
  if exists (select 1 from public.push_message(d)) then raise exception 'member read a draft push'; end if;
  perform public.reply_to_push(s, '  Yes!  ', 'ios', '1.0');
  begin
    perform public.reply_to_push(d, 'Hi', 'ios', '1.0');
    raise exception 'replied to a draft';
  exception when check_violation then null; end;
  begin
    perform public.reply_to_push(s, '   ', 'ios', '1.0');
    raise exception 'sent an empty reply';
  exception when check_violation then null; end;
  begin
    insert into public.feedback (kind, message, staff_push_id) values ('push_reply', 'Sneaky', s);
    raise exception 'member wrote a push reply directly';
  exception when insufficient_privilege then null; end;
  begin
    insert into public.feedback (kind, message, staff_push_id) values ('other', 'Sneaky', s);
    raise exception 'member linked feedback to a push directly';
  exception when insufficient_privilege then null; end;
  for i in 1..4 loop perform public.reply_to_push(s, 'More ' || i); end loop;
  begin
    perform public.reply_to_push(s, 'Sixth');
    raise exception 'more than 5 replies to one push';
  exception when check_violation then null; end;
  if not exists (select 1 from public.my_feedback() where kind = 'push_reply' and message = 'Yes!')
    then raise exception 'member cannot see their own reply'; end if;
end $$;
select set_config('request.jwt.claim.sub', '22222222-2222-2222-2222-222222222222', false);
do $$ begin
  if exists (select 1 from public.my_feedback() where kind = 'push_reply') then raise exception 'saw someone else''s push reply'; end if;
  if exists (select 1 from public.feedback) then raise exception 'member read feedback'; end if;
end $$;
select set_config('request.jwt.claim.sub', '55555555-5555-5555-5555-555555555555', false);
do $$ begin
  if (select count(*) from public.feedback where staff_push_id = (select sent_id from push_ids)) <> 5
    then raise exception 'staff cannot count push replies'; end if;
  -- A test sent to staff's own phone opens the message before it goes out for real.
  if not exists (select 1 from public.push_message((select draft_id from push_ids))) then raise exception 'staff cannot preview a draft push'; end if;
  if not exists (select 1 from public.feedback_inbox('new') where kind = 'push_reply' and screen = 'Puzzles for Christmas')
    then raise exception 'push reply not in the staff inbox'; end if;
end $$;
reset role;
set role anon;
do $$ begin
  begin
    perform public.push_message((select sent_id from push_ids));
    raise exception 'anon read a push';
  exception when insufficient_privilege then null; end;
end $$;
reset role;
delete from public.feedback where kind = 'push_reply';
delete from public.staff_pushes where title = 'Draft only';
drop table push_ids;

-- Notifications screen: members read and mark only their own; nobody writes them but the push functions
insert into public.inbox (user_id, notice, title, body) values
  ('11111111-1111-1111-1111-111111111111', 'eeeeeeee-0000-0000-0000-000000000001', 'Tuesday get together', 'See you at 7'),
  ('22222222-2222-2222-2222-222222222222', 'eeeeeeee-0000-0000-0000-000000000001', 'Tuesday get together', 'See you at 7'),
  ('11111111-1111-1111-1111-111111111111', 'eeeeeeee-0000-0000-0000-000000000002', 'Ana said yes!', 'Friends now');
set role authenticated;
select set_config('request.jwt.claim.sub', '11111111-1111-1111-1111-111111111111', false);
do $$ begin
  if (select count(*) from public.inbox) <> 2 then raise exception 'member does not see exactly their own notifications'; end if;
  perform public.mark_inbox_read('eeeeeeee-0000-0000-0000-000000000001');
  if (select count(*) from public.inbox where read_at is null) <> 1 then raise exception 'marking one send read did not work'; end if;
  begin
    insert into public.inbox (user_id, title) values ('11111111-1111-1111-1111-111111111111', 'Fake');
    raise exception 'member wrote a notification';
  exception when insufficient_privilege then null; end;
  begin
    update public.inbox set title = 'Changed';
  exception when insufficient_privilege then null; end;
  if exists (select 1 from public.inbox where title = 'Changed') then raise exception 'member edited a notification'; end if;
  perform public.mark_inbox_read();
  if exists (select 1 from public.inbox where read_at is null) then raise exception 'mark all read did not work'; end if;
end $$;
select set_config('request.jwt.claim.sub', '22222222-2222-2222-2222-222222222222', false);
do $$ begin
  if (select count(*) from public.inbox where read_at is null) <> 1 then raise exception 'someone else marked my notification read'; end if;
end $$;
reset role;
set role anon;
do $$ begin
  begin
    if exists (select 1 from public.inbox) then raise exception 'anon read notifications'; end if;
  exception when insufficient_privilege then null; end;
end $$;
reset role;
delete from public.inbox;

-- Polls: vote once (changeable while open), results only after voting, suggestions wait for staff
insert into public.polls (id, question, ends_at) values ('cccccccc-0000-0000-0000-000000000001', 'Best coffee?', now() + interval '7 days');
insert into public.polls (id, question, starts_at, ends_at) values ('cccccccc-0000-0000-0000-000000000002', 'Best tacos?', now() - interval '9 days', now() - interval '2 days');
insert into public.poll_options (id, poll_id, label) values
  ('dddddddd-0000-0000-0000-000000000001', 'cccccccc-0000-0000-0000-000000000001', 'Reverie'),
  ('dddddddd-0000-0000-0000-000000000002', 'cccccccc-0000-0000-0000-000000000001', 'Espresso to Go Go'),
  ('dddddddd-0000-0000-0000-000000000003', 'cccccccc-0000-0000-0000-000000000002', 'Molino''s');
set role authenticated;
select set_config('request.jwt.claim.sub', '22222222-2222-2222-2222-222222222222', false);
do $$ begin
  begin
    perform public.poll_results('cccccccc-0000-0000-0000-000000000001');
    raise exception 'saw results before voting';
  exception when insufficient_privilege then null; end;
  if (select count(*) from public.poll_results('cccccccc-0000-0000-0000-000000000002')) <> 1 then raise exception 'closed poll results hidden'; end if;
  begin
    insert into public.poll_votes (poll_id, user_id, option_id) values ('cccccccc-0000-0000-0000-000000000002', '22222222-2222-2222-2222-222222222222', 'dddddddd-0000-0000-0000-000000000003');
    raise exception 'voted on a closed poll';
  exception when insufficient_privilege then null; end;
  begin
    insert into public.poll_votes (poll_id, user_id, option_id) values ('cccccccc-0000-0000-0000-000000000001', '11111111-1111-1111-1111-111111111111', 'dddddddd-0000-0000-0000-000000000001');
    raise exception 'voted as someone else';
  exception when insufficient_privilege then null; end;
  begin
    insert into public.poll_votes (poll_id, user_id, option_id) values ('cccccccc-0000-0000-0000-000000000001', '22222222-2222-2222-2222-222222222222', 'dddddddd-0000-0000-0000-000000000003');
    raise exception 'voted with another poll''s option';
  exception when insufficient_privilege then null; end;
end $$;
insert into public.poll_votes (poll_id, user_id, option_id) values ('cccccccc-0000-0000-0000-000000000001', '22222222-2222-2222-2222-222222222222', 'dddddddd-0000-0000-0000-000000000001');
do $$ begin
  begin
    insert into public.poll_votes (poll_id, user_id, option_id) values ('cccccccc-0000-0000-0000-000000000001', '22222222-2222-2222-2222-222222222222', 'dddddddd-0000-0000-0000-000000000002');
    raise exception 'voted twice';
  exception when unique_violation then null; end;
end $$;
update public.poll_votes set option_id = 'dddddddd-0000-0000-0000-000000000002' where poll_id = 'cccccccc-0000-0000-0000-000000000001';
do $$ begin
  if (select votes from public.poll_results('cccccccc-0000-0000-0000-000000000001') where label = 'Espresso to Go Go') <> 1 then raise exception 'changed vote not counted'; end if;
  begin
    insert into public.poll_options (poll_id, label, suggested_by) values ('cccccccc-0000-0000-0000-000000000001', 'Sneaky', '22222222-2222-2222-2222-222222222222');
    raise exception 'suggestion skipped review';
  exception when insufficient_privilege then null; end;
end $$;
insert into public.poll_options (poll_id, label, suggested_by, status) values ('cccccccc-0000-0000-0000-000000000001', 'Little Jerry''s', '22222222-2222-2222-2222-222222222222', 'pending');
select set_config('request.jwt.claim.sub', '11111111-1111-1111-1111-111111111111', false);
do $$ begin
  if exists (select 1 from public.poll_options where status = 'pending') then raise exception 'pending suggestion visible to others'; end if;
  if exists (select 1 from public.poll_votes) then raise exception 'saw someone else''s vote'; end if;
  if (select vote_count from public.polls where id = 'cccccccc-0000-0000-0000-000000000001') <> 1 then raise exception 'vote total wrong'; end if;
end $$;
reset role;

-- Weekly specials: everyone sees active ones, only staff add or change them
insert into public.weekly_specials (kind, title, venue, days, starts, ends) values
  ('happy_hour', 'Half-price apps', 'Test Bar', '{1,2,3,4,5}', '16:00', '18:00'),
  ('trivia', 'Old trivia night', 'Gone Pub', '{2}', '19:00', null);
update public.weekly_specials set active = false where venue = 'Gone Pub';
set role anon;
select set_config('request.jwt.claim.sub', '', false);
do $$ begin
  if (select count(*) from public.weekly_specials) <> 1 then raise exception 'inactive special visible'; end if;
end $$;
reset role;
set role authenticated;
select set_config('request.jwt.claim.sub', '11111111-1111-1111-1111-111111111111', false);
do $$ begin
  begin
    insert into public.weekly_specials (kind, title, venue, days) values ('trivia', 'Fake', 'Nowhere', '{1}');
    raise exception 'member added a weekly special';
  exception when insufficient_privilege then null; end;
end $$;
reset role;

-- Hidden newsletter posts aren't public
insert into public.posts (id, title, slug, url, kind, published_at, hidden) values
  ('post_hidden_test', 'Two quick things...', 'two-quick-things', 'https://example.com/p', 'daily', now(), true);
set role anon;
do $$ begin
  if exists (select 1 from public.posts where id = 'post_hidden_test') then raise exception 'hidden post is public'; end if;
end $$;
reset role;

-- Places: hidden, closed and (by default) chains never get picked; members can't edit
-- (starting from just these three; migrations add real restaurants)
delete from public.places;
insert into public.places (name, kind, categories, chain, status) values
  ('Local Taco', 'restaurant', '{mexican}', false, 'active'),
  ('Big Chain Burger', 'fast_food', '{burgers}', true, 'active'),
  ('Gone Diner', 'restaurant', '{breakfast}', false, 'closed');
set role anon;
do $$ declare i int; n text; begin
  for i in 1..20 loop
    select name into n from public.random_place(null, true, '{}');
    if n <> 'Local Taco' then raise exception 'picked % with local only', n; end if;
  end loop;
  if exists (select 1 from public.random_place('breakfast', false, '{}')) then raise exception 'closed place picked'; end if;
  if (select count(*) from public.places) <> 2 then raise exception 'closed place visible'; end if;
  if exists (select 1 from public.random_place(null, true, (select array_agg(id) from public.places where name = 'Local Taco'))) then
    raise exception 'skip list ignored';
  end if;
end $$;
reset role;
set role authenticated;
select set_config('request.jwt.claim.sub', '11111111-1111-1111-1111-111111111111', false);
do $$ begin
  update public.places set note = 'hacked' where name = 'Local Taco';
  if exists (select 1 from public.places where note = 'hacked') then raise exception 'member edited a place'; end if;
end $$;
reset role;

-- Food types set by hand survive the monthly OpenStreetMap sync (which sets a new synced_at); ones
-- nobody touched still follow the map
update public.places set categories = '{mexican,breakfast}' where name = 'Local Taco';
update public.places set categories = '{american}', name = 'Local Taco!', synced_at = now() where name = 'Local Taco';
update public.places set categories = '{burgers,dessert}', synced_at = now() where name = 'Big Chain Burger';
do $$ begin
  if (select categories from public.places where name = 'Local Taco!') <> '{mexican,breakfast}' then
    raise exception 'sync overwrote hand-set food types'; end if;
  if not (select categories_fixed from public.places where name = 'Local Taco!') then raise exception 'hand-set food types not marked'; end if;
  if (select categories from public.places where name = 'Big Chain Burger') <> '{burgers,dessert}' then
    raise exception 'sync skipped untouched food types'; end if;
  if (select categories_fixed from public.places where name = 'Big Chain Burger') then raise exception 'sync marked food types as hand-set'; end if;
end $$;
update public.places set name = 'Local Taco', categories = '{mexican}' where name = 'Local Taco!';

-- Search finds visible things only, with every word required
set role anon;
do $$ begin
  if not exists (select 1 from public.search_all('local taco') where kind = 'place') then raise exception 'search missed a place'; end if;
  if exists (select 1 from public.search_all('gone diner')) then raise exception 'search found a closed place'; end if;
  if exists (select 1 from public.search_all('two quick')) then raise exception 'search found a hidden post'; end if;
  if exists (select 1 from public.search_all('t')) then raise exception 'one-letter search returned results'; end if;
  if exists (select 1 from public.search_all('local taco zzzz')) then raise exception 'search ignored a word'; end if;
  if not exists (select 1 from public.search_all('half-price mon') where kind = 'weekly') then raise exception 'search missed a weekly special by day'; end if;
  if not exists (select 1 from public.search_all('local tacos') where kind = 'place') then raise exception 'search missed a place by its plural'; end if;
  if not exists (select 1 from public.search_all('local tacoo') where kind = 'place') then raise exception 'search missed a place with a typo'; end if;
end $$;
reset role;

-- Dismissed events are private; push audience counts are staff-only
insert into public.push_tokens (user_id, token, platform) values ('11111111-1111-1111-1111-111111111111', 'ExponentPushToken[test]', 'ios');
update public.profiles set interests = '{music}' where id = '11111111-1111-1111-1111-111111111111';
set role authenticated;
select set_config('request.jwt.claim.sub', '11111111-1111-1111-1111-111111111111', false);
insert into public.dismissed_events (user_id, event_id) select '11111111-1111-1111-1111-111111111111', id from public.events limit 1;
do $$ begin
  begin
    insert into public.dismissed_events (user_id, event_id) select '22222222-2222-2222-2222-222222222222', id from public.events limit 1;
    raise exception 'dismissed an event for someone else';
  exception when insufficient_privilege then null; end;
  begin
    perform public.push_audience('weekend', '{}');
    raise exception 'member counted a push audience';
  exception when insufficient_privilege then null; end;
end $$;
select set_config('request.jwt.claim.sub', '22222222-2222-2222-2222-222222222222', false);
do $$ begin
  if exists (select 1 from public.dismissed_events) then raise exception 'saw someone else''s dismissed events'; end if;
end $$;
select set_config('request.jwt.claim.sub', '55555555-5555-5555-5555-555555555555', false);
do $$ begin
  if public.push_audience('weekend', '{music}') <> 1 then raise exception 'interest audience wrong'; end if;
  if public.push_audience('weekend', '{food}') <> 0 then raise exception 'interest audience not filtered'; end if;
  if public.push_audience('breaking', '{}') <> 0 then raise exception 'topic audience not filtered'; end if;
  if public.push_audience('all', '{music}') <> 1 then raise exception 'everyone audience ignored interests'; end if;
  if public.push_audience('all', '{}') < public.push_audience('weekend', '{}') then raise exception 'everyone audience smaller than a topic'; end if;
end $$;
reset role;
-- "Everyone with the app" never reaches a member who turned every topic off (rolled back after).
do $$ declare everyone int; who uuid; begin
  everyone := public.push_audience('all', '{}');
  select t.user_id into who from public.push_tokens t join public.notification_prefs n using (user_id) limit 1;
  if who is null then raise exception 'test needs a member with a phone'; end if;
  begin
    update public.notification_prefs set daily = false, weekend = false, giveaways = false, breaking = false where user_id = who;
    if public.push_audience('all', '{}') <> everyone - (select count(*) from public.push_tokens where user_id = who) then
      raise exception 'everyone audience reached someone with every topic off';
    end if;
    raise exception 'undo';
  exception when others then if sqlerrm <> 'undo' then raise; end if;
  end;
end $$;

-- Voting during a giveaway earns +1 entry once, but members can't add it themselves
set role authenticated;
select set_config('request.jwt.claim.sub', '11111111-1111-1111-1111-111111111111', false);
insert into public.poll_votes (poll_id, user_id, option_id) values ('cccccccc-0000-0000-0000-000000000001', '11111111-1111-1111-1111-111111111111', 'dddddddd-0000-0000-0000-000000000001');
do $$ begin
  if (select entries from public.giveaway_entries where user_id = '11111111-1111-1111-1111-111111111111' and kind = 'poll_vote') <> 1 then
    raise exception 'no bonus entry for voting';
  end if;
  begin
    insert into public.giveaway_entries (giveaway_id, user_id, kind) values ('aaaaaaaa-0000-0000-0000-000000000001', '11111111-1111-1111-1111-111111111111', 'poll_vote');
    raise exception 'member added a vote bonus themselves';
  exception when insufficient_privilege or unique_violation then null; end;
end $$;
reset role;

-- Members can suggest weekly specials, which stay hidden until staff approve
set role authenticated;
select set_config('request.jwt.claim.sub', '22222222-2222-2222-2222-222222222222', false);
insert into public.weekly_specials (kind, title, venue, days, pending, active, suggested_by)
  values ('trivia', 'Suggested trivia', 'Some Pub', '{3}', true, false, '22222222-2222-2222-2222-222222222222');
do $$ begin
  if exists (select 1 from public.weekly_specials where title = 'Suggested trivia') then raise exception 'pending suggestion is visible'; end if;
  begin
    insert into public.weekly_specials (kind, title, venue, days, pending, active, suggested_by)
      values ('trivia', 'Sneaky live special', 'Some Pub', '{3}', true, true, '22222222-2222-2222-2222-222222222222');
    raise exception 'suggestion went live without review';
  exception when insufficient_privilege then null; end;
  begin
    insert into public.weekly_specials (kind, title, venue, days, pending, active, suggested_by)
      values ('trivia', 'As someone else', 'Some Pub', '{3}', true, false, '11111111-1111-1111-1111-111111111111');
    raise exception 'suggested as someone else';
  exception when insufficient_privilege then null; end;
end $$;
insert into public.weekly_specials (kind, title, venue, days, pending, active, suggested_by) values
  ('trivia', 's2 night', 'Pub', '{1}', true, false, '22222222-2222-2222-2222-222222222222'),
  ('trivia', 's3 night', 'Pub', '{1}', true, false, '22222222-2222-2222-2222-222222222222'),
  ('trivia', 's4 night', 'Pub', '{1}', true, false, '22222222-2222-2222-2222-222222222222'),
  ('trivia', 's5 night', 'Pub', '{1}', true, false, '22222222-2222-2222-2222-222222222222');
do $$ begin
  begin
    insert into public.weekly_specials (kind, title, venue, days, pending, active, suggested_by)
      values ('trivia', 's6 night', 'Pub', '{1}', true, false, '22222222-2222-2222-2222-222222222222');
    raise exception 'more than 5 suggestions a day';
  exception when insufficient_privilege then null; end;
end $$;
reset role;

-- Clubs and groups: members can suggest them; suggestions stay hidden until staff approve
set role authenticated;
select set_config('request.jwt.claim.sub', '22222222-2222-2222-2222-222222222222', false);
do $$ begin
  if not exists (select 1 from public.clubs where name = 'Run 316') then raise exception 'seeded club not visible'; end if;
  begin
    insert into public.clubs (name, category, url) values ('Live club', 'run', 'https://example.com');
    raise exception 'member added a live club';
  exception when insufficient_privilege then null; end;
  begin
    update public.meetups set signup_url = 'https://evil.example' where true;
    if exists (select 1 from public.meetups where signup_url = 'https://evil.example') then raise exception 'member edited a meetup link'; end if;
  exception when insufficient_privilege then null; end;
end $$;
insert into public.clubs (name, category, url, pending, active, suggested_by)
  values ('Suggested club', 'games', 'https://example.com', true, false, '22222222-2222-2222-2222-222222222222');
insert into public.groups (slug, name, description, pending, suggested_by)
  values ('suggested-group-x1', 'Suggested group', 'People who like things', true, '22222222-2222-2222-2222-222222222222');
do $$ begin
  if exists (select 1 from public.clubs where name = 'Suggested club') then raise exception 'pending club is visible'; end if;
  if exists (select 1 from public.groups where name = 'Suggested group') then raise exception 'pending group is visible'; end if;
  begin
    insert into public.groups (slug, name, pending, suggested_by) values ('live-group-x1', 'Live group', false, '22222222-2222-2222-2222-222222222222');
    raise exception 'member added a live group';
  exception when insufficient_privilege then null; end;
end $$;
insert into public.clubs (name, category, url, pending, active, suggested_by) values
  ('c3', 'other', 'https://example.com', true, false, '22222222-2222-2222-2222-222222222222'),
  ('c4', 'other', 'https://example.com', true, false, '22222222-2222-2222-2222-222222222222'),
  ('c5', 'other', 'https://example.com', true, false, '22222222-2222-2222-2222-222222222222');
do $$ begin
  begin
    insert into public.clubs (name, category, url, pending, active, suggested_by)
      values ('c6', 'other', 'https://example.com', true, false, '22222222-2222-2222-2222-222222222222');
    raise exception 'more than 5 club suggestions';
  exception when insufficient_privilege then null; end;
end $$;
reset role;

-- Group boards: members post in their group; trusted posters skip review; two reports hide a post
insert into public.groups (id, slug, name) values ('cccccccc-0000-0000-0000-000000000001', 'test-group', 'Test group');
insert into public.group_members (group_id, user_id) values ('cccccccc-0000-0000-0000-000000000001', '22222222-2222-2222-2222-222222222222');
set role authenticated;
select set_config('request.jwt.claim.sub', '33333333-3333-3333-3333-333333333333', false);
do $$ begin
  begin
    insert into public.threads (author_id, category, title, group_id)
      values ('33333333-3333-3333-3333-333333333333', 'group', 'Not a member', 'cccccccc-0000-0000-0000-000000000001');
    raise exception 'non-member posted in a group';
  exception when insufficient_privilege then null; end;
end $$;
select set_config('request.jwt.claim.sub', '22222222-2222-2222-2222-222222222222', false);
insert into public.threads (id, author_id, category, title, group_id)
  values ('dddddddd-0000-0000-0000-000000000001', '22222222-2222-2222-2222-222222222222', 'group', 'First group post', 'cccccccc-0000-0000-0000-000000000001');
reset role;
do $$ begin
  if (select status from public.threads where id = 'dddddddd-0000-0000-0000-000000000001') <> 'pending' then raise exception 'first post skipped review'; end if;
end $$;
update public.threads set status = 'approved' where id = 'dddddddd-0000-0000-0000-000000000001';
-- only accounts at least a week old count toward hiding a post
update public.profiles set created_at = now() - interval '30 days' where id in ('22222222-2222-2222-2222-222222222222', '33333333-3333-3333-3333-333333333333');
set role authenticated;
select set_config('request.jwt.claim.sub', '22222222-2222-2222-2222-222222222222', false);
insert into public.threads (id, author_id, category, title, group_id)
  values ('dddddddd-0000-0000-0000-000000000002', '22222222-2222-2222-2222-222222222222', 'group', 'Second group post', 'cccccccc-0000-0000-0000-000000000001');
insert into public.reports (reporter_id, thread_id, reason) values ('22222222-2222-2222-2222-222222222222', 'dddddddd-0000-0000-0000-000000000002', 'test');
select set_config('request.jwt.claim.sub', '33333333-3333-3333-3333-333333333333', false);
do $$ begin
  if not exists (select 1 from public.threads where id = 'dddddddd-0000-0000-0000-000000000002') then raise exception 'trusted post not live'; end if;
end $$;
insert into public.reports (reporter_id, thread_id, reason) values ('33333333-3333-3333-3333-333333333333', 'dddddddd-0000-0000-0000-000000000002', 'test');
do $$ begin
  if exists (select 1 from public.threads where id = 'dddddddd-0000-0000-0000-000000000002') then raise exception 'twice-reported post still visible'; end if;
end $$;
reset role;

-- Likes: anyone signed in can like a live post once and take it back; the post counts them; who liked
-- what stays private; posts in review can't be liked; a new post starts at zero
set role authenticated;
select set_config('request.jwt.claim.sub', '33333333-3333-3333-3333-333333333333', false);
insert into public.thread_likes (thread_id) values ('dddddddd-0000-0000-0000-000000000001');
do $$ begin
  begin
    insert into public.thread_likes (thread_id) values ('dddddddd-0000-0000-0000-000000000001');
    raise exception 'liked a post twice';
  exception when unique_violation then null; end;
  begin
    insert into public.thread_likes (thread_id, user_id)
      values ('dddddddd-0000-0000-0000-000000000001', '22222222-2222-2222-2222-222222222222');
    raise exception 'liked for someone else';
  exception when insufficient_privilege then null; end;
  begin
    insert into public.thread_likes (thread_id) values ('dddddddd-0000-0000-0000-000000000002');
    raise exception 'liked a post in review';
  exception when insufficient_privilege then null; end;
end $$;
select set_config('request.jwt.claim.sub', '22222222-2222-2222-2222-222222222222', false);
insert into public.thread_likes (thread_id) values ('dddddddd-0000-0000-0000-000000000001');
do $$ begin
  if (select like_count from public.threads where id = 'dddddddd-0000-0000-0000-000000000001') <> 2 then raise exception 'likes not counted'; end if;
  if (select count(*) from public.thread_likes) <> 1 then raise exception 'saw someone else''s like'; end if;
end $$;
delete from public.thread_likes where thread_id = 'dddddddd-0000-0000-0000-000000000001';
do $$ begin
  if (select like_count from public.threads where id = 'dddddddd-0000-0000-0000-000000000001') <> 1 then raise exception 'unlike not counted'; end if;
end $$;
insert into public.threads (id, author_id, category, title, group_id, like_count)
  values ('dddddddd-0000-0000-0000-000000000003', '22222222-2222-2222-2222-222222222222', 'group', 'Fake likes', 'cccccccc-0000-0000-0000-000000000001', 99);
do $$ begin
  if (select like_count from public.threads where id = 'dddddddd-0000-0000-0000-000000000003') <> 0 then raise exception 'post started with likes'; end if;
end $$;
delete from public.threads where id = 'dddddddd-0000-0000-0000-000000000003';
reset role;
set role anon;
do $$ begin
  if exists (select 1 from public.thread_likes) then raise exception 'signed-out visitor saw likes'; end if;
end $$;
reset role;

-- Members can't list a group's members or size up a group push
set role authenticated;
select set_config('request.jwt.claim.sub', '22222222-2222-2222-2222-222222222222', false);
do $$ begin
  begin
    perform * from public.group_member_list((select id from public.groups limit 1));
    raise exception 'member listed a group''s members';
  exception when insufficient_privilege then null; end;
  begin
    perform public.group_push_audience((select id from public.groups limit 1));
    raise exception 'member counted a group push';
  exception when insufficient_privilege then null; end;
end $$;
reset role;

-- Members can't see the club bot's link or its updates
set role authenticated;
select set_config('request.jwt.claim.sub', '22222222-2222-2222-2222-222222222222', false);
do $$ begin
  begin
    perform public.club_updates_link();
    raise exception 'member read the club bot link';
  exception when insufficient_privilege then null; end;
  if exists (select 1 from public.club_updates) then raise exception 'member sees club updates'; end if;
end $$;
reset role;

-- Question of the day: answering enters you in the running giveaway (+1 a day) and doesn't count as a Wichita vote
insert into public.polls (id, question, starts_at, ends_at, daily, allow_suggestions)
  values ('cccccccc-0000-0000-0000-0000000000d1', 'Best patio?', now() - interval '1 hour', now() + interval '1 hour', true, false);
insert into public.poll_options (id, poll_id, label) values
  ('dddddddd-0000-0000-0000-0000000000d1', 'cccccccc-0000-0000-0000-0000000000d1', 'Nortons');
set role authenticated;
select set_config('request.jwt.claim.sub', '33333333-3333-3333-3333-333333333333', false);
insert into public.poll_votes (poll_id, user_id, option_id)
  values ('cccccccc-0000-0000-0000-0000000000d1', '33333333-3333-3333-3333-333333333333', 'dddddddd-0000-0000-0000-0000000000d1');
reset role;
do $$ begin
  if not exists (select 1 from public.giveaway_entries where user_id = '33333333-3333-3333-3333-333333333333' and kind = 'enter')
    then raise exception 'daily answer did not enter the giveaway'; end if;
  if (select entries from public.giveaway_entries where user_id = '33333333-3333-3333-3333-333333333333' and kind = 'daily_question') <> 1
    then raise exception 'daily answer not counted once'; end if;
  if exists (select 1 from public.giveaway_entries where user_id = '33333333-3333-3333-3333-333333333333' and kind = 'poll_vote')
    then raise exception 'daily answer counted as a Wichita vote'; end if;
end $$;

-- Hand-corrected event fields survive a calendar sync
insert into public.events (id, source, source_id, title, starts_at, all_day, url, synced_at)
  values ('eeeeeeee-0000-0000-0000-0000000000f1', 'wichitalife_events', 'lock-test', 'Tosca', '2026-10-30 05:00+00', true, 'https://x', now() - interval '1 hour');
update public.events set starts_at = '2026-10-31 00:00+00', all_day = false, time_tbd = false,
    url = 'https://venue.example/tosca', locked_fields = '{starts_at,all_day,time_tbd,url}'
  where id = 'eeeeeeee-0000-0000-0000-0000000000f1';
update public.events set starts_at = '2026-10-30 05:00+00', all_day = true, time_tbd = true, url = 'https://x',
    title = 'Tosca!', synced_at = now()
  where id = 'eeeeeeee-0000-0000-0000-0000000000f1';
do $$ begin
  if (select starts_at from public.events where id = 'eeeeeeee-0000-0000-0000-0000000000f1') <> '2026-10-31 00:00+00'
    then raise exception 'sync overwrote a locked start time'; end if;
  if (select all_day from public.events where id = 'eeeeeeee-0000-0000-0000-0000000000f1') then raise exception 'sync overwrote locked all_day'; end if;
  if (select time_tbd from public.events where id = 'eeeeeeee-0000-0000-0000-0000000000f1') then raise exception 'sync overwrote locked time_tbd'; end if;
  if (select url from public.events where id = 'eeeeeeee-0000-0000-0000-0000000000f1') <> 'https://venue.example/tosca'
    then raise exception 'sync overwrote a locked link'; end if;
  if (select title from public.events where id = 'eeeeeeee-0000-0000-0000-0000000000f1') <> 'Tosca!' then raise exception 'unlocked field not synced'; end if;
end $$;
delete from public.events where id = 'eeeeeeee-0000-0000-0000-0000000000f1';

-- Plans are private; a shared plan is readable by its link only, and only the owner can share
set role authenticated;
select set_config('request.jwt.claim.sub', '11111111-1111-1111-1111-111111111111', false);
insert into public.plans (id, title) values ('bbbbbbbb-0000-0000-0000-0000000000a1', 'This weekend');
insert into public.plan_items (plan_id, kind, note) values ('bbbbbbbb-0000-0000-0000-0000000000a1', 'note', 'Pick up Sam at 6');
do $$ begin
  begin
    update public.plans set share_code = 'guessable' where id = 'bbbbbbbb-0000-0000-0000-0000000000a1';
    raise exception 'member set their own share code';
  exception when insufficient_privilege then null; end;
end $$;
select set_config('request.jwt.claim.sub', '22222222-2222-2222-2222-222222222222', false);
do $$ begin
  if exists (select 1 from public.plans where id = 'bbbbbbbb-0000-0000-0000-0000000000a1') then raise exception 'saw someone else''s plan'; end if;
  if public.get_plan('bbbbbbbb-0000-0000-0000-0000000000a1') is not null then raise exception 'get_plan leaked by id'; end if;
  begin
    perform public.set_plan_sharing('bbbbbbbb-0000-0000-0000-0000000000a1', true);
    raise exception 'shared someone else''s plan';
  exception when insufficient_privilege then null; end;
  begin
    insert into public.plan_items (plan_id, kind, note) values ('bbbbbbbb-0000-0000-0000-0000000000a1', 'note', 'sneaky');
    raise exception 'added to someone else''s plan';
  exception when insufficient_privilege then null; end;
end $$;
select set_config('request.jwt.claim.sub', '11111111-1111-1111-1111-111111111111', false);
do $$ declare code text; begin
  code := public.set_plan_sharing('bbbbbbbb-0000-0000-0000-0000000000a1', true);
  if code is null or length(code) < 10 then raise exception 'no share code'; end if;
  if public.set_plan_sharing('bbbbbbbb-0000-0000-0000-0000000000a1', true) <> code then raise exception 'share code changed'; end if;
  perform set_config('request.jwt.claim.sub', '22222222-2222-2222-2222-222222222222', false);
  if (public.get_plan(code => code) ->> 'title') <> 'This weekend' then raise exception 'shared plan not readable'; end if;
  if (public.get_plan(code => code) ->> 'mine')::boolean then raise exception 'shared plan marked mine'; end if;
  if jsonb_array_length(public.get_plan(code => code) -> 'items') <> 1 then raise exception 'shared plan items missing'; end if;
  perform set_config('request.jwt.claim.sub', '11111111-1111-1111-1111-111111111111', false);
  perform public.set_plan_sharing('bbbbbbbb-0000-0000-0000-0000000000a1', false);
  if public.get_plan(code => code) is not null then raise exception 'unshared plan still readable'; end if;
end $$;
reset role;

-- Public plans: members can post but not approve; approved plans show in the feed and can be
-- copied; a new note sends an approved plan back for review
set role authenticated;
select set_config('request.jwt.claim.sub', '11111111-1111-1111-1111-111111111111', false);
insert into public.plans (id, title) values ('bbbbbbbb-0000-0000-0000-0000000000b1', 'Date night in Delano');
insert into public.plan_items (plan_id, kind, note) values ('bbbbbbbb-0000-0000-0000-0000000000b1', 'note', 'Dinner first');
update public.plans set public_status = 'pending' where id = 'bbbbbbbb-0000-0000-0000-0000000000b1';
do $$ begin
  begin
    update public.plans set public_status = 'approved' where id = 'bbbbbbbb-0000-0000-0000-0000000000b1';
    raise exception 'member approved their own plan';
  exception when insufficient_privilege then null; end;
  if jsonb_array_length(public.get_public_plans()) <> 0 then raise exception 'pending plan in the feed'; end if;
end $$;
reset role;
update public.plans set public_status = 'approved' where id = 'bbbbbbbb-0000-0000-0000-0000000000b1';
set role authenticated;
select set_config('request.jwt.claim.sub', '22222222-2222-2222-2222-222222222222', false);
do $$ declare copied uuid; begin
  if jsonb_array_length(public.get_public_plans()) <> 1 then raise exception 'approved plan not in the feed'; end if;
  if (public.get_plan('bbbbbbbb-0000-0000-0000-0000000000b1') ->> 'title') <> 'Date night in Delano' then raise exception 'public plan not readable'; end if;
  copied := public.copy_plan('bbbbbbbb-0000-0000-0000-0000000000b1');
  if (select count(*) from public.plan_items where plan_id = copied) <> 1 then raise exception 'copy missing items'; end if;
  if (select public_status from public.plans where id = copied) <> 'private' then raise exception 'copy not private'; end if;
  begin
    perform public.copy_plan('bbbbbbbb-0000-0000-0000-0000000000a1');
    raise exception 'copied a private plan';
  exception when no_data_found then null; end;
  insert into public.reports (reporter_id, plan_id, reason) values ('22222222-2222-2222-2222-222222222222', 'bbbbbbbb-0000-0000-0000-0000000000b1', 'spam');
end $$;
select set_config('request.jwt.claim.sub', '11111111-1111-1111-1111-111111111111', false);
insert into public.plan_items (plan_id, kind, note) values ('bbbbbbbb-0000-0000-0000-0000000000b1', 'note', 'Then karaoke');
do $$ begin
  if (select public_status from public.plans where id = 'bbbbbbbb-0000-0000-0000-0000000000b1') <> 'pending'
    then raise exception 'new note did not send the plan back for review'; end if;
end $$;
reset role;

-- Streaks: answering on consecutive days counts up; every 7th day in a row adds a bonus entry
do $$ declare q uuid; d int; begin
  for d in 0..6 loop
    insert into public.polls (id, question, starts_at, ends_at, published, daily)
      values (gen_random_uuid(), 'Streak question number ' || d || '?', now() - interval '1 hour' - (d || ' days')::interval, now() + interval '1 day', true, true)
      returning id into q;
    insert into public.poll_options (poll_id, label, status) values (q, 'Yes', 'approved');
    insert into public.poll_votes (poll_id, user_id, option_id, created_at)
      select q, '55555555-5555-5555-5555-555555555555', o.id, now() - (d || ' days')::interval
      from public.poll_options o where o.poll_id = q;
  end loop;
end $$;
set role authenticated;
select set_config('request.jwt.claim.sub', '55555555-5555-5555-5555-555555555555', false);
do $$ begin
  if public.my_streak() <> 7 then raise exception 'streak is %, expected 7', public.my_streak(); end if;
end $$;
reset role;

-- I'm in: friends with the link can join; the owner is told; strangers without it can't
set role authenticated;
select set_config('request.jwt.claim.sub', '11111111-1111-1111-1111-111111111111', false);
do $$ declare code text; begin
  code := public.set_plan_sharing('bbbbbbbb-0000-0000-0000-0000000000a1', true);
  perform set_config('test.code', code, false);
end $$;
select set_config('request.jwt.claim.sub', '22222222-2222-2222-2222-222222222222', false);
do $$ begin
  if not public.set_plan_join(true, code => current_setting('test.code')) then raise exception 'could not join'; end if;
  if not (public.get_plan(code => current_setting('test.code')) ->> 'im_in')::boolean then raise exception 'im_in not set'; end if;
  -- Once you're in, you can open it by id too (it's under "Plans you're in").
  if public.get_plan('bbbbbbbb-0000-0000-0000-0000000000a1') is null then raise exception 'joiner cannot open the plan by id'; end if;
end $$;
-- Someone without the link can't join a private plan by its id
select set_config('request.jwt.claim.sub', '44444444-4444-4444-4444-444444444444', false);
do $$ begin
  begin
    perform public.set_plan_join(true, 'bbbbbbbb-0000-0000-0000-0000000000a1');
    raise exception 'joined a private plan by id';
  exception when no_data_found then null; end;
end $$;
reset role;
do $$ begin
  if (select count(*) from public.test_sent_pushes where body ->> 'job' = 'plan_join') <> 1 then raise exception 'owner not notified'; end if;
end $$;

-- Friends: a friend link makes you friends; a request waits for an answer; friends see plans
-- shown to friends; plans sent to a friend show for them; blocking unfriends
select set_config('test.friend_code', (select friend_code from public.profiles where id = '11111111-1111-1111-1111-111111111111'), false);
select set_config('test.referral_code', (select referral_code from public.profiles where id = '11111111-1111-1111-1111-111111111111'), false);
set role authenticated;
select set_config('request.jwt.claim.sub', '33333333-3333-3333-3333-333333333333', false);
do $$ begin
  -- the public invite code isn't a friend link (column grants hide both codes; this test
  -- database doesn't enforce grants, so that part is checked on the live project)
  begin
    perform public.add_friend_by_code(current_setting('test.referral_code'));
    raise exception 'invite code worked as a friend link';
  exception when no_data_found then null; end;
  if (select friend_code from public.my_codes()) is null then raise exception 'my_codes empty'; end if;
  perform public.add_friend_by_code(lower(current_setting('test.friend_code')));
  -- tapping the link again doesn't push again
  perform public.add_friend_by_code(current_setting('test.friend_code'));
  if not private.are_friends('11111111-1111-1111-1111-111111111111', '33333333-3333-3333-3333-333333333333')
    then raise exception 'friend link did not make friends'; end if;
  if public.request_friend('22222222-2222-2222-2222-222222222222') <> 'pending' then raise exception 'request not pending'; end if;
  if private.are_friends('22222222-2222-2222-2222-222222222222', '33333333-3333-3333-3333-333333333333')
    then raise exception 'request made friends without accepting'; end if;
  -- Ana's private plan isn't visible to a friend until she shows it to friends
  if public.get_plan('bbbbbbbb-0000-0000-0000-0000000000a1') is not null then raise exception 'friend saw a plan not shown to friends'; end if;
end $$;
select set_config('request.jwt.claim.sub', '11111111-1111-1111-1111-111111111111', false);
update public.plans set friends_can_see = true where id = 'bbbbbbbb-0000-0000-0000-0000000000a1';
do $$ begin
  begin
    perform public.send_plan('bbbbbbbb-0000-0000-0000-0000000000a1', array['22222222-2222-2222-2222-222222222222'::uuid]);
  end;
  if exists (select 1 from public.plan_sends where to_id = '22222222-2222-2222-2222-222222222222')
    then raise exception 'sent a plan to a non-friend'; end if;
end $$;
select set_config('request.jwt.claim.sub', '33333333-3333-3333-3333-333333333333', false);
do $$ begin
  if public.get_plan('bbbbbbbb-0000-0000-0000-0000000000a1') is null then raise exception 'friend could not see plan shown to friends'; end if;
  if jsonb_array_length(public.friends_plans()) < 1 then raise exception 'friends_plans empty'; end if;
end $$;
-- (22222222 said they're in on this plan earlier, so they may see it; check someone who isn't.)
select set_config('request.jwt.claim.sub', '44444444-4444-4444-4444-444444444444', false);
do $$ begin
  if public.get_plan('bbbbbbbb-0000-0000-0000-0000000000a1') is not null then raise exception 'non-friend saw a friends plan'; end if;
end $$;
select set_config('request.jwt.claim.sub', '22222222-2222-2222-2222-222222222222', false);
do $$ begin
  perform public.respond_friend('33333333-3333-3333-3333-333333333333', true);
  if not private.are_friends('22222222-2222-2222-2222-222222222222', '33333333-3333-3333-3333-333333333333')
    then raise exception 'accepting did not make friends'; end if;
end $$;
insert into public.blocks (blocker_id, blocked_id) values ('22222222-2222-2222-2222-222222222222', '33333333-3333-3333-3333-333333333333');
do $$ begin
  if private.are_friends('22222222-2222-2222-2222-222222222222', '33333333-3333-3333-3333-333333333333')
    then raise exception 'blocking did not unfriend'; end if;
end $$;
reset role;

-- Plans hold activities and your own spots; a spot on a public plan goes back for review
reset role;
insert into public.activities (id, name) values ('test-zoo', 'Sedgwick County Zoo') on conflict do nothing;
set role authenticated;
select set_config('request.jwt.claim.sub', '11111111-1111-1111-1111-111111111111', false);
insert into public.plan_items (plan_id, kind, activity_id) values ('bbbbbbbb-0000-0000-0000-0000000000a1', 'activity', 'test-zoo');
insert into public.plan_items (plan_id, kind, note, address) values ('bbbbbbbb-0000-0000-0000-0000000000a1', 'spot', 'Sam''s house', '123 Main');
do $$ begin
  if not exists (select 1 from jsonb_array_elements(public.get_plan('bbbbbbbb-0000-0000-0000-0000000000a1') -> 'items') x
    where x -> 'ref' ->> 'title' = 'Sedgwick County Zoo') then raise exception 'activity missing from plan'; end if;
  begin
    insert into public.plan_items (plan_id, kind, activity_id, ref_id) values ('bbbbbbbb-0000-0000-0000-0000000000a1', 'activity', 'test-zoo', gen_random_uuid());
    raise exception 'activity with a ref_id was allowed';
  exception when check_violation then null; end;
end $$;
reset role;

-- Security fixes: repeat alerts are dropped; backdated rows get the real time; editing an approved
-- plan sends it back to review
reset role;
do $$ begin
  if (select count(*) from public.test_sent_pushes where body ->> 'job' = 'friend' and body ->> 'kind' = 'joined') <> 1
    then raise exception 'friend link pushed more than once'; end if;
  perform private.notify('friend', '{"kind":"request","to":"x","from":"y"}');
  perform private.notify('friend', '{"kind":"request","to":"x","from":"y"}');
  if (select count(*) from public.test_sent_pushes where body ->> 'to' = 'x') <> 1 then raise exception 'repeat push not dropped'; end if;
end $$;
set role authenticated;
select set_config('request.jwt.claim.sub', '22222222-2222-2222-2222-222222222222', false);
insert into public.feedback (user_id, kind, message, created_at) values ('22222222-2222-2222-2222-222222222222', 'idea', 'backdated test', '2020-01-01');
reset role;
do $$ begin
  if (select created_at from public.feedback where message = 'backdated test') < now() - interval '1 hour'
    then raise exception 'member backdated a row'; end if;
end $$;
update public.plans set public_status = 'approved' where id = 'bbbbbbbb-0000-0000-0000-0000000000a1';
set role authenticated;
select set_config('request.jwt.claim.sub', '11111111-1111-1111-1111-111111111111', false);
update public.plan_items set note = 'edited after approval' where plan_id = 'bbbbbbbb-0000-0000-0000-0000000000a1' and kind = 'spot';
reset role;
do $$ begin
  if (select public_status from public.plans where id = 'bbbbbbbb-0000-0000-0000-0000000000a1') <> 'pending'
    then raise exception 'edit to an approved plan skipped review'; end if;
end $$;

-- Plans in the calendar: a member's private link lists their plan items (timed, all-day, a weekly
-- special's next night) and saved events; someone else's plan stays out until they're in it
reset role;
insert into public.plans (id, owner_id, title, starts_on, ends_on) values ('bbbbbbbb-0000-0000-0000-0000000000c1',
  '11111111-1111-1111-1111-111111111111', 'Cal weekend', (now() at time zone 'America/Chicago')::date + 1, (now() at time zone 'America/Chicago')::date + 2);
insert into public.weekly_specials (id, kind, title, venue, days, starts, ends)
  values ('dddddddd-0000-0000-0000-0000000000c1', 'trivia', 'Every night trivia', 'Cal Pub', '{0,1,2,3,4,5,6}', '19:00', '21:00');
insert into public.plan_items (plan_id, kind, note, on_date, at_time) values
  ('bbbbbbbb-0000-0000-0000-0000000000c1', 'note', 'Dinner at Mom''s', (now() at time zone 'America/Chicago')::date + 1, '18:30');
insert into public.plan_items (plan_id, kind, note, on_date, at_time, ends_time) values
  ('bbbbbbbb-0000-0000-0000-0000000000c1', 'note', 'Matinee', (now() at time zone 'America/Chicago')::date + 1, '13:10', '15:00'),
  ('bbbbbbbb-0000-0000-0000-0000000000c1', 'note', 'Late show', (now() at time zone 'America/Chicago')::date + 1, '22:00', '01:10');
insert into public.plan_items (plan_id, kind, note, address, on_date) values
  ('bbbbbbbb-0000-0000-0000-0000000000c1', 'spot', 'Sam''s pool', '1 Pool Ln', (now() at time zone 'America/Chicago')::date + 2);
insert into public.plan_items (plan_id, kind, ref_id) values ('bbbbbbbb-0000-0000-0000-0000000000c1', 'special', 'dddddddd-0000-0000-0000-0000000000c1');
insert into public.plan_items (plan_id, kind, activity_id) values ('bbbbbbbb-0000-0000-0000-0000000000c1', 'activity', 'test-zoo');
insert into public.events (id, source, source_id, title, starts_at) values
  ('cccccccc-0000-0000-0000-0000000000c1', 'manual', 'cal-test', 'Saved show', now() + interval '3 day');
insert into public.saved_events (user_id, event_id) values ('11111111-1111-1111-1111-111111111111', 'cccccccc-0000-0000-0000-0000000000c1');
select set_config('test.ana_cal', (select calendar_token from public.profiles where id = '11111111-1111-1111-1111-111111111111'), false);
select set_config('test.ben_cal', (select calendar_token from public.profiles where id = '22222222-2222-2222-2222-222222222222'), false);
do $$ declare n int; r record; begin
  if length(current_setting('test.ana_cal')) <> 32 then raise exception 'calendar token too short'; end if;
  -- one plan: timed dinner, all-day pool day, trivia on its next night at 7, and a banner for the zoo
  select * into r from public.calendar_items(current_setting('test.ana_cal'), 'bbbbbbbb-0000-0000-0000-0000000000c1') where title = 'Dinner at Mom''s';
  if r.starts_at is null or (r.starts_at at time zone 'America/Chicago')::time <> '18:30' then raise exception 'timed item wrong: %', r; end if;
  -- your own end time; one at or before the start runs past midnight
  select * into r from public.calendar_items(current_setting('test.ana_cal'), 'bbbbbbbb-0000-0000-0000-0000000000c1') where title = 'Matinee';
  if (r.starts_at at time zone 'America/Chicago')::time <> '13:10' or r.ends_at is null or r.ends_at - r.starts_at <> interval '110 minutes' then raise exception 'end time wrong: %', r; end if;
  select * into r from public.calendar_items(current_setting('test.ana_cal'), 'bbbbbbbb-0000-0000-0000-0000000000c1') where title = 'Late show';
  if r.ends_at is null or r.ends_at - r.starts_at <> interval '190 minutes' then raise exception 'overnight end wrong: %', r; end if;
  perform set_config('request.jwt.claim.sub', '11111111-1111-1111-1111-111111111111', true);
  if (public.get_plan('bbbbbbbb-0000-0000-0000-0000000000c1') -> 'items') @? '$[*] ? (@.ends_time == "15:00:00")' is not true
    then raise exception 'get_plan missing ends_time'; end if;
  select * into r from public.calendar_items(current_setting('test.ana_cal'), 'bbbbbbbb-0000-0000-0000-0000000000c1') where title = 'Sam''s pool';
  if r.all_day_on <> (now() at time zone 'America/Chicago')::date + 2 or r.starts_at is not null then raise exception 'all-day item wrong: %', r; end if;
  select * into r from public.calendar_items(current_setting('test.ana_cal'), 'bbbbbbbb-0000-0000-0000-0000000000c1') where title = 'Every night trivia';
  if (r.starts_at at time zone 'America/Chicago')::date <> (now() at time zone 'America/Chicago')::date + 1
    or (r.starts_at at time zone 'America/Chicago')::time <> '19:00' or r.ends_at - r.starts_at <> interval '2 hours'
    then raise exception 'special not on its next night: %', r; end if;
  select * into r from public.calendar_items(current_setting('test.ana_cal'), 'bbbbbbbb-0000-0000-0000-0000000000c1') where uid like 'plan-%';
  if r.details not like '%Sedgwick County Zoo%' or r.calendar_name <> 'Cal weekend' then raise exception 'banner wrong: %', r; end if;
  -- the feed: plan items and the saved event, but not someone else's plan
  select count(*) into n from public.calendar_items(current_setting('test.ana_cal')) where title = 'Saved show';
  if n <> 1 then raise exception 'saved event missing from feed'; end if;
  select count(*) into n from public.calendar_items(current_setting('test.ana_cal')) where title = 'Dinner at Mom''s';
  if n <> 1 then raise exception 'plan item missing from feed'; end if;
  select count(*) into n from public.calendar_items(current_setting('test.ben_cal'), 'bbbbbbbb-0000-0000-0000-0000000000c1');
  if n <> 0 then raise exception 'another member got a private plan in their calendar'; end if;
  select count(*) into n from public.calendar_items('not-a-real-token-not-a-real-token');
  if n <> 0 then raise exception 'bad token returned items'; end if;
end $$;
-- Once Ben is in, the plan is in his feed; a reset link stops the old one working
insert into public.plan_joins (plan_id, user_id) values ('bbbbbbbb-0000-0000-0000-0000000000c1', '22222222-2222-2222-2222-222222222222');
set role authenticated;
select set_config('request.jwt.claim.sub', '22222222-2222-2222-2222-222222222222', false);
do $$ declare n int; begin
  if public.my_calendar_token() <> current_setting('test.ben_cal') then raise exception 'my_calendar_token wrong'; end if;
  if public.my_calendar_token(true) = current_setting('test.ben_cal') then raise exception 'reset kept the old link'; end if;
end $$;
reset role;
do $$ declare n int; begin
  select count(*) into n from public.calendar_items(current_setting('test.ben_cal'));
  if n <> 0 then raise exception 'old calendar link still works'; end if;
  select count(*) into n from public.calendar_items((select calendar_token from public.profiles where id = '22222222-2222-2222-2222-222222222222'))
    where title = 'Dinner at Mom''s';
  if n <> 1 then raise exception 'joined plan missing from feed'; end if;
end $$;

-- Duplicate events: one exhibit listed three ways keeps its most detailed listing; the same generic
-- title at two venues stays; a listing staff un-hide isn't hidden again
reset role;
insert into public.events (id, source, source_id, title, starts_at, ends_at, venue) values
  ('eeeeeeee-0000-0000-0000-000000000001', 'manual', 'dup-1', 'Wired', date_trunc('day', now()) + interval '2 day 13 hours', date_trunc('day', now()) + interval '3 day 2 hours', 'Woolsey Hall'),
  ('eeeeeeee-0000-0000-0000-000000000002', 'manual', 'dup-2', '"Wired" art exhibition', date_trunc('day', now()) + interval '2 day 13 hours', date_trunc('day', now()) + interval '3 day 2 hours', 'Charles Koch Arena'),
  ('eeeeeeee-0000-0000-0000-000000000003', 'manual', 'dup-3', '''Wired'' First Friday Opening Reception | art exhibition', date_trunc('day', now()) + interval '2 day 18 hours', date_trunc('day', now()) + interval '2 day 20 hours', 'Woolsey Hall'),
  ('eeeeeeee-0000-0000-0000-000000000004', 'manual', 'dup-4', 'Trivia', date_trunc('day', now()) + interval '2 day 19 hours', null, 'Pub One'),
  ('eeeeeeee-0000-0000-0000-000000000005', 'manual', 'dup-5', 'Trivia Night', date_trunc('day', now()) + interval '2 day 19 hours', null, 'Pub Two');
do $$ declare n int; begin
  select count(*) into n from private.hide_duplicate_events(true);
  if exists (select 1 from public.events where source = 'manual' and source_id like 'dup-%' and hidden) then raise exception 'dry run hid events'; end if;
  perform private.hide_duplicate_events();
  if (select hidden from public.events where source_id = 'dup-3') then raise exception 'kept the wrong Wired listing'; end if;
  if not (select hidden from public.events where source_id = 'dup-1') or not (select hidden from public.events where source_id = 'dup-2')
    then raise exception 'Wired duplicates not hidden'; end if;
  if (select duplicate_of from public.events where source_id = 'dup-1') <> 'eeeeeeee-0000-0000-0000-000000000003' then raise exception 'duplicate_of wrong'; end if;
  if (select hidden from public.events where source_id = 'dup-4') or (select hidden from public.events where source_id = 'dup-5')
    then raise exception 'trivia at two bars hidden as duplicates'; end if;
  -- staff un-hide one: it stays visible on the next run
  update public.events set hidden = false where source_id = 'dup-2';
  perform private.hide_duplicate_events();
  if (select hidden from public.events where source_id = 'dup-2') then raise exception 'staff un-hide was undone'; end if;
  -- the kept listing leaves the calendar: its hidden duplicate comes back (and is re-checked)
  delete from public.events where source_id = 'dup-3';
  perform private.hide_duplicate_events();
  if (select hidden from public.events where source_id = 'dup-1') and (select hidden from public.events where source_id = 'dup-2')
    then raise exception 'all Wired listings hidden after the kept one left'; end if;
end $$;

-- Venue rules: at Gilley's only live music shows (karaoke lives in Weekly specials); promos are hidden; a closure notice
-- isn't treated as the event it's for
reset role;
insert into public.events (id, source, source_id, title, starts_at, venue, calendar_tags) values
  ('eeeeeeee-0000-0000-0000-000000000011', 'manual', 'vr-1', 'MARC BAKER', date_trunc('day', now()) + interval '3 day 21 hours', 'Gilley''s', '{Drinks,Live Music,Country}'),
  ('eeeeeeee-0000-0000-0000-000000000012', 'manual', 'vr-2', 'COWBOY KARAOKE', date_trunc('day', now()) + interval '3 day 19 hours', 'Gilley''s', '{Karaoke,Live Music}'),
  ('eeeeeeee-0000-0000-0000-000000000013', 'manual', 'vr-3', 'Free Spin Friday', date_trunc('day', now()) + interval '3 day 21 hours', 'Gilley''s', '{Just for fun}'),
  ('eeeeeeee-0000-0000-0000-000000000014', 'manual', 'vr-4', 'Wichita Turkey Trot', date_trunc('day', now()) + interval '4 day 8 hours', 'Downtown Wichita', '{}'),
  ('eeeeeeee-0000-0000-0000-000000000015', 'manual', 'vr-5', 'Street Closure for the Wichita Turkey Trot', date_trunc('day', now()) + interval '4 day 6 hours', 'Downtown Wichita', '{}');
do $$ begin
  perform private.apply_venue_rules();
  perform private.hide_duplicate_events();
  if (select hidden from public.events where source_id = 'vr-1') then raise exception 'Gilley''s live music hidden'; end if;
  if not (select hidden from public.events where source_id = 'vr-2') or not (select hidden from public.events where source_id = 'vr-3')
    then raise exception 'Gilley''s non-music listing still shows'; end if;
  if (select hidden from public.events where source_id = 'vr-4') then raise exception 'event hidden as a duplicate of its street closure'; end if;
  update public.events set hidden = false where source_id = 'vr-3';
  perform private.apply_venue_rules();
  if (select hidden from public.events where source_id = 'vr-3') then raise exception 'staff un-hide of a venue rule was undone'; end if;
end $$;

-- A matinee and an evening show the same day are both kept, even when another source also lists the
-- evening one (that copy is still hidden). One show listed at 5 (doors) by one source and 8 by another is
-- still one show; so is a copy at 2 AM (a time-zone slip).
insert into public.events (id, source, source_id, title, starts_at, venue) values
  ('eeeeeeee-0000-0000-0000-000000000021', 'manual', 'mat-1', 'Test Musical', (date_trunc('day', now() at time zone 'America/Chicago') + interval '6 day 14 hours') at time zone 'America/Chicago', 'Test Playhouse'),
  ('eeeeeeee-0000-0000-0000-000000000022', 'manual', 'mat-2', 'Test Musical', (date_trunc('day', now() at time zone 'America/Chicago') + interval '6 day 19 hours 30 minutes') at time zone 'America/Chicago', 'Test Playhouse'),
  ('eeeeeeee-0000-0000-0000-000000000023', 'wichitalife_events', 'mat-3', 'Test Musical', (date_trunc('day', now() at time zone 'America/Chicago') + interval '6 day 19 hours 30 minutes') at time zone 'America/Chicago', 'Test Playhouse'),
  ('eeeeeeee-0000-0000-0000-000000000024', 'manual', 'mat-4', 'Test Concert', (date_trunc('day', now() at time zone 'America/Chicago') + interval '6 day 20 hours') at time zone 'America/Chicago', 'Test Hall'),
  ('eeeeeeee-0000-0000-0000-000000000025', 'wichitalife_events', 'mat-5', 'Test Concert', (date_trunc('day', now() at time zone 'America/Chicago') + interval '6 day 17 hours') at time zone 'America/Chicago', 'Test Hall'),
  ('eeeeeeee-0000-0000-0000-000000000026', 'manual', 'mat-6', 'Test Concert', (date_trunc('day', now() at time zone 'America/Chicago') + interval '6 day 2 hours') at time zone 'America/Chicago', 'Test Hall');
do $$ begin
  perform private.hide_duplicate_events();
  if (select hidden from public.events where source_id = 'mat-1') then raise exception 'matinee hidden as a duplicate of the evening show'; end if;
  if (select count(*) from public.events where source_id in ('mat-2', 'mat-3') and not hidden) <> 1
    then raise exception 'evening show not shown exactly once'; end if;
  if (select count(*) from public.events where source_id in ('mat-4', 'mat-5', 'mat-6') and not hidden) <> 1
    then raise exception 'one concert at two times (doors, time-zone slip) shown more than once'; end if;
end $$;
delete from public.events where source_id like 'mat-%';

-- Security round 2: junk push tokens are refused, 5 phones per member, a phone moves to whoever signs in on it
reset role;
do $$ begin
  begin
    insert into public.push_tokens (user_id, token, platform) values ('22222222-2222-2222-2222-222222222222', 'not-a-push-token', 'ios');
    raise exception 'saved a junk push token';
  exception when check_violation then null; end;
end $$;
insert into public.push_tokens (user_id, token, platform)
  select '22222222-2222-2222-2222-222222222222', 'ExponentPushToken[cap-' || g || ']', 'android' from generate_series(1, 7) g;
do $$ begin
  if (select count(*) from public.push_tokens where user_id = '22222222-2222-2222-2222-222222222222') <> 5
    then raise exception 'push tokens not capped at 5 per member'; end if;
end $$;
set role authenticated;
select set_config('request.jwt.claim.sub', '33333333-3333-3333-3333-333333333333', false);
select public.save_push_token('ExponentPushToken[test]', 'ios');
reset role;
do $$ begin
  if (select user_id from public.push_tokens where token = 'ExponentPushToken[test]') <> '33333333-3333-3333-3333-333333333333'
    then raise exception 'phone did not move to the member signed in on it'; end if;
end $$;

-- Joining, leaving and re-joining a plan pushes the owner once
insert into public.plan_joins (plan_id, user_id) values ('bbbbbbbb-0000-0000-0000-0000000000a1', '44444444-4444-4444-4444-444444444444');
delete from public.plan_joins where plan_id = 'bbbbbbbb-0000-0000-0000-0000000000a1' and user_id = '44444444-4444-4444-4444-444444444444';
insert into public.plan_joins (plan_id, user_id) values ('bbbbbbbb-0000-0000-0000-0000000000a1', '44444444-4444-4444-4444-444444444444');
do $$ begin
  if (select count(*) from public.test_sent_pushes where body ->> 'job' = 'plan_join' and body ->> 'member' = '44444444-4444-4444-4444-444444444444') <> 1
    then raise exception 'plan join pushed more than once'; end if;
end $$;

-- Blocking takes the two out of each other's plans (sends and joins)
insert into public.plan_sends (plan_id, to_id) values ('bbbbbbbb-0000-0000-0000-0000000000a1', '44444444-4444-4444-4444-444444444444');
insert into public.blocks (blocker_id, blocked_id) values ('44444444-4444-4444-4444-444444444444', '11111111-1111-1111-1111-111111111111');
do $$ begin
  if exists (select 1 from public.plan_joins where plan_id = 'bbbbbbbb-0000-0000-0000-0000000000a1' and user_id = '44444444-4444-4444-4444-444444444444')
    or exists (select 1 from public.plan_sends where plan_id = 'bbbbbbbb-0000-0000-0000-0000000000a1' and to_id = '44444444-4444-4444-4444-444444444444')
    then raise exception 'block left them in each other''s plans'; end if;
end $$;
delete from public.blocks where blocker_id = '44444444-4444-4444-4444-444444444444';

-- A twice-reported reply waits for staff instead of counting as removed
insert into public.replies (id, thread_id, author_id, body, status)
  values ('dddddddd-0000-0000-0000-0000000000f1', 'dddddddd-0000-0000-0000-000000000001', '11111111-1111-1111-1111-111111111111', 'Reported reply', 'approved');
insert into public.reports (reporter_id, reply_id, reason) values
  ('22222222-2222-2222-2222-222222222222', 'dddddddd-0000-0000-0000-0000000000f1', 'test'),
  ('33333333-3333-3333-3333-333333333333', 'dddddddd-0000-0000-0000-0000000000f1', 'test');
do $$ begin
  if (select status from public.replies where id = 'dddddddd-0000-0000-0000-0000000000f1') <> 'pending'
    then raise exception 'twice-reported reply not held for review'; end if;
end $$;

-- Daily limits: 10 posts, 50 replies, 10 feedback messages per member; 30 anonymous messages an hour
set role authenticated;
select set_config('request.jwt.claim.sub', '44444444-4444-4444-4444-444444444444', false);
do $$ declare i int := 0; begin
  loop
    i := i + 1;
    if i > 15 then raise exception 'posts never hit the daily limit'; end if;
    begin
      insert into public.threads (author_id, category, title) values (auth.uid(), 'ask', 'Limit test ' || i);
    exception when check_violation then exit; end;
  end loop;
  if i > 11 then raise exception 'post limit is above 10'; end if;
  i := 0;
  loop
    i := i + 1;
    if i > 60 then raise exception 'replies never hit the daily limit'; end if;
    begin
      insert into public.replies (thread_id, author_id, body) values ('dddddddd-0000-0000-0000-000000000001', auth.uid(), 'reply ' || i);
    exception when check_violation then exit; end;
  end loop;
  if i <> 51 then raise exception 'reply limit is not 50 (stopped at %)', i; end if;
  i := 0;
  loop
    i := i + 1;
    if i > 15 then raise exception 'feedback never hit the daily limit'; end if;
    begin
      insert into public.feedback (user_id, kind, message) values (null, 'idea', 'member flood ' || i);
    exception when check_violation then exit; end;
  end loop;
end $$;
set role anon;
select set_config('request.jwt.claim.sub', '', false);
do $$ declare i int := 0; begin
  loop
    i := i + 1;
    if i > 40 then raise exception 'anonymous feedback never capped'; end if;
    begin
      insert into public.feedback (kind, message) values ('idea', 'anon flood ' || i);
    exception when check_violation then exit; end;
  end loop;
end $$;
reset role;
do $$ begin
  if (select count(*) from public.feedback where message like 'member flood%' and user_id = '44444444-4444-4444-4444-444444444444') <> 10
    then raise exception 'signed-in feedback not tied to the member'; end if;
end $$;

-- A scheduled push can only claim its day once; letting go after a failure allows a re-run
do $$ begin
  if not public.claim_send('daily:2026-11-09') then raise exception 'first claim refused'; end if;
  if public.claim_send('daily:2026-11-09') then raise exception 'same push claimed twice'; end if;
  perform public.release_send('daily:2026-11-09');
  if not public.claim_send('daily:2026-11-09') then raise exception 'claim not released after a failure'; end if;
end $$;

-- Notifications v2: new members start with reminders, friends, weekend and Tonight on; the daily
-- push and giveaways & deals are opt-in. Nothing member-triggered goes out between 9pm and 8am.
insert into auth.users (id, raw_user_meta_data) values ('99999999-9999-9999-9999-999999999999', '{}');
do $$ declare n public.notification_prefs; begin
  select * into n from public.notification_prefs where user_id = '99999999-9999-9999-9999-999999999999';
  if n.daily or n.giveaways or n.breaking then raise exception 'opt-in notifications on by default'; end if;
  if not (n.reminders and n.friends and n.weekend and n.tonight) then raise exception 'personal/weekend notifications off by default'; end if;
  -- 8:59pm and 8:00am Central are fine; 9:00pm and 7:59am are quiet (Nov = CST, UTC-6)
  if private.quiet_hours('2026-11-10 02:59+00') then raise exception '8:59pm counted as quiet'; end if;
  if not private.quiet_hours('2026-11-10 03:00+00') then raise exception '9pm not quiet'; end if;
  if not private.quiet_hours('2026-11-10 13:59+00') then raise exception '7:59am not quiet'; end if;
  if private.quiet_hours('2026-11-10 14:00+00') then raise exception '8am counted as quiet'; end if;
  -- held overnight, sent at 8am
  insert into private.push_queue (job, payload) values ('friend', '{"kind":"request","to":"q","from":"z"}');
  if private.flush_push_queue('2026-11-10 04:00+00') <> 0 then raise exception 'sent during quiet hours'; end if;
  if private.flush_push_queue('2026-11-10 14:05+00') < 1 then raise exception 'held push not sent at 8am'; end if;
  if exists (select 1 from private.push_queue) then raise exception 'queue not emptied'; end if;
  if not exists (select 1 from net.requests where body ->> 'to' = 'q') then raise exception 'held push never posted'; end if;
  -- the weekly limit on deals outlasts the 2-day cleanup of repeat-push records
  insert into private.push_log (key, sent_at) values ('once:promo:2026-11-09', now() - interval '3 days');
  perform private.notify('friend', '{"kind":"request","to":"w","from":"z"}');
  if not exists (select 1 from private.push_log where key = 'once:promo:2026-11-09') then raise exception 'weekly limit cleared early'; end if;
end $$;
do $$ begin
  if (select schedule from cron.job where jobname = 'push-daily') <> '0 13,14 * * *' then raise exception 'daily push not at 8am'; end if;
  if not exists (select 1 from cron.job where jobname = 'push-week') then raise exception 'Tuesday push not scheduled'; end if;
  if not exists (select 1 from cron.job where jobname = 'push-queue') then raise exception 'overnight queue never sent'; end if;
end $$;

-- Shop row: anyone sees in-stock products; sold-out ones are hidden; only the sync job writes
reset role;
insert into public.shop_products (id, handle, title, price, url, available) values
  (1, 'hat', 'Wichita Hat', 30, 'https://example.com/products/hat', true),
  (2, 'gone', 'Sold Out Hat', 30, 'https://example.com/products/gone', false);
set role anon;
select set_config('request.jwt.claim.sub', '', false);
do $$ begin
  if (select count(*) from public.shop_products) <> 1 then raise exception 'sold-out product visible'; end if;
  begin
    insert into public.shop_products (id, handle, title, price, url) values (3, 'x', 'x', 1, 'https://example.com/x');
    raise exception 'visitor added a shop product';
  exception when insufficient_privilege then null; end;
end $$;
reset role;

-- Giveaway entrants: staff see who entered (with totals); members can't; each entry goes to PostHog
set role authenticated;
select set_config('request.jwt.claim.sub', '55555555-5555-5555-5555-555555555555', false);
do $$ declare n int; begin
  select count(*) into n from public.giveaway_entrants('aaaaaaaa-0000-0000-0000-000000000001');
  if n < 2 then raise exception 'staff entrants list short (%)', n; end if;
  if (select entries from public.giveaway_entrants('aaaaaaaa-0000-0000-0000-000000000001')
      where user_id = '44444444-4444-4444-4444-444444444444')
    <> (select sum(entries) from public.giveaway_entries
        where giveaway_id = 'aaaaaaaa-0000-0000-0000-000000000001' and user_id = '44444444-4444-4444-4444-444444444444')
    then raise exception 'entrant total wrong'; end if;
end $$;
select set_config('request.jwt.claim.sub', '22222222-2222-2222-2222-222222222222', false);
do $$ begin
  begin
    perform public.giveaway_entrants('aaaaaaaa-0000-0000-0000-000000000001');
    raise exception 'member saw the entrants list';
  exception when insufficient_privilege then null; end;
end $$;
reset role;
do $$ begin
  if not exists (select 1 from net.requests where body ->> 'event' = 'giveaway_entry_added'
      and body -> 'properties' ->> 'kind' = 'enter') then raise exception 'entry not sent to PostHog'; end if;
end $$;

-- Staff can't win (official rules): even with a huge pile of entries, the draw skips them
insert into public.giveaway_entries (giveaway_id, user_id, kind, entries)
  values ('aaaaaaaa-0000-0000-0000-000000000001', '55555555-5555-5555-5555-555555555555', 'enter', 1000)
  on conflict (giveaway_id, user_id, kind) do update set entries = 1000;
set role authenticated;
select set_config('request.jwt.claim.sub', '55555555-5555-5555-5555-555555555555', false);
do $$ declare w uuid; begin
  for i in 1..25 loop
    select user_id into w from public.draw_giveaway_winner('aaaaaaaa-0000-0000-0000-000000000001');
    if w = '55555555-5555-5555-5555-555555555555' then raise exception 'staff won the draw'; end if;
  end loop;
  if not (select staff from public.giveaway_entrants('aaaaaaaa-0000-0000-0000-000000000001')
      where user_id = '55555555-5555-5555-5555-555555555555') then raise exception 'staff not marked in entrants'; end if;
end $$;
reset role;
-- ...and staff entries don't count publicly or in PostHog
do $$ begin
  if (select entrant_count from public.giveaways where id = 'aaaaaaaa-0000-0000-0000-000000000001')
    <> (select count(distinct e.user_id) from public.giveaway_entries e join public.profiles p on p.id = e.user_id
        where e.giveaway_id = 'aaaaaaaa-0000-0000-0000-000000000001' and p.role not in ('admin', 'moderator'))
    then raise exception 'staff counted in entrant_count'; end if;
  if exists (select 1 from net.requests where body ->> 'event' = 'giveaway_entry_added'
      and body ->> 'distinct_id' = '55555555-5555-5555-5555-555555555555') then raise exception 'staff entry sent to PostHog'; end if;
end $$;

-- Who's making plans: staff see names and counts (never the plans); members can't
select set_config('test.plan_count', (select count(*) from public.plans)::text, false);
set role authenticated;
select set_config('request.jwt.claim.sub', '55555555-5555-5555-5555-555555555555', false);
do $$ begin
  if (select coalesce(sum(plans), 0) from public.plan_makers()) <> current_setting('test.plan_count')::bigint
    then raise exception 'plan makers count wrong'; end if;
end $$;
select set_config('request.jwt.claim.sub', '22222222-2222-2222-2222-222222222222', false);
do $$ begin
  begin
    perform public.plan_makers();
    raise exception 'member saw who makes plans';
  exception when insufficient_privilege then null; end;
end $$;
reset role;

-- A club's next event shows in Events (only with a real date, only while the club is listed)
insert into public.clubs (id, name, category, url, active, pending, next_on, next_title)
values ('cccccccc-0000-0000-0000-00000000c1ab', 'Test Hangouts', 'social', 'https://www.instagram.com/test_hangouts/', true, false,
  (now() at time zone 'America/Chicago')::date + 5, 'Pickleball Tourney');
do $$ declare e public.events; begin
  select * into e from public.events where source = 'club' and source_id like 'cccccccc-0000-0000-0000-00000000c1ab:%';
  if e.id is null then raise exception 'club event not added'; end if;
  if e.title <> 'Test Hangouts: Pickleball Tourney' or not e.time_tbd or e.url <> 'https://www.instagram.com/test_hangouts/'
    then raise exception 'club event wrong: %', e.title; end if;
  update public.clubs set next_on = next_on + 2 where id = 'cccccccc-0000-0000-0000-00000000c1ab';
  if (select count(*) from public.events where source = 'club' and source_id like 'cccccccc-0000-0000-0000-00000000c1ab:%') <> 1
    then raise exception 'moved club event left the old date behind'; end if;
  update public.clubs set active = false where id = 'cccccccc-0000-0000-0000-00000000c1ab';
  if exists (select 1 from public.events where source = 'club' and source_id like 'cccccccc-0000-0000-0000-00000000c1ab:%')
    then raise exception 'hidden club still has an event'; end if;
  update public.clubs set active = true, next_on = null where id = 'cccccccc-0000-0000-0000-00000000c1ab';
  if exists (select 1 from public.events where source = 'club' and source_id like 'cccccccc-0000-0000-0000-00000000c1ab:%')
    then raise exception 'club with no date has an event'; end if;
  delete from public.clubs where id = 'cccccccc-0000-0000-0000-00000000c1ab';
end $$;

-- Test accounts (the App Store reviewer) can use everything but aren't counted, like staff
update public.profiles set test_account = true where id = '44444444-4444-4444-4444-444444444444';
update public.giveaways g set entrant_count = (
  select count(distinct e.user_id) from public.giveaway_entries e
  where e.giveaway_id = g.id and not private.uncounted(e.user_id));
do $$ begin
  if (select entrant_count from public.giveaways where id = 'aaaaaaaa-0000-0000-0000-000000000001')
    <> (select count(distinct e.user_id) from public.giveaway_entries e join public.profiles p on p.id = e.user_id
        where e.giveaway_id = 'aaaaaaaa-0000-0000-0000-000000000001' and p.role not in ('admin', 'moderator') and not p.test_account)
    then raise exception 'test account counted in entrant_count'; end if;
end $$;
set role authenticated;
select set_config('request.jwt.claim.sub', '44444444-4444-4444-4444-444444444444', false);
do $$ begin
  begin
    update public.profiles set test_account = false where id = '44444444-4444-4444-4444-444444444444';
    raise exception 'member cleared their own test flag';
  exception when insufficient_privilege then null; end;
end $$;
reset role;
update public.profiles set test_account = false where id = '44444444-4444-4444-4444-444444444444';

-- Venues: checked addresses replace the calendar's, a title names the venue when the listing has
-- none, and staff fixes on an event win (starting from no venues; the migration adds real ones)
delete from public.venues;
insert into public.venues (name, address, aliases, title_pattern) values
  ('Mortdecai’s Tavern & Eatery', '330 S Greenwich Rd, Wichita, KS 67207', '{"Mortdecais"}', 'mortdecai'),
  ('Shamrock Lounge', '1724 W Douglas Ave, Wichita, KS 67203', '{}', '\mshamrock\M');
insert into public.events (id, source, source_id, title, starts_at, venue, address, locked_fields) values
  ('dddddddd-0000-0000-0000-000000000ee1', 'manual', 've1', 'The Banned Live at Mortdecai''s!', now() + interval '1 day', 'Wichita', 'Kansas', '{}'),
  ('dddddddd-0000-0000-0000-000000000ee2', 'manual', 've2', 'Blues night', now() + interval '1 day', 'MORTDECAI''S', null, '{}'),
  ('dddddddd-0000-0000-0000-000000000ee3', 'manual', 've3', 'Shamrock trivia', now() + interval '1 day', 'Kirby''s', '3227 E 17th St N, Wichita, KS 67208', '{}'),
  ('dddddddd-0000-0000-0000-000000000ee4', 'manual', 've4', 'Mortdecai''s fan night', now() + interval '1 day', 'Someplace', 'Elsewhere', '{venue,address}');
do $$ begin
  if (select address from public.events where id = 'dddddddd-0000-0000-0000-000000000ee1') <> '330 S Greenwich Rd, Wichita, KS 67207'
    then raise exception 'title did not place a no-place listing'; end if;
  if (select venue from public.events where id = 'dddddddd-0000-0000-0000-000000000ee2') <> 'Mortdecai’s Tavern & Eatery'
    then raise exception 'alias did not match'; end if;
  if (select venue from public.events where id = 'dddddddd-0000-0000-0000-000000000ee3') <> 'Kirby''s'
    then raise exception 'title moved an event that has a real place'; end if;
  if (select venue from public.events where id = 'dddddddd-0000-0000-0000-000000000ee4') <> 'Someplace'
    then raise exception 'venue rule overrode a staff fix'; end if;
end $$;
-- A new venue fixes upcoming events already in the app
update public.events set venue = 'Wichita', address = 'Kansas' where id = 'dddddddd-0000-0000-0000-000000000ee3';
insert into public.venues (name, address, aliases) values ('Kirby’s Beer Store', '3227 E 17th St N, Wichita, KS 67208', '{"Kirbys"}');
update public.events set venue = 'Kirby''s', address = null where id = 'dddddddd-0000-0000-0000-000000000ee3';
do $$ begin
  if (select address from public.events where id = 'dddddddd-0000-0000-0000-000000000ee3') is distinct from '3227 E 17th St N, Wichita, KS 67208'
    then raise exception 'alias with apostrophe did not match'; end if;
end $$;
update public.venues set address = '1724 W Douglas Ave Ste B, Wichita, KS 67203' where name = 'Shamrock Lounge';
update public.events set title = 'Shamrock blues jam', venue = 'Wichita', address = 'Kansas', locked_fields = '{}' where id = 'dddddddd-0000-0000-0000-000000000ee2';
do $$ begin
  if (select address from public.events where id = 'dddddddd-0000-0000-0000-000000000ee2') <> '1724 W Douglas Ave Ste B, Wichita, KS 67203'
    then raise exception 'updated venue address not used'; end if;
end $$;
-- By address: a listing with no real place at a checked venue's street address gets that venue; a listing
-- with a real venue keeps it; "All over Wichita" counts as no place; two venues at one address → no guess
do $$ begin
  if private.street_key('Pathway Church, 2001 N Maize Rd, Wichita, KS 67212, United States') <> '2001 n maize'
    or private.street_key('2001 North Maize Road') <> '2001 n maize'
    or private.street_key('711 W. 2nd, Wichita, KS 67203') <> private.street_key('711 W 2nd St N, Wichita, KS 67203')
    or private.street_key('2244 n greenwich rd suite 500') <> private.street_key('2244 N Greenwich Rd, Wichita, KS 67226')
    or private.street_key('Wichita, KS 67212') is not null
    then raise exception 'street_key: %, %', private.street_key('711 W. 2nd'), private.street_key('Wichita, KS 67212'); end if;
end $$;
insert into public.events (id, source, source_id, title, starts_at, venue, address, locked_fields) values
  ('dddddddd-0000-0000-0000-000000000ee5', 'manual', 've5', 'Humbug', now() + interval '1 day', null, '258 N. Fountain Street', '{}'),
  ('dddddddd-0000-0000-0000-000000000ee6', 'manual', 've6', 'Open mic', now() + interval '1 day', 'Some Bar', '258 N Fountain St, Wichita, KS 67208', '{}'),
  ('dddddddd-0000-0000-0000-000000000ee7', 'manual', 've7', 'Holiday play at Wichita Community Theatre', now() + interval '1 day', 'Wichita', 'All over Wichita', '{}'),
  ('dddddddd-0000-0000-0000-000000000ee8', 'manual', 've8', 'Big show', now() + interval '1 day', null, '225 W Douglas Ave', '{}');
insert into public.venues (name, address, title_pattern) values
  ('Wichita Community Theatre', '258 N Fountain St, Wichita, KS 67208', 'wichita community theat'),
  ('Hall A', '225 W Douglas Ave, Wichita, KS 67202', null),
  ('Hall B', '225 W Douglas Ave, Wichita, KS 67202', null);
insert into public.events (id, source, source_id, title, starts_at, venue, address, locked_fields) values
  ('dddddddd-0000-0000-0000-000000000ee9', 'manual', 've9', 'Matinee', now() + interval '2 days', '', '258 North Fountain St', '{}');
do $$ begin
  if (select venue from public.events where id = 'dddddddd-0000-0000-0000-000000000ee5') is distinct from 'Wichita Community Theatre'
    then raise exception 'new venue did not place an earlier listing at its address'; end if;
  if (select address from public.events where id = 'dddddddd-0000-0000-0000-000000000ee9') <> '258 N Fountain St, Wichita, KS 67208'
    then raise exception 'listing at a venue''s address not placed'; end if;
  if (select venue from public.events where id = 'dddddddd-0000-0000-0000-000000000ee6') <> 'Some Bar'
    then raise exception 'address moved a listing that has a real venue'; end if;
  if (select venue from public.events where id = 'dddddddd-0000-0000-0000-000000000ee7') is distinct from 'Wichita Community Theatre'
    then raise exception '"All over Wichita" not treated as no place'; end if;
  if (select venue from public.events where id = 'dddddddd-0000-0000-0000-000000000ee8') is not null
    then raise exception 'guessed between two venues at one address'; end if;
end $$;
delete from public.events where source_id in ('ve5', 've6', 've7', 've8', 've9');
-- Members can read venues but not change them
set role authenticated;
select set_config('request.jwt.claim.sub', '22222222-2222-2222-2222-222222222222', false);
do $$ begin
  if (select count(*) from public.venues) < 3 then raise exception 'members cannot read venues'; end if;
  begin
    insert into public.venues (name, address) values ('Fake', '1 Fake St, Wichita, KS 67202');
    raise exception 'member added a venue';
  exception when insufficient_privilege then null; end;
  update public.venues set address = '1 Fake St, Wichita, KS 67202';
  if exists (select 1 from public.venues where address = '1 Fake St, Wichita, KS 67202') then raise exception 'member changed a venue'; end if;
end $$;
reset role;
delete from public.events where source_id in ('ve1', 've2', 've3', 've4');
delete from public.venues;

-- Platforms: members note their own (only known ones, no repeats); only staff see the counts
set role authenticated;
select set_config('request.jwt.claim.sub', '22222222-2222-2222-2222-222222222222', false);
select public.note_platform('web');
select public.note_platform('web');
select public.note_platform('toaster');
do $$ begin
  if (select platforms from public.profiles where id = '22222222-2222-2222-2222-222222222222') <> '{web}'
    then raise exception 'note_platform did not save web once'; end if;
  if (select members from public.member_platforms()) <> 0 then raise exception 'a member saw platform counts'; end if;
  -- (Members can't write platforms directly: no column grant. This test database grants everything,
  -- so that part is checked with has_column_privilege on the migrations alone.)
end $$;
select public.note_platform('ios');
reset role;
update public.profiles set role = 'admin' where id = '33333333-3333-3333-3333-333333333333';
set role authenticated;
select set_config('request.jwt.claim.sub', '33333333-3333-3333-3333-333333333333', false);
do $$ begin
  if (select iphone from public.member_platforms()) < 1 then raise exception 'staff platform counts missing iphone'; end if;
  if (select web_only from public.member_platforms()) <> 0 then raise exception 'member on web and iphone counted as web only'; end if;
end $$;
reset role;
-- A member whose app never noted its platform still counts by where their sessions come from.
do $$ declare before_android bigint; target uuid; begin
  select p.id into target from public.profiles p
  where not private.uncounted(p.id) and not ('android' = any(p.platforms))
    and not exists (select 1 from public.push_tokens t where t.user_id = p.id and t.platform = 'android') limit 1;
  if target is null then raise exception 'platform test needs a counted member'; end if;
  before_android := (select android from public.member_platforms());
  insert into auth.sessions (user_id, user_agent) values (target, 'okhttp/4.12.0');
  if (select android from public.member_platforms()) <> before_android + 1 then raise exception 'Android app session not counted'; end if;
  delete from auth.sessions where user_id = target;
end $$;
update public.profiles set role = 'member' where id = '33333333-3333-3333-3333-333333333333';

-- Plans you're in show up for you, and only for you
insert into public.plans (id, owner_id, title) values ('eeeeeeee-0000-0000-0000-0000000000a1', '11111111-1111-1111-1111-111111111111', 'Join test');
set role authenticated;
select set_config('request.jwt.claim.sub', '11111111-1111-1111-1111-111111111111', false);
select set_config('test.join_code', public.set_plan_sharing('eeeeeeee-0000-0000-0000-0000000000a1', true), false);
select set_config('request.jwt.claim.sub', '22222222-2222-2222-2222-222222222222', false);
select public.set_plan_join(true, code => current_setting('test.join_code'));
do $$ begin
  if not exists (select 1 from public.my_joined_plans() where id = 'eeeeeeee-0000-0000-0000-0000000000a1')
    then raise exception 'joined plan missing from my_joined_plans'; end if;
end $$;
select set_config('request.jwt.claim.sub', '33333333-3333-3333-3333-333333333333', false);
do $$ begin
  if exists (select 1 from public.my_joined_plans()) then raise exception 'saw someone else''s joined plans'; end if;
end $$;
reset role;
do $$ begin
  if not private.can_see_plan((select p from public.plans p where id = 'eeeeeeee-0000-0000-0000-0000000000a1'), '22222222-2222-2222-2222-222222222222')
    then raise exception 'joiner cannot see the plan they are in'; end if;
end $$;
delete from public.plans where id = 'eeeeeeee-0000-0000-0000-0000000000a1';

-- Sending an event to friends with a note; the public interested count
insert into public.events (id, source, source_id, title, starts_at) values
  ('eeeeeeee-0000-0000-0000-0000000000e5', 'manual', 'send-test', 'Send test', now() + interval '3 days');
insert into public.friendships (requester_id, addressee_id, status, accepted_at)
  values ('11111111-1111-1111-1111-111111111111', '44444444-4444-4444-4444-444444444444', 'accepted', now())
  on conflict do nothing;
do $$ begin
  if private.are_friends('11111111-1111-1111-1111-111111111111', '99999999-9999-9999-9999-999999999999')
    then raise exception 'test setup: 1 and 9 should not be friends'; end if;
end $$;
set role authenticated;
select set_config('request.jwt.claim.sub', '11111111-1111-1111-1111-111111111111', false);
do $$ begin
  if public.send_event('eeeeeeee-0000-0000-0000-0000000000e5',
       array['44444444-4444-4444-4444-444444444444', '99999999-9999-9999-9999-999999999999', '11111111-1111-1111-1111-111111111111']::uuid[],
       '  You   in?  Looks fun ') <> 1 then raise exception 'send_event should reach only the friend'; end if;
  if public.send_event('eeeeeeee-0000-0000-0000-0000000000e5', array['44444444-4444-4444-4444-444444444444']::uuid[], 'again') <> 0
    then raise exception 'sent the same event to the same friend twice'; end if;
  begin
    perform public.send_event('eeeeeeee-0000-0000-0000-0000000000e5', array['44444444-4444-4444-4444-444444444444']::uuid[],
      rtrim(repeat('word ', 31)));
    raise exception 'a 31-word note was allowed';
  exception when check_violation then null;
  end;
end $$;
do $$ begin
  if exists (select 1 from public.event_sends) then raise exception 'members can read event_sends directly'; end if;
exception when insufficient_privilege then null;
end $$;
select set_config('request.jwt.claim.sub', '44444444-4444-4444-4444-444444444444', false);
do $$ begin
  if (select note from public.event_sent_to_me('eeeeeeee-0000-0000-0000-0000000000e5')) is distinct from 'You in? Looks fun'
    then raise exception 'recipient does not see the cleaned-up note'; end if;
end $$;
select set_config('request.jwt.claim.sub', '99999999-9999-9999-9999-999999999999', false);
do $$ begin
  if exists (select 1 from public.event_sent_to_me('eeeeeeee-0000-0000-0000-0000000000e5'))
    then raise exception 'non-recipient sees who sent the event'; end if;
end $$;
do $$ begin
  if exists (select 1 from public.event_inbox()) then raise exception 'non-recipient has the event in their inbox'; end if;
end $$;
select set_config('request.jwt.claim.sub', '44444444-4444-4444-4444-444444444444', false);
do $$ begin
  if (select note from public.event_inbox() where event_id = 'eeeeeeee-0000-0000-0000-0000000000e5') is distinct from 'You in? Looks fun'
    then raise exception 'sent event missing from the recipient''s inbox'; end if;
  perform public.mark_event_seen('eeeeeeee-0000-0000-0000-0000000000e5');
  if exists (select 1 from public.event_inbox()) then raise exception 'opened event still in the inbox'; end if;
end $$;
-- Interested count: everyone can see the number (signed out too); test accounts aren't counted.
reset role;
insert into public.saved_events (user_id, event_id) values
  ('11111111-1111-1111-1111-111111111111', 'eeeeeeee-0000-0000-0000-0000000000e5'),
  ('44444444-4444-4444-4444-444444444444', 'eeeeeeee-0000-0000-0000-0000000000e5'),
  ('99999999-9999-9999-9999-999999999999', 'eeeeeeee-0000-0000-0000-0000000000e5');
update public.profiles set test_account = true where id = '99999999-9999-9999-9999-999999999999';
set role anon;
do $$ begin
  if (select interested from public.event_interest_counts(array['eeeeeeee-0000-0000-0000-0000000000e5']::uuid[])) <> 2
    then raise exception 'interested count wrong for a signed-out visitor'; end if;
end $$;
reset role;
update public.profiles set test_account = false where id = '99999999-9999-9999-9999-999999999999';
delete from public.events where id = 'eeeeeeee-0000-0000-0000-0000000000e5';

-- Mini golf leaderboard: post only through golf_post_score while signed in; best score kept; anyone reads the board.
set role anon;
select set_config('request.jwt.claim.sub', '', false);
do $$ begin
  perform public.golf_post_score(1, 3);
  raise exception 'a signed-out visitor posted a golf score';
exception when insufficient_privilege then null;
end $$;
set role authenticated;
select set_config('request.jwt.claim.sub', '44444444-4444-4444-4444-444444444444', false);
do $$ declare r record; begin
  select * into r from public.golf_post_score(1, 2);
  if r.best <> 2 or r.place <> 1 or not r.improved then raise exception 'first golf score wrong: %', r; end if;
end $$;
select set_config('request.jwt.claim.sub', '11111111-1111-1111-1111-111111111111', false);
do $$ declare r record; begin
  select * into r from public.golf_post_score(1, 3);
  if r.best <> 3 or r.place <> 2 or not r.improved then raise exception 'second golfer place wrong: %', r; end if;
  select * into r from public.golf_post_score(1, 1);
  if r.best <> 3 then raise exception 'a repeat post within 3 seconds counted'; end if;
  begin
    perform public.golf_post_score(1, 100);
    raise exception 'a 100-stroke score was allowed';
  exception when invalid_parameter_value then null;
  end;
  begin
    perform public.golf_post_score(10, 2);
    raise exception 'hole 10 was allowed';
  exception when invalid_parameter_value then null;
  end;
end $$;
do $$ begin
  if exists (select 1 from public.golf_scores) then raise exception 'members can read golf_scores directly'; end if;
exception when insufficient_privilege then null;
end $$;
do $$ begin
  insert into public.golf_scores (member_id, hole, best) values ('11111111-1111-1111-1111-111111111111', 2, 1);
  raise exception 'members can write golf_scores directly';
exception when insufficient_privilege then null;
end $$;
reset role;
update public.golf_scores set last_at = now() - interval '1 minute', best_at = now() - interval '1 hour'
  where member_id = '44444444-4444-4444-4444-444444444444';
update public.golf_scores set last_at = now() - interval '1 minute' where member_id = '11111111-1111-1111-1111-111111111111';
update public.profiles set test_account = true where id = '99999999-9999-9999-9999-999999999999';
set role authenticated;
do $$ declare r record; begin
  select * into r from public.golf_post_score(1, 4);
  if r.best <> 3 or r.improved then raise exception 'a worse round replaced the best: %', r; end if;
end $$;
reset role;
update public.golf_scores set last_at = now() - interval '1 minute' where member_id = '11111111-1111-1111-1111-111111111111';
set role authenticated;
do $$ declare r record; begin
  select * into r from public.golf_post_score(1, 2);
  if r.best <> 2 or r.place <> 2 or not r.improved then raise exception 'tie should go to who got there first: %', r; end if;
end $$;
select set_config('request.jwt.claim.sub', '99999999-9999-9999-9999-999999999999', false);
do $$ declare r record; begin
  select * into r from public.golf_post_score(1, 1);
  if r.place <> 1 then raise exception 'test account place wrong: %', r; end if;
  if not exists (select 1 from public.golf_leaderboard(1) where is_me) then raise exception 'test account cannot see its own score'; end if;
end $$;
set role anon;
select set_config('request.jwt.claim.sub', '', false);
do $$ declare n int; begin
  select count(*) into n from public.golf_leaderboard(1);
  if n <> 2 then raise exception 'board should show 2 golfers to a visitor (no test accounts), got %', n; end if;
  if (select name from public.golf_leaderboard(1) where place = 1) <> (select display_name from public.profiles where id = '44444444-4444-4444-4444-444444444444')
    then raise exception 'board order wrong'; end if;
  if exists (select 1 from public.golf_leaderboard(1) where is_me) then raise exception 'visitor marked as on the board'; end if;
  if (select max(players) from public.golf_leaderboard(1)) <> 2 then raise exception 'player count wrong'; end if;
  if exists (select 1 from public.golf_leaderboard(1, 1) where place > 1) then raise exception 'limit ignored'; end if;
end $$;
-- All 9 holes: only members who've sunk every hole are ranked, by their best scores added up.
reset role;
delete from public.golf_scores;
insert into public.golf_scores (member_id, hole, best, best_at)
select m, h, b, now() - interval '1 day' + (h || ' minutes')::interval
from (values ('44444444-4444-4444-4444-444444444444'::uuid, 3), ('11111111-1111-1111-1111-111111111111'::uuid, 3),
             ('99999999-9999-9999-9999-999999999999'::uuid, 1)) as v(m, b),
     generate_series(1, 9) as h;
-- Ana (1111) ties on 27 but finished her set later, so Maria (4444) is first.
update public.golf_scores set best_at = best_at + interval '1 hour' where member_id = '11111111-1111-1111-1111-111111111111';
insert into public.golf_scores (member_id, hole, best) values
  ('66666666-6666-6666-6666-666666666666', 1, 2), ('66666666-6666-6666-6666-666666666666', 2, 3), ('66666666-6666-6666-6666-666666666666', 3, 3);
set role anon;
select set_config('request.jwt.claim.sub', '', false);
do $$ begin
  if (select count(*) from public.golf_course_leaderboard()) <> 2 then raise exception 'course board should list the 2 members who played all 9 (no test accounts, no partial rounds)'; end if;
  if (select name from public.golf_course_leaderboard() where place = 1) <> (select display_name from public.profiles where id = '44444444-4444-4444-4444-444444444444')
    then raise exception 'course board tie should go to who finished first'; end if;
  if (select total from public.golf_course_leaderboard() where place = 2) <> 27 then raise exception 'course total wrong'; end if;
end $$;
set role authenticated;
select set_config('request.jwt.claim.sub', '66666666-6666-6666-6666-666666666666', false);
do $$ declare r record; begin
  select * into r from public.golf_course_leaderboard() where is_me;
  if r.place is not null or r.holes <> 3 or r.total <> 8 then raise exception 'partial round should come back as progress: %', r; end if;
  if r.players <> 2 then raise exception 'players count wrong for partial row'; end if;
end $$;
select set_config('request.jwt.claim.sub', '99999999-9999-9999-9999-999999999999', false);
do $$ begin
  if (select place from public.golf_course_leaderboard() where is_me) <> 1 then raise exception 'test account should see itself ranked'; end if;
end $$;
reset role;
update public.profiles set test_account = false where id = '99999999-9999-9999-9999-999999999999';
delete from public.golf_scores;

-- Air Capital Pinball: start a game, then post one score; weekly and all-time boards; nobody can write scores directly.
set role anon;
select set_config('request.jwt.claim.sub', '', false);
do $$ begin
  begin
    perform public.pinball_start();
    raise exception 'a signed-out visitor started a pinball game';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.pinball_post_score(1000);
    raise exception 'a signed-out visitor posted a pinball score';
  exception when insufficient_privilege then null;
  end;
end $$;
do $$ begin
  if exists (select 1 from public.pinball_scores) then raise exception 'a visitor read pinball_scores directly'; end if;
exception when insufficient_privilege then null;
end $$;
set role authenticated;
select set_config('request.jwt.claim.sub', '44444444-4444-4444-4444-444444444444', false);
do $$ begin
  begin
    insert into public.pinball_scores (member_id, week_start, best) values ('44444444-4444-4444-4444-444444444444', current_date, 99999999);
    raise exception 'a member wrote their own pinball score';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.pinball_post_score(1000);
    raise exception 'posted a score without starting a game';
  exception when invalid_parameter_value then null;
  end;
  perform public.pinball_start();
  -- Straight away: too fast to be a real game.
  begin
    perform public.pinball_post_score(1000);
    raise exception 'posted a score in under 3 seconds';
  exception when invalid_parameter_value then null;
  end;
end $$;
-- Make the game 10 seconds long: 1,000,000 is the most it could score.
reset role;
insert into private.pinball_games (member_id, started_at) values ('44444444-4444-4444-4444-444444444444', now() - interval '10 seconds')
  on conflict (member_id) do update set started_at = excluded.started_at;
set role authenticated;
do $$ begin
  begin
    perform public.pinball_post_score(1500000);
    raise exception 'a score too big for the game time was accepted';
  exception when invalid_parameter_value then null;
  end;
end $$;
reset role;
insert into private.pinball_games (member_id, started_at) values ('44444444-4444-4444-4444-444444444444', now() - interval '10 minutes')
  on conflict (member_id) do update set started_at = excluded.started_at;
set role authenticated;
do $$ declare r record; begin
  select * into r from public.pinball_post_score(250000);
  if r.week_best <> 250000 or r.week_place <> 1 or r.all_place <> 1 or not r.new_week_best or not r.new_all_best then
    raise exception 'first pinball score wrong: %', r;
  end if;
  -- One score per game.
  begin
    perform public.pinball_post_score(250000);
    raise exception 'posted two scores for one game';
  exception when invalid_parameter_value then null;
  end;
end $$;
-- Last week Ana scored 900,000: top of all time, but not on this week's board.
reset role;
insert into public.pinball_scores (member_id, week_start, best, best_at)
  values ('11111111-1111-1111-1111-111111111111', private.pinball_week() - 7, 900000, now() - interval '8 days');
insert into private.pinball_games (member_id, started_at) values ('44444444-4444-4444-4444-444444444444', now() - interval '10 minutes')
  on conflict (member_id) do update set started_at = excluded.started_at;
set role authenticated;
do $$ declare r record; begin
  -- A worse game keeps the week's best.
  select * into r from public.pinball_post_score(100000);
  if r.week_best <> 250000 or r.new_week_best or r.new_all_best or r.week_place <> 1 or r.all_place <> 2 then
    raise exception 'worse pinball game handled wrong: %', r;
  end if;
end $$;
set role anon;
select set_config('request.jwt.claim.sub', '', false);
do $$ begin
  if (select count(*) from public.pinball_leaderboard('week')) <> 1 then raise exception 'weekly board should only have this week''s players'; end if;
  if (select count(*) from public.pinball_leaderboard('all')) <> 2 then raise exception 'all-time board should have both players'; end if;
  if (select score from public.pinball_leaderboard('all') where place = 1) <> 900000 then raise exception 'all-time board order wrong'; end if;
  if (select score from public.pinball_leaderboard('week') where place = 1) <> 250000 then raise exception 'weekly board score wrong'; end if;
  if exists (select 1 from public.pinball_leaderboard('all') where is_me) then raise exception 'visitor marked as on the board'; end if;
end $$;
-- Test accounts stay off the boards for everyone else.
reset role;
update public.profiles set test_account = true where id = '11111111-1111-1111-1111-111111111111';
set role anon;
do $$ begin
  if (select count(*) from public.pinball_leaderboard('all')) <> 1 then raise exception 'test account shown on the all-time board'; end if;
end $$;
reset role;
update public.profiles set test_account = false where id = '11111111-1111-1111-1111-111111111111';
-- The week turns over at midnight Sunday night, Wichita time.
do $$ begin
  if private.pinball_week('2026-11-29 23:59:00 America/Chicago') <> '2026-11-23' then raise exception 'Sunday 11:59 PM should still be last week'; end if;
  if private.pinball_week('2026-11-30 00:00:00 America/Chicago') <> '2026-11-30' then raise exception 'Monday midnight should start a new week'; end if;
end $$;
delete from public.pinball_scores;

-- Mini golf weekly boards: a finished hole counts this week and all time; last week's scores aren't on this week's board.
delete from public.golf_scores;
delete from public.golf_week_scores;
-- Last week Ana got a hole in one on hole 1: still her all-time best, but not this week's.
insert into public.golf_scores (member_id, hole, best, best_at, last_at)
  values ('11111111-1111-1111-1111-111111111111', 1, 1, now() - interval '9 days', now() - interval '9 days');
insert into public.golf_week_scores (member_id, week_start, hole, best, best_at)
  values ('11111111-1111-1111-1111-111111111111', private.wichita_week() - 7, 1, 1, now() - interval '9 days');
set role authenticated;
select set_config('request.jwt.claim.sub', '44444444-4444-4444-4444-444444444444', false);
do $$ declare r record; w record; begin
  select * into r from public.golf_post_score(1, 3);
  select * into w from public.golf_week_best(1);
  if r.best <> 3 or r.place <> 2 or w.week_best <> 3 or w.week_place <> 1 then raise exception 'golf week/all-time places wrong: % %', r, w; end if;
end $$;
reset role;
update public.golf_scores set last_at = now() - interval '1 minute' where member_id = '44444444-4444-4444-4444-444444444444';
set role authenticated;
do $$ declare r record; w record; begin
  -- A worse round keeps the week's best.
  select * into r from public.golf_post_score(1, 5);
  select * into w from public.golf_week_best(1);
  if w.week_best <> 3 or r.improved then raise exception 'worse round changed the week best: % %', r, w; end if;
end $$;
set role anon;
select set_config('request.jwt.claim.sub', '', false);
do $$ begin
  if (select count(*) from public.golf_leaderboard(1, 10, 'week')) <> 1 then raise exception 'golf weekly board should only have this week''s golfers'; end if;
  if (select count(*) from public.golf_leaderboard(1)) <> 2 then raise exception 'golf all-time board should have both golfers'; end if;
  if (select best from public.golf_leaderboard(1) where place = 1) <> 1 then raise exception 'golf all-time board order wrong'; end if;
  if (select best from public.golf_leaderboard(1, 10, 'week') where place = 1) <> 3 then raise exception 'golf weekly board score wrong'; end if;
end $$;
-- All 9 holes this week: only holes sunk this week count.
reset role;
insert into public.golf_week_scores (member_id, week_start, hole, best, best_at)
select '44444444-4444-4444-4444-444444444444', private.wichita_week(), h, 2, now() from generate_series(2, 9) h;
set role anon;
do $$ begin
  if (select total from public.golf_course_leaderboard(10, 'week') where place = 1) <> 19 then raise exception 'golf weekly round total wrong'; end if;
  if exists (select 1 from public.golf_course_leaderboard()) then raise exception 'all-time round board should be empty (nobody sank all 9)'; end if;
end $$;
reset role;
do $$ begin
  if private.wichita_week('2026-11-29 23:59:00 America/Chicago') <> '2026-11-23' then raise exception 'golf week should run to Sunday 11:59 PM'; end if;
end $$;
delete from public.golf_scores;
delete from public.golf_week_scores;

-- Announcements: everyone sees only a live one; only staff add them; links are https:// or an app page.
reset role;
insert into public.announcements (headline, starts_at, ends_at) values
  ('Live now', now() - interval '1 hour', now() + interval '1 day'),
  ('Later', now() + interval '1 day', now() + interval '2 days'),
  ('Over', now() - interval '2 days', now() - interval '1 day');
set role anon;
select set_config('request.jwt.claim.sub', '', false);
do $$ begin
  if (select count(*) from public.announcements) <> 1 then raise exception 'anon should see only the live announcement'; end if;
end $$;
set role authenticated;
select set_config('request.jwt.claim.sub', '44444444-4444-4444-4444-444444444444', false);
do $$ begin
  if (select count(*) from public.announcements) <> 1 then raise exception 'members should see only the live announcement'; end if;
  begin
    insert into public.announcements (headline, ends_at) values ('Not staff', now() + interval '1 day');
    raise exception 'a member could add an announcement';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;
update public.profiles set role = 'admin' where id = '33333333-3333-3333-3333-333333333333';
set role authenticated;
select set_config('request.jwt.claim.sub', '33333333-3333-3333-3333-333333333333', false);
do $$ begin
  if (select count(*) from public.announcements) <> 3 then raise exception 'staff should see every announcement'; end if;
  insert into public.announcements (headline, cta_label, cta_url, ends_at) values ('Staff', 'Play', '/play', now() + interval '1 day');
  begin
    insert into public.announcements (headline, cta_url, ends_at) values ('Bad link', 'javascript:alert(1)', now() + interval '1 day');
    raise exception 'a javascript: link was allowed';
  exception when check_violation then null;
  end;
end $$;
reset role;
update public.profiles set role = 'member' where id = '33333333-3333-3333-3333-333333333333';
delete from public.announcements;

-- Giveaway entries are reported to PostHog as they're earned; daily-question bumps send only the increase;
-- staff and test accounts aren't sent.
reset role;
insert into public.giveaways (id, title, prize, rules_url, starts_at, ends_at)
values ('aaaaaaaa-0000-0000-0000-0000000000f1', 'PostHog test', 'A prize', 'https://app.wichitalifeict.com/giveaway-rules', now() - interval '1 hour', now() + interval '1 day');
delete from net.requests;
insert into public.giveaway_entries (giveaway_id, user_id, kind, entries)
values ('aaaaaaaa-0000-0000-0000-0000000000f1', '44444444-4444-4444-4444-444444444444', 'daily_question', 1);
update public.giveaway_entries set entries = 3
where giveaway_id = 'aaaaaaaa-0000-0000-0000-0000000000f1' and user_id = '44444444-4444-4444-4444-444444444444' and kind = 'daily_question';
update public.giveaway_entries set entries = 3
where giveaway_id = 'aaaaaaaa-0000-0000-0000-0000000000f1' and user_id = '44444444-4444-4444-4444-444444444444' and kind = 'daily_question';
update public.profiles set test_account = true where id = '22222222-2222-2222-2222-222222222222';
insert into public.giveaway_entries (giveaway_id, user_id, kind, entries)
values ('aaaaaaaa-0000-0000-0000-0000000000f1', '22222222-2222-2222-2222-222222222222', 'daily_question', 2);
update public.profiles set test_account = false where id = '22222222-2222-2222-2222-222222222222';
do $$ begin
  if (select count(*) from net.requests where body->>'event' = 'giveaway_entries_earned'
      and body->'properties'->>'kind' = 'daily_question') <> 2 then raise exception 'expected 2 PostHog entry events (insert + one increase)'; end if;
  if (select sum((body->'properties'->>'entries')::int) from net.requests where body->>'event' = 'giveaway_entries_earned'
      and body->'properties'->>'kind' = 'daily_question') <> 3 then raise exception 'PostHog entry events should add up to 3'; end if;
  if exists (select 1 from net.requests where body->>'distinct_id' = '22222222-2222-2222-2222-222222222222') then
    raise exception 'test account entries were sent to PostHog'; end if;
end $$;
delete from public.giveaways where id = 'aaaaaaaa-0000-0000-0000-0000000000f1';
delete from net.requests;

-- Saved spots: your own restaurants and things to do, once each, invisible to everyone else
reset role;
insert into public.places (id, name, kind, status) values ('eeeeeeee-0000-0000-0000-0000000000a5', 'Saved Diner', 'restaurant', 'active');
set role authenticated;
select set_config('request.jwt.claim.sub', '11111111-1111-1111-1111-111111111111', false);
insert into public.saved_spots (place_id) values ('eeeeeeee-0000-0000-0000-0000000000a5');
insert into public.saved_spots (activity_id) values ('test-zoo');
do $$ declare n int; begin
  begin
    insert into public.saved_spots (place_id) values ('eeeeeeee-0000-0000-0000-0000000000a5');
    raise exception 'saved the same spot twice';
  exception when unique_violation then null; end;
  begin
    insert into public.saved_spots (place_id, activity_id) values ('eeeeeeee-0000-0000-0000-0000000000a5', 'test-zoo');
    raise exception 'saved a place and an activity in one row';
  exception when check_violation then null; end;
  begin
    insert into public.saved_spots (user_id, activity_id) values ('22222222-2222-2222-2222-222222222222', 'test-zoo');
    raise exception 'saved a spot for someone else';
  exception when insufficient_privilege then null; end;
  select count(*) into n from public.saved_spots;
  if n <> 2 then raise exception 'own saved spots: % rows', n; end if;
end $$;
select set_config('request.jwt.claim.sub', '22222222-2222-2222-2222-222222222222', false);
do $$ declare n int; begin
  select count(*) into n from public.saved_spots;
  if n <> 0 then raise exception 'saw someone else''s saved spots'; end if;
  delete from public.saved_spots;
end $$;
set role anon;
select set_config('request.jwt.claim.sub', '', false);
do $$ declare n int; begin
  select count(*) into n from public.saved_spots;
  if n <> 0 then raise exception 'anon read saved spots'; end if;
exception when insufficient_privilege then null; end $$;
reset role;
do $$ declare n int; begin
  select count(*) into n from public.saved_spots where user_id = '11111111-1111-1111-1111-111111111111';
  if n <> 2 then raise exception 'someone else deleted saved spots'; end if;
end $$;

-- Business reports: app numbers and database numbers land on the right business; staff only, plus
-- a private link per report; a rebuild without the app numbers keeps them
reset role;
insert into public.places (id, name, kind, status) values ('eeeeeeee-0000-0000-0000-0000000000b5', 'Report Diner', 'restaurant', 'active');
insert into public.events (id, source, source_id, title, venue, starts_at) values
  ('cccccccc-0000-0000-0000-0000000000b5', 'manual', 'report-test', 'Report Night', 'The Report Hall', now());
insert into public.weekly_specials (id, kind, title, venue, days, starts) values
  ('dddddddd-0000-0000-0000-0000000000b5', 'trivia', 'Report Trivia', 'Report Hall', '{2}', '19:00');
insert into public.giveaways (id, title, prize, rules_url, starts_at, ends_at) values
  ('aaaaaaaa-0000-0000-0000-0000000000b5', 'Win at Report Diner', '$20 Report Diner gift card', 'https://example.com/rules', now() - interval '1 hour', now() + interval '1 day');
insert into public.giveaway_entries (giveaway_id, user_id, kind, entries) values
  ('aaaaaaaa-0000-0000-0000-0000000000b5', '11111111-1111-1111-1111-111111111111', 'referral', 3);
insert into public.saved_spots (user_id, place_id) values ('22222222-2222-2222-2222-222222222222', 'eeeeeeee-0000-0000-0000-0000000000b5');
insert into public.plan_items (plan_id, kind, ref_id) values ('bbbbbbbb-0000-0000-0000-0000000000c1', 'place', 'eeeeeeee-0000-0000-0000-0000000000b5');
update public.profiles set role = 'admin' where id = '33333333-3333-3333-3333-333333333333';
do $$ declare n int; m jsonb; mo date := date_trunc('month', now() at time zone 'America/Chicago')::date; begin
  if private.giveaway_business(null, null, '$25 Doc Green''s gift card') <> 'Doc Green''s' then raise exception 'prize name not read'; end if;
  if private.biz_key('The Report Hall') <> private.biz_key('Report Hall') then raise exception 'biz_key mismatch'; end if;
  n := public.build_business_reports(mo, '[
    {"ev": "event_impression", "ref": "cccccccc-0000-0000-0000-0000000000b5", "n": 100, "people": 40},
    {"ev": "event_clicked", "ref": "cccccccc-0000-0000-0000-0000000000b5", "n": 10, "people": 8},
    {"ev": "special_impression", "ref": "dddddddd-0000-0000-0000-0000000000b5", "n": 50, "people": 30},
    {"ev": "weekly_opened", "ref": "dddddddd-0000-0000-0000-0000000000b5", "action": "directions", "n": 5, "people": 5},
    {"ev": "eat_picked", "ref": "eeeeeeee-0000-0000-0000-0000000000b5", "n": 20, "people": 15},
    {"ev": "eat_opened", "ref": "eeeeeeee-0000-0000-0000-0000000000b5", "action": "website", "n": 3, "people": 3},
    {"ev": "giveaway_viewed", "ref": "aaaaaaaa-0000-0000-0000-0000000000b5", "n": 200, "people": 90},
    {"ev": "sponsor_impression", "ref": "Report Diner", "n": 7, "people": 7},
    {"ev": "event_impression", "ref": "not-a-uuid", "n": 5, "people": 5}
  ]'::jsonb);
  if n < 2 then raise exception 'reports written: %', n; end if;
  select metrics into m from public.business_reports where month = mo and biz_key = 'reporthall';
  if (m->>'views')::int <> 150 or (m->>'taps')::int <> 15 or (m->>'directions')::int <> 5 or (m->>'opened')::int <> 10
    or (m->>'reach')::int <> 40 or jsonb_array_length(m->'items') <> 2 then raise exception 'Report Hall wrong: %', m; end if;
  select metrics into m from public.business_reports where month = mo and biz_key = 'reportdiner';
  if (m->>'views')::int <> 227 or (m->>'website')::int <> 3 or (m->>'saves')::int <> 1 or (m->>'plan_adds')::int <> 1
    or (m->>'entrants')::int <> 1 or (m->>'entries')::int <> 3 or (m->>'reach')::int <> 90 then raise exception 'Report Diner wrong: %', m; end if;
  -- without the app numbers: the reports keep them
  perform public.build_business_reports(mo, null);
  select metrics into m from public.business_reports where month = mo and biz_key = 'reporthall';
  if (m->>'views')::int <> 150 then raise exception 'rebuild without app numbers wiped them: %', m; end if;
  -- the private link, and nothing for a made-up or short code
  if public.get_business_report((select share_code from public.business_reports where month = mo and biz_key = 'reportdiner')) ->> 'business' <> 'Report Diner'
    then raise exception 'report link broken'; end if;
  if public.get_business_report('short') is not null or public.get_business_report(repeat('x', 32)) is not null
    then raise exception 'report found without its link'; end if;
end $$;
set role authenticated;
select set_config('request.jwt.claim.sub', '22222222-2222-2222-2222-222222222222', false);
do $$ declare n int; begin
  select count(*) into n from public.business_reports;
  if n <> 0 then raise exception 'members can read business reports'; end if;
  begin
    perform public.build_business_reports(current_date, '[]'::jsonb);
    raise exception 'members can build business reports';
  exception when insufficient_privilege then null; end;
end $$;
select set_config('request.jwt.claim.sub', '33333333-3333-3333-3333-333333333333', false);
do $$ declare n int; begin
  select count(*) into n from public.business_reports where biz_key in ('reporthall', 'reportdiner');
  if n <> 2 then raise exception 'staff can''t read business reports'; end if;
end $$;
reset role;
delete from net.requests;

-- Map: listings get pins from looked-up addresses or a same-name restaurant; the lookup list is
-- service-only and the pins table is hidden
reset role;
update public.places set lat = 37.69, lng = -97.33 where id = 'eeeeeeee-0000-0000-0000-0000000000b5';
insert into public.events (id, source, source_id, title, venue, address, starts_at) values
  ('cccccccc-0000-0000-0000-0000000000d5', 'manual', 'map-test', 'Map Show', 'Somewhere New', '100 Map St, Wichita, KS', now() + interval '2 hours'),
  ('cccccccc-0000-0000-0000-0000000000d6', 'manual', 'map-test-2', 'Diner Night', 'Report Diner', null, now() + interval '3 hours');
do $$ declare n int; m jsonb; begin
  select count(*) into n from public.addresses_to_geocode(500) a where a.address = '100 Map St, Wichita, KS';
  if n <> 1 then raise exception 'new address not queued for a pin'; end if;
  insert into public.geocodes (address_key, address, lat, lng) values (private.address_key('100 Map St, Wichita, KS'), '100 Map St, Wichita, KS', 37.7, -97.3);
  select count(*) into n from public.addresses_to_geocode(500) a where a.address = '100 Map St, Wichita, KS';
  if n <> 0 then raise exception 'address queued again after its pin was found'; end if;
  m := public.map_items();
  if not (m->'items') @? '$[*] ? (@.title == "Map Show" && @.lat == 37.7)' then raise exception 'event pin from its address missing'; end if;
  if not (m->'items') @? '$[*] ? (@.title == "Diner Night" && @.lat == 37.69)' then raise exception 'event pin from a same-name restaurant missing'; end if;
end $$;
set role anon;
select set_config('request.jwt.claim.sub', '', false);
do $$ declare n int; begin
  if jsonb_typeof(public.map_items()->'items') <> 'array' then raise exception 'map not public'; end if;
  begin
    perform 1 from public.addresses_to_geocode(1);
    raise exception 'anon can list addresses to look up';
  exception when insufficient_privilege then null; end;
  begin
    select count(*) into n from public.geocodes;
    if n > 0 then raise exception 'anon can read the pins table'; end if;
  exception when insufficient_privilege then null; end;
end $$;
reset role;

-- Holiday lights: on the map with their pin while in season, off after it; only staff can change them
insert into public.holiday_lights (id, name, area, address, show_from, show_until, active, lat, lng) values
  ('test-lights-on', 'Test Lights', 'wichita', '200 Lights Ln, Wichita, KS', current_date - 1, current_date + 1, true, null, null),
  ('test-lights-over', 'Old Lights', 'wichita', '201 Lights Ln, Wichita, KS', current_date - 30, current_date - 2, true, null, null),
  ('test-lights-hidden', 'Hidden Lights', 'nearby', '202 Lights Ln, Wichita, KS', current_date - 1, current_date + 5, false, 37.7, -97.3),
  ('test-lights-pinned', 'Pinned Lights', 'shows', 'Somewhere with no street, KS', current_date - 1, current_date + 5, true, 37.65, -97.25);
do $$ declare n int; m jsonb; begin
  select count(*) into n from public.addresses_to_geocode(500) a where a.address = '200 Lights Ln, Wichita, KS';
  if n <> 1 then raise exception 'lights address not queued for a pin'; end if;
  select count(*) into n from public.addresses_to_geocode(500) a where a.address in ('201 Lights Ln, Wichita, KS', 'Somewhere with no street, KS');
  if n <> 0 then raise exception 'lights queued after their season or with a pin of their own'; end if;
  insert into public.geocodes (address_key, address, lat, lng) values
    (private.address_key('200 Lights Ln, Wichita, KS'), '200 Lights Ln, Wichita, KS', 37.71, -97.31),
    (private.address_key('201 Lights Ln, Wichita, KS'), '201 Lights Ln, Wichita, KS', 37.72, -97.32);
  m := public.map_items();
  if not (m->'items') @? '$[*] ? (@.kind == "lights" && @.title == "Test Lights" && @.lat == 37.71 && @.area == "wichita")' then raise exception 'lights pin missing'; end if;
  if not (m->'items') @? '$[*] ? (@.title == "Pinned Lights" && @.lat == 37.65)' then raise exception 'lights with their own pin missing'; end if;
  if (m->'items') @? '$[*] ? (@.title == "Old Lights")' then raise exception 'lights shown after their season'; end if;
  if (m->'items') @? '$[*] ? (@.title == "Hidden Lights")' then raise exception 'hidden lights shown'; end if;
end $$;
set role authenticated;
select set_config('request.jwt.claim.sub', '22222222-2222-2222-2222-222222222222', false);
do $$ declare n int; begin
  update public.holiday_lights set name = 'My Lights' where id = 'test-lights-on';
  get diagnostics n = row_count;
  if n > 0 then raise exception 'member edited holiday lights'; end if;
  begin
    insert into public.holiday_lights (name, area, address, show_until) values ('My House', 'wichita', '1 My St, Wichita, KS', current_date);
    raise exception 'member added holiday lights';
  exception when insufficient_privilege then null; end;
end $$;
set role anon;
select set_config('request.jwt.claim.sub', '', false);
do $$ declare n int; begin
  select count(*) into n from public.holiday_lights where id = 'test-lights-on';
  if n <> 1 then raise exception 'visitors cannot see holiday lights'; end if;
  select count(*) into n from public.holiday_lights where id = 'test-lights-hidden';
  if n > 0 then raise exception 'visitors see hidden holiday lights'; end if;
end $$;
reset role;

-- Holiday pop-up bars: on the map with their bar and dates while open, off after; only staff change them
insert into public.popup_bars (id, name, venue, address, dates, show_from, show_until, active, lat, lng) values
  ('test-bar-on', 'Test Pop-Up', 'Test Tavern', '300 Bar St, Wichita, KS', 'Through Dec. 31', current_date - 1, current_date + 1, true, null, null),
  ('test-bar-over', 'Old Pop-Up', 'Old Tavern', '301 Bar St, Wichita, KS', '', current_date - 30, current_date - 2, true, 37.6, -97.3),
  ('test-bar-soon', 'Soon Pop-Up', 'Soon Tavern', '302 Bar St, Wichita, KS', '', current_date + 3, current_date + 9, true, 37.6, -97.3),
  ('test-bar-hidden', 'Hidden Pop-Up', 'Hidden Tavern', '303 Bar St, Wichita, KS', '', current_date - 1, current_date + 5, false, 37.7, -97.3);
do $$ declare n int; m jsonb; begin
  select count(*) into n from public.addresses_to_geocode(500) a where a.address = '300 Bar St, Wichita, KS';
  if n <> 1 then raise exception 'pop-up bar address not queued for a pin'; end if;
  insert into public.geocodes (address_key, address, lat, lng) values
    (private.address_key('300 Bar St, Wichita, KS'), '300 Bar St, Wichita, KS', 37.73, -97.33);
  m := public.map_items();
  if not (m->'items') @? '$[*] ? (@.kind == "popup" && @.title == "Test Pop-Up" && @.venue == "Test Tavern" && @.lat == 37.73 && @.dates == "Through Dec. 31")'
    then raise exception 'pop-up bar pin missing'; end if;
  if (m->'items') @? '$[*] ? (@.title == "Old Pop-Up" || @.title == "Soon Pop-Up")' then raise exception 'pop-up bar shown out of season'; end if;
  if (m->'items') @? '$[*] ? (@.title == "Hidden Pop-Up")' then raise exception 'hidden pop-up bar shown'; end if;
end $$;
set role authenticated;
select set_config('request.jwt.claim.sub', '22222222-2222-2222-2222-222222222222', false);
do $$ declare n int; begin
  update public.popup_bars set name = 'My Bar' where id = 'test-bar-on';
  get diagnostics n = row_count;
  if n > 0 then raise exception 'member edited a pop-up bar'; end if;
  begin
    insert into public.popup_bars (name, venue, address, show_until) values ('My Bar', 'My Place', '1 My St, Wichita, KS', current_date);
    raise exception 'member added a pop-up bar';
  exception when insufficient_privilege then null; end;
end $$;
set role anon;
select set_config('request.jwt.claim.sub', '', false);
do $$ declare n int; begin
  select count(*) into n from public.popup_bars where id = 'test-bar-on';
  if n <> 1 then raise exception 'visitors cannot see pop-up bars'; end if;
  select count(*) into n from public.popup_bars where id = 'test-bar-hidden';
  if n > 0 then raise exception 'visitors see hidden pop-up bars'; end if;
end $$;
reset role;

-- A guide's map: its spots with pins, in order (address pins, a spot's own lat/lng); its addresses get
-- looked up; nothing for a hidden or website guide; anyone can read it
insert into public.guides (slug, title, url, source, active, archived, sections) values
  ('test-map-guide', 'Test Map Guide', 'https://app.wichitalifeict.com/guide/test-map-guide', 'app', true, false,
   '[{"title": "First", "items": [{"name": "Pinned Spot", "note": "Good", "address": "400 Guide St, Wichita, KS", "url": "https://example.com/a"},
       {"name": "No Address", "note": "Online only"}]},
     {"title": "Second", "items": [{"name": "Own Pin", "address": "Somewhere odd, KS", "lat": 37.61, "lng": -97.41},
       {"name": "Not Yet Pinned", "address": "401 Guide St, Wichita, KS"}]}]'::jsonb),
  ('test-map-hidden', 'Hidden Guide', 'https://app.wichitalifeict.com/guide/test-map-hidden', 'app', false, false,
   '[{"title": "S", "items": [{"name": "Hidden Spot", "address": "400 Guide St, Wichita, KS"}]}]'::jsonb),
  ('test-map-site', 'Site Guide', 'https://www.wichitalifeict.com/x', 'site', true, false,
   '[{"title": "S", "items": [{"name": "Site Spot", "address": "400 Guide St, Wichita, KS"}]}]'::jsonb);
do $$ declare n int; begin
  select count(*) into n from public.addresses_to_geocode(500) a where a.address in ('400 Guide St, Wichita, KS', '401 Guide St, Wichita, KS');
  if n <> 2 then raise exception 'guide addresses not queued for pins (%)', n; end if;
  select count(*) into n from public.addresses_to_geocode(500) a where a.address = 'Somewhere odd, KS';
  if n <> 0 then raise exception 'guide spot with its own pin queued'; end if;
  insert into public.geocodes (address_key, address, lat, lng) values
    (private.address_key('400 Guide St, Wichita, KS'), '400 Guide St, Wichita, KS', 37.74, -97.34);
end $$;
set role anon;
do $$ declare m jsonb; begin
  m := public.guide_map('test-map-guide');
  if m->>'title' <> 'Test Map Guide' then raise exception 'guide map title wrong: %', m; end if;
  if jsonb_array_length(m->'items') <> 2 then raise exception 'guide map should have 2 pinned spots: %', m; end if;
  if m->'items'->0->>'name' <> 'Pinned Spot' or (m->'items'->0->>'lat')::float8 <> 37.74 or m->'items'->0->>'section' <> 'First'
    or m->'items'->0->>'url' <> 'https://example.com/a' then raise exception 'guide map first spot wrong: %', m; end if;
  if m->'items'->1->>'name' <> 'Own Pin' or (m->'items'->1->>'lng')::float8 <> -97.41 then raise exception 'guide map own pin wrong: %', m; end if;
  if jsonb_array_length(public.guide_map('test-map-hidden')->'items') <> 0 then raise exception 'hidden guide on a map'; end if;
  if jsonb_array_length(public.guide_map('test-map-site')->'items') <> 0 then raise exception 'website guide on a map'; end if;
  if jsonb_array_length(public.guide_map('no-such-guide')->'items') <> 0 then raise exception 'missing guide map not empty'; end if;
end $$;
reset role;

-- The map's Cocktails tab is the cocktail bars guide: its pinned spots, with their section as the area,
-- note and link; spots without a pin left off; nothing while the guide is down.
insert into public.guides (slug, title, url, source, active, archived, sections) values
  ('cocktail-bars', 'Test Cocktails', 'https://app.wichitalifeict.com/guide/cocktail-bars', 'app', true, false,
   '[{"title": "Old Town", "items": [{"name": "Test Speakeasy", "note": "Hidden door", "address": "400 Guide St, Wichita, KS", "url": "https://example.com/bar"},
       {"name": "Unpinned Bar", "address": "999 Nowhere St, Wichita, KS"}]},
     {"title": "Delano", "items": [{"name": "Own Pin Bar", "lat": 37.68, "lng": -97.35}]}]'::jsonb);
set role anon;
do $$ declare m jsonb; begin
  m := public.map_items();
  if not (m->'items') @? '$[*] ? (@.kind == "cocktail" && @.title == "Test Speakeasy" && @.section == "Old Town" && @.blurb == "Hidden door" && @.website == "https://example.com/bar" && @.lat == 37.74)'
    then raise exception 'cocktail bar missing from the map: %', m->'items'; end if;
  if not (m->'items') @? '$[*] ? (@.kind == "cocktail" && @.title == "Own Pin Bar" && @.section == "Delano" && @.lng == -97.35)'
    then raise exception 'cocktail bar with its own pin missing'; end if;
  if (m->'items') @? '$[*] ? (@.title == "Unpinned Bar")' then raise exception 'unpinned cocktail bar on the map'; end if;
end $$;
reset role;
update public.guides set active = false where slug = 'cocktail-bars';
set role anon;
do $$ begin
  if (public.map_items()->'items') @? '$[*] ? (@.kind == "cocktail")' then raise exception 'cocktail bars shown while the guide is down'; end if;
end $$;
reset role;
delete from public.guides where slug = 'cocktail-bars';

-- Seasonal guides come off the list the night after their last day; their pages stay up. Undated guides,
-- and ones still running, are left alone. The nightly job runs it.
insert into public.guides (slug, title, url, source, active, archived, show_until) values
  ('test-over', 'Over', 'https://app.wichitalifeict.com/guide/test-over', 'app', true, false, date '2020-01-01'),
  ('test-running', 'Running', 'https://app.wichitalifeict.com/guide/test-running', 'app', true, false, date '2099-01-01'),
  ('test-undated', 'Undated', 'https://app.wichitalifeict.com/guide/test-undated', 'app', true, false, null);
do $$ declare n integer; begin
  n := private.archive_past_guides();
  if n <> 1 then raise exception 'archived % guides, expected 1', n; end if;
  if not (select archived and active from public.guides where slug = 'test-over') then raise exception 'past guide not archived, or taken down'; end if;
  if (select bool_or(archived) from public.guides where slug in ('test-running', 'test-undated')) then raise exception 'current guide archived'; end if;
  if private.archive_past_guides() <> 0 then raise exception 'archived the same guide twice'; end if;
  if not exists (select 1 from cron.job where jobname = 'archive-past-guides' and command like '%archive_past_guides%') then raise exception 'nightly guide job missing'; end if;
end $$;
set role anon;
do $$ begin
  begin perform private.archive_past_guides(); raise exception 'anon could archive guides';
  exception when insufficient_privilege then null; end;
end $$;
reset role;
delete from public.guides where slug in ('test-over', 'test-running', 'test-undated');

-- The newsletter invite: members see only their own newsletter status, can't write it (the function does),
-- and "Not now" dismisses only their own card.
insert into public.newsletter_status (user_id, status) values
  ('11111111-1111-1111-1111-111111111111', 'none'), ('22222222-2222-2222-2222-222222222222', 'none');
set role authenticated;
select set_config('request.jwt.claim.sub', '11111111-1111-1111-1111-111111111111', false);
do $$ begin
  if (select count(*) from public.newsletter_status) <> 1 then raise exception 'member saw someone else''s newsletter status'; end if;
  begin
    insert into public.newsletter_status (user_id, status) values ('33333333-3333-3333-3333-333333333333', 'active');
    raise exception 'member wrote a newsletter status';
  exception when insufficient_privilege then null; end;
  update public.newsletter_status set status = 'active';
  perform public.dismiss_newsletter_invite();
end $$;
reset role;
do $$ begin
  if (select status from public.newsletter_status where user_id = '11111111-1111-1111-1111-111111111111') <> 'none'
    then raise exception 'member changed their own newsletter status'; end if;
  if (select dismissed_at is null from public.newsletter_status where user_id = '11111111-1111-1111-1111-111111111111')
    then raise exception 'Not now didn''t dismiss the invite'; end if;
  if (select dismissed_at is not null from public.newsletter_status where user_id = '22222222-2222-2222-2222-222222222222')
    then raise exception 'Not now dismissed someone else''s invite'; end if;
end $$;
set role anon;
do $$ begin
  if exists (select 1 from public.newsletter_status) then raise exception 'anon saw newsletter statuses'; end if;
  begin perform public.dismiss_newsletter_invite(); raise exception 'anon could dismiss';
  exception when insufficient_privilege then null; end;
end $$;
reset role;
delete from public.newsletter_status;

-- Comments and likes on your post notify you: bundled, at most hourly for comments and daily for likes;
-- your own don't count, nor people you blocked; nothing in quiet hours; the switch turns it off.
-- (Fixed 2030 times so the clock doesn't matter; noon in Wichita is 18:00 UTC in January.)
delete from net.requests;
-- An earlier test left 2222 blocking 3333.
delete from public.blocks where blocker_id = '22222222-2222-2222-2222-222222222222';
-- Posts left by earlier tests count as already notified, so only this test's post is counted (when each statement
-- commits on its own, their replies come after the post and would otherwise notify too).
insert into private.post_activity_sent (thread_id, kind, sent_at)
  select t.id, k, '2031-01-01+00' from public.threads t, unnest(array['comments', 'likes']) k
  on conflict (thread_id, kind) do update set sent_at = excluded.sent_at;
insert into public.threads (id, author_id, category, title, status, created_at)
  values ('dddddddd-0000-0000-0000-0000000000a1', '22222222-2222-2222-2222-222222222222', 'ask', 'Best tacos in town?', 'approved', '2030-01-15 16:00+00');
insert into public.replies (thread_id, author_id, body, status, created_at) values
  ('dddddddd-0000-0000-0000-0000000000a1', '33333333-3333-3333-3333-333333333333', 'Count me in', 'approved', '2030-01-15 17:00+00'),
  ('dddddddd-0000-0000-0000-0000000000a1', '22222222-2222-2222-2222-222222222222', 'My own reply', 'approved', '2030-01-15 17:01+00');
do $$ declare b jsonb; begin
  perform private.queue_post_activity('2030-01-15 17:10+00');
  if (select count(*) from net.requests where url like '%/post-activity') <> 1 then raise exception 'first comment did not notify once'; end if;
  select body into b from net.requests where url like '%/post-activity' order by id desc limit 1;
  if b->>'kind' <> 'comments' or (b->>'count')::int <> 1 or b->>'to' <> '22222222-2222-2222-2222-222222222222'
    or b->>'from' <> '33333333-3333-3333-3333-333333333333' or b->>'snippet' <> 'Count me in' then
    raise exception 'comment push wrong: %', b; end if;
end $$;
insert into public.replies (thread_id, author_id, body, status, created_at) values
  ('dddddddd-0000-0000-0000-0000000000a1', '33333333-3333-3333-3333-333333333333', 'Also this', 'approved', '2030-01-15 17:20+00'),
  ('dddddddd-0000-0000-0000-0000000000a1', '11111111-1111-1111-1111-111111111111', 'And me', 'approved', '2030-01-15 17:30+00');
do $$ declare b jsonb; begin
  perform private.queue_post_activity('2030-01-15 17:40+00');
  if (select count(*) from net.requests where url like '%/post-activity') <> 1 then raise exception 'comments notified twice in an hour'; end if;
  perform private.queue_post_activity('2030-01-15 18:15+00');
  select body into b from net.requests where url like '%/post-activity' order by id desc limit 1;
  if (select count(*) from net.requests where url like '%/post-activity') <> 2 or (b->>'count')::int <> 2
    or b->>'from' <> '11111111-1111-1111-1111-111111111111' then raise exception 'comments not bundled after an hour: %', b; end if;
end $$;
insert into public.thread_likes (thread_id, user_id, created_at) values
  ('dddddddd-0000-0000-0000-0000000000a1', '33333333-3333-3333-3333-333333333333', '2030-01-15 18:20+00'),
  ('dddddddd-0000-0000-0000-0000000000a1', '11111111-1111-1111-1111-111111111111', '2030-01-15 18:25+00'),
  ('dddddddd-0000-0000-0000-0000000000a1', '22222222-2222-2222-2222-222222222222', '2030-01-15 18:26+00');
do $$ declare b jsonb; begin
  perform private.queue_post_activity('2030-01-15 18:30+00');
  select body into b from net.requests where url like '%/post-activity' order by id desc limit 1;
  if (select count(*) from net.requests where url like '%/post-activity') <> 3 or b->>'kind' <> 'likes'
    or (b->>'count')::int <> 2 then raise exception 'likes not bundled (own like counted?): %', b; end if;
end $$;
delete from public.thread_likes where thread_id = 'dddddddd-0000-0000-0000-0000000000a1' and user_id = '33333333-3333-3333-3333-333333333333';
insert into public.thread_likes (thread_id, user_id, created_at)
  values ('dddddddd-0000-0000-0000-0000000000a1', '33333333-3333-3333-3333-333333333333', '2030-01-15 19:00+00');
insert into public.replies (thread_id, author_id, body, status, created_at)
  values ('dddddddd-0000-0000-0000-0000000000a1', '33333333-3333-3333-3333-333333333333', 'Late night', 'approved', '2030-01-16 04:00+00');
do $$ begin
  perform private.queue_post_activity('2030-01-15 19:10+00');
  if (select count(*) from net.requests where url like '%/post-activity') <> 3 then raise exception 'likes notified twice in a day'; end if;
  perform private.queue_post_activity('2030-01-16 04:05+00');
  if (select count(*) from net.requests where url like '%/post-activity') <> 3 then raise exception 'pushed in quiet hours'; end if;
  perform private.queue_post_activity('2030-01-16 14:05+00');
  if (select count(*) from net.requests where url like '%/post-activity' and body->>'kind' = 'comments') <> 3
    then raise exception 'overnight comment not sent in the morning'; end if;
end $$;
update public.notification_prefs set posts = false where user_id = '22222222-2222-2222-2222-222222222222';
insert into public.replies (thread_id, author_id, body, status, created_at)
  values ('dddddddd-0000-0000-0000-0000000000a1', '33333333-3333-3333-3333-333333333333', 'Switched off', 'approved', '2030-01-16 15:30+00');
do $$ begin
  perform private.queue_post_activity('2030-01-16 15:35+00');
  if (select count(*) from net.requests where url like '%/post-activity' and body->>'kind' = 'comments') <> 3
    then raise exception 'pushed with the switch off'; end if;
end $$;
update public.notification_prefs set posts = true where user_id = '22222222-2222-2222-2222-222222222222';
insert into public.blocks (blocker_id, blocked_id) values ('22222222-2222-2222-2222-222222222222', '11111111-1111-1111-1111-111111111111');
insert into public.replies (thread_id, author_id, body, status, created_at)
  values ('dddddddd-0000-0000-0000-0000000000a1', '11111111-1111-1111-1111-111111111111', 'Blocked person', 'approved', '2030-01-16 17:00+00');
do $$ begin
  perform private.queue_post_activity('2030-01-16 17:05+00');
  if (select count(*) from net.requests where url like '%/post-activity' and body->>'kind' = 'comments') <> 3
    then raise exception 'blocked person''s comment notified'; end if;
end $$;
delete from public.blocks where blocker_id = '22222222-2222-2222-2222-222222222222' and blocked_id = '11111111-1111-1111-1111-111111111111';
-- Members can turn it off themselves, and can't run the job
set role authenticated;
select set_config('request.jwt.claim.sub', '22222222-2222-2222-2222-222222222222', false);
update public.notification_prefs set posts = false where user_id = '22222222-2222-2222-2222-222222222222';
do $$ begin
  if (select posts from public.notification_prefs where user_id = '22222222-2222-2222-2222-222222222222') then
    raise exception 'member could not turn post notifications off'; end if;
  begin
    perform private.queue_post_activity();
    raise exception 'member ran the post activity job';
  exception when insufficient_privilege then null; end;
end $$;
reset role;

-- Seneca Street Liquor scores: only from a started round, only scores that fit the level, board readable by anyone
set role authenticated;
select set_config('request.jwt.claim.sub', '11111111-1111-1111-1111-111111111111', false);
do $$ declare r record; begin
  begin
    perform public.seneca_post_score(100, 1);
    raise exception 'score posted without starting a round';
  exception when invalid_parameter_value then null; end;
  perform public.seneca_start();
  begin
    perform public.seneca_post_score(900, 1);
    raise exception 'a score too big for level 1 was posted';
  exception when invalid_parameter_value then null; end;
  perform public.seneca_start();
  begin
    perform public.seneca_post_score(600, 2);
    raise exception 'level 2 was posted seconds after starting';
  exception when invalid_parameter_value then null; end;
  perform public.seneca_start();
  select * into r from public.seneca_post_score(250, 1);
  if r.week_best <> 250 or r.week_place <> 1 or not r.new_all_best then raise exception 'score not saved: %', r; end if;
  -- A second post needs a new round.
  begin
    perform public.seneca_post_score(260, 1);
    raise exception 'one round posted twice';
  exception when invalid_parameter_value then null; end;
  -- Scores are only read through the board, which shows names, not member ids.
  if exists (select 1 from public.seneca_scores) then raise exception 'members can read the scores table directly'; end if;
end $$;
reset role;
set role anon;
select set_config('request.jwt.claim.sub', '', false);
do $$ begin
  if (select count(*) from public.seneca_leaderboard('week', 10) where score = 250 and level = 1 and name = 'Ana') <> 1 then
    raise exception 'board doesn''t show the score to visitors'; end if;
  begin
    perform public.seneca_start();
    raise exception 'a visitor started a scored round';
  exception when insufficient_privilege then null; end;
end $$;
reset role;

-- Business directory (private beta): hidden from the public, and from members who aren't beta testers, until
-- directory_settings.live; members can't make themselves testers; directory-only businesses never show in Explore.
reset role;
insert into public.places (id, name, kind, status, source, lat, lng, address) values
  ('dddddddd-0000-0000-0000-000000000001', 'Test Boutique', 'business', 'listed', 'staff', 37.6890, -97.3280, null),
  ('dddddddd-0000-0000-0000-000000000002', 'Test Boutique', 'business', 'listed', 'staff', 37.7140, -97.1360, '100 Main St, Andover'),
  ('dddddddd-0000-0000-0000-000000000003', 'Far East Shop', 'business', 'listed', 'staff', 37.6900, -97.2100, null),
  ('dddddddd-0000-0000-0000-000000000004', 'Test Café', 'cafe', 'active', 'staff', 37.6850, -97.3500, '900 W Douglas Ave, Wichita'),
  ('dddddddd-0000-0000-0000-000000000005', 'Harry St Shop', 'business', 'listed', 'staff', 37.6600, -97.4000, '3000 W Harry St, Wichita, KS 67213'),
  ('dddddddd-0000-0000-0000-000000000006', 'No Pin Shop', 'business', 'listed', 'staff', null, null, '1 Somewhere St, Wichita, KS 67213'),
  ('dddddddd-0000-0000-0000-000000000007', 'Maize Rd Shop', 'business', 'listed', 'staff', 37.7230, -97.4620, '2835 N Maize Rd, Wichita, KS 67205'),
  ('dddddddd-0000-0000-0000-000000000008', 'The Twin Spot', 'business', 'listed', 'staff', 37.7000, -97.2500, null),
  ('dddddddd-0000-0000-0000-000000000009', 'Twin Spot', 'business', 'listed', 'osm', 37.7002, -97.2501, null),
  ('dddddddd-0000-0000-0000-000000000010', 'Douglas Bistro', 'business', 'listed', 'staff', 37.6862, -97.3273, '904 E Douglas Ave, Wichita, KS 67202');
do $$ begin
  if (select n.slug from public.places p join public.neighborhoods n on n.id = p.neighborhood_id where p.id = 'dddddddd-0000-0000-0000-000000000001') <> 'old-town'
    then raise exception 'pin in Old Town not assigned to Old Town'; end if;
  if (select n.slug from public.places p join public.neighborhoods n on n.id = p.neighborhood_id where p.id = 'dddddddd-0000-0000-0000-000000000002') <> 'andover'
    then raise exception 'Andover address not assigned to Andover'; end if;
  if (select n.slug from public.places p join public.neighborhoods n on n.id = p.neighborhood_id where p.id = 'dddddddd-0000-0000-0000-000000000003') <> 'east-wichita'
    then raise exception 'east-side pin not in East Wichita'; end if;
  if (select n.slug from public.places p join public.neighborhoods n on n.id = p.neighborhood_id where p.id = 'dddddddd-0000-0000-0000-000000000007') <> 'west-wichita'
    then raise exception 'a Maize Rd address in Wichita went to the town of Maize'; end if;
  if (select n.slug from public.places p join public.neighborhoods n on n.id = p.neighborhood_id where p.id = 'dddddddd-0000-0000-0000-000000000010') <> 'old-town'
    then raise exception 'Douglas Ave in Old Town not assigned to Old Town'; end if;
  if not (select directory_visible from public.places where id = 'dddddddd-0000-0000-0000-000000000008')
    or (select directory_visible from public.places where id = 'dddddddd-0000-0000-0000-000000000009')
    then raise exception 'an imported second copy of a place shows in the directory'; end if;
  -- A district's ZIP only places businesses without a pin (67213 reaches far beyond Delano).
  if (select n.slug from public.places p join public.neighborhoods n on n.id = p.neighborhood_id where p.id = 'dddddddd-0000-0000-0000-000000000005') <> 'west-wichita'
    then raise exception 'pin outside Delano went to Delano by ZIP'; end if;
  if (select n.slug from public.places p join public.neighborhoods n on n.id = p.neighborhood_id where p.id = 'dddddddd-0000-0000-0000-000000000006') <> 'delano'
    then raise exception 'unpinned 67213 address not placed in Delano'; end if;
  if (select slug from public.places where id = 'dddddddd-0000-0000-0000-000000000001') <> 'test-boutique'
    or (select slug from public.places where id = 'dddddddd-0000-0000-0000-000000000002') <> 'test-boutique-andover'
    then raise exception 'second location of a name didn''t get its neighborhood in its slug'; end if;
  if (select c.slug from public.places p join public.directory_categories c on c.id = p.directory_category_id where p.id = 'dddddddd-0000-0000-0000-000000000004') <> 'coffee-shops'
    then raise exception 'new café not filed under Coffee Shops'; end if;
end $$;
-- Featured only when claimed + a featured plan + paid or comped; staff can force it either way.
update public.places set claim_status = 'claimed', plan = 'featured_monthly', payment_status = 'comped'
  where id = 'dddddddd-0000-0000-0000-000000000001';
do $$ begin
  if not (select is_featured from public.places where id = 'dddddddd-0000-0000-0000-000000000001') then raise exception 'comped Featured listing not featured'; end if;
end $$;
update public.places set featured_override = false where id = 'dddddddd-0000-0000-0000-000000000001';
do $$ begin
  if (select is_featured from public.places where id = 'dddddddd-0000-0000-0000-000000000001') then raise exception 'staff override didn''t turn Featured off'; end if;
end $$;
update public.places set featured_override = null, payment_status = 'pending_manual' where id = 'dddddddd-0000-0000-0000-000000000001';
do $$ begin
  if (select is_featured from public.places where id = 'dddddddd-0000-0000-0000-000000000001') then raise exception 'unpaid listing featured'; end if;
end $$;

-- The directory's screens read through three functions: beta testers (and staff) see listings, filters and pages
-- before launch.
update public.profiles set beta_tester = true where id = '33333333-3333-3333-3333-333333333333';
set role authenticated;
select set_config('request.jwt.claim.sub', '33333333-3333-3333-3333-333333333333', false);
do $$ declare h jsonb; l jsonb; b jsonb; begin
  h := public.directory_home();
  if h is null or jsonb_array_length(h->'categories') < 50 or jsonb_array_length(h->'neighborhoods') < 20 then raise exception 'directory home missing for staff: %', h; end if;
  if (select (c->>'count')::int from jsonb_array_elements(h->'categories') c where c->>'slug' = 'coffee-shops') < 1 then raise exception 'coffee shop count missing'; end if;
  l := public.directory_list('coffee-shops');
  if not exists (select 1 from jsonb_array_elements(l->'items') i where i->>'name' = 'Test Café') then raise exception 'category list missing a café: %', l; end if;
  l := public.directory_list(null, 'old-town');
  if not exists (select 1 from jsonb_array_elements(l->'items') i where i->>'name' = 'Test Boutique') then raise exception 'neighborhood list missing a shop'; end if;
  l := public.directory_list(null, null, 'twin');
  if (l->>'total')::int <> 1 then raise exception 'search showed both copies of a place: %', l; end if;
  l := public.directory_list(null, null, '100%');
  if (l->>'total')::int <> 0 then raise exception 'a %% in a search matched everything'; end if;
  b := public.directory_business('test-boutique');
  if b->>'name' <> 'Test Boutique' or b->>'neighborhood_slug' <> 'old-town' then raise exception 'business page wrong: %', b; end if;
  b := public.directory_business((select slug from public.places where id = 'dddddddd-0000-0000-0000-000000000009'));
  if b->>'redirect' is distinct from (select slug from public.places where id = 'dddddddd-0000-0000-0000-000000000008') then raise exception 'second copy did not point to the listed one: %', b; end if;
end $$;
reset role;
-- One header for a business with several locations: lists show the main listing once, with a count; its page lists
-- every location; the branch still shows on its neighborhood's page and links back.
update public.places set parent_id = 'dddddddd-0000-0000-0000-000000000001' where id = 'dddddddd-0000-0000-0000-000000000002';
set role authenticated;
select set_config('request.jwt.claim.sub', '33333333-3333-3333-3333-333333333333', false);
do $$ declare l jsonb; b jsonb; begin
  l := public.directory_list(null, null, 'Test Boutique');
  if (l->>'total')::int <> 1 or (l->'items'->0->>'slug') <> 'test-boutique' or (l->'items'->0->>'locations')::int <> 2
    then raise exception 'search didn''t show one Test Boutique with 2 locations: %', l; end if;
  l := public.directory_list(null, (select n.slug from public.places p join public.neighborhoods n on n.id = p.neighborhood_id
                                     where p.id = 'dddddddd-0000-0000-0000-000000000002'));
  if not exists (select 1 from jsonb_array_elements(l->'items') i where i->>'slug' = 'test-boutique-andover')
    then raise exception 'branch missing from its neighborhood page: %', l; end if;
  b := public.directory_business('test-boutique');
  if jsonb_array_length(b->'location_list') <> 2 or b->'parent' <> 'null'::jsonb then raise exception 'main listing locations wrong: %', b->'location_list'; end if;
  b := public.directory_business('test-boutique-andover');
  if b->'parent'->>'slug' <> 'test-boutique' or (b->'parent'->>'locations')::int <> 2 or b->'location_list' <> 'null'::jsonb
    then raise exception 'branch page doesn''t link its main listing: %', b->'parent'; end if;
end $$;
reset role;
update public.places set parent_id = null where id = 'dddddddd-0000-0000-0000-000000000002';
-- The directory map: closed to the public until launch; a business's map shows all its locations.
set role anon;
select set_config('request.jwt.claim.sub', '', false);
do $$ begin
  if public.directory_map() is not null then raise exception 'directory map open to the public before launch'; end if;
end $$;
reset role;
update public.places set parent_id = 'dddddddd-0000-0000-0000-000000000001' where id = 'dddddddd-0000-0000-0000-000000000002';
set role authenticated;
select set_config('request.jwt.claim.sub', '33333333-3333-3333-3333-333333333333', false);
do $$ declare m jsonb; begin
  m := public.directory_map(p_business => 'test-boutique-andover');
  if jsonb_array_length(m->'items') <> 2 then raise exception 'a branch''s map should show the whole family: %', m; end if;
  m := public.directory_map(p_neighborhood => (select n.slug from public.places p join public.neighborhoods n on n.id = p.neighborhood_id
                                                where p.id = 'dddddddd-0000-0000-0000-000000000002'));
  if not exists (select 1 from jsonb_array_elements(m->'items') i where i->>'slug' = 'test-boutique-andover') then
    raise exception 'a branch is missing from its neighborhood map'; end if;
  m := public.directory_map(p_category => 'no-such-category');
  if jsonb_array_length(m->'items') <> 0 then raise exception 'unknown category should be empty'; end if;
end $$;
reset role;
-- A new location a sync adds joins its chain's listing; a same-name place with its own site stays on its own.
insert into public.places (id, name, kind, status, source, chain) values
  ('dddddddd-0000-0000-0000-0000000000f1', 'Test Boutique', 'business', 'listed', 'osm', true);
insert into public.places (id, name, kind, status, source, website) values
  ('dddddddd-0000-0000-0000-0000000000f2', 'The Test Boutique', 'business', 'listed', 'osm', 'https://another-boutique.example/');
do $$ begin
  if (select parent_id from public.places where id = 'dddddddd-0000-0000-0000-0000000000f1') is distinct from 'dddddddd-0000-0000-0000-000000000001'
    then raise exception 'a new chain location didn''t join its listing'; end if;
  if (select parent_id from public.places where id = 'dddddddd-0000-0000-0000-0000000000f2') is not null
    then raise exception 'an unrelated place with the same name joined a listing'; end if;
end $$;
delete from public.places where id in ('dddddddd-0000-0000-0000-0000000000f1', 'dddddddd-0000-0000-0000-0000000000f2');
-- Hand-fixed names stay through the map syncs.
update public.places set name_fixed = true where id = 'dddddddd-0000-0000-0000-000000000002';
update public.places set name = 'Synced Name', synced_at = now() where id = 'dddddddd-0000-0000-0000-000000000002';
do $$ begin
  if (select name from public.places where id = 'dddddddd-0000-0000-0000-000000000002') = 'Synced Name'
    then raise exception 'a sync renamed a hand-fixed name'; end if;
end $$;
update public.places set name_fixed = false where id = 'dddddddd-0000-0000-0000-000000000002';
update public.places set parent_id = null where id = 'dddddddd-0000-0000-0000-000000000002';
-- Local musicians: only approved acts are public; staff also see pending ones; next show matches whole names.
reset role;
insert into public.musicians (slug, name, genre_group, links, match_names, status) values
  ('test-eclipse', 'Eclipse', 'Rock', '{"instagram":"https://instagram.com/x"}', '{}', 'approved'),
  ('test-rudy', 'Rudy Love Jr.', 'Soul & funk', '{}', '{"Rudy Love"}', 'approved'),
  ('test-pending', 'Pending Band', 'Rock', '{}', '{}', 'pending'),
  ('test-hidden', 'Hidden Band', 'Rock', '{}', '{}', 'hidden');
insert into public.events (source, source_id, title, starts_at, tags) values
  ('test', 'mus1', 'Total Eclipsed Night', now() + interval '2 days', '{music}'),
  ('test', 'mus2', 'Eclipse at Brickyard', now() + interval '5 days', '{music}'),
  ('test', 'mus3', 'Eclipse live (earlier)', now() + interval '4 days', '{music}'),
  ('test', 'mus4', 'Rudy Love Jr. & The Encore', now() + interval '3 days', '{music}'),
  ('test', 'mus5', 'Eclipse viewing party', now() + interval '1 day', '{}');
set role anon;
select set_config('request.jwt.claim.sub', '', false);
do $$ declare r jsonb; e jsonb; begin
  r := public.local_musicians();
  if exists (select 1 from jsonb_array_elements(r->'items') i where i->>'slug' in ('test-pending', 'test-hidden'))
    then raise exception 'pending or hidden musicians are public: %', r; end if;
  if exists (select 1 from public.musicians where status <> 'approved') then raise exception 'anon can read unapproved musicians'; end if;
  e := (select i from jsonb_array_elements(r->'items') i where i->>'slug' = 'test-eclipse');
  if e->'next_show'->>'title' <> 'Eclipse live (earlier)' or (e->>'upcoming')::int <> 2
    then raise exception 'next show should be the earliest whole-name music match: %', e; end if;
  e := (select i from jsonb_array_elements(r->'items') i where i->>'slug' = 'test-rudy');
  if e->'next_show'->>'title' <> 'Rudy Love Jr. & The Encore' then raise exception 'name ending in a period didn''t match: %', e; end if;
  -- An event page names its local act (music events only, approved acts only for the public).
  r := public.musicians_for_event((select id from public.events where source = 'test' and source_id = 'mus2'));
  if jsonb_array_length(r) <> 1 or r->0->>'slug' <> 'test-eclipse' or r->0->'links'->>'instagram' is null
    then raise exception 'event page should name Eclipse with its links: %', r; end if;
  if jsonb_array_length(public.musicians_for_event((select id from public.events where source = 'test' and source_id = 'mus5'))) <> 0
    then raise exception 'a non-music event named a local act'; end if;
  if jsonb_array_length(public.musicians_for_event((select id from public.events where source = 'test' and source_id = 'mus1'))) <> 0
    then raise exception 'part of a word matched a local act'; end if;
end $$;
do $$ begin
  insert into public.musicians (slug, name) values ('anon-band', 'Anon Band');
  raise exception 'anon added a musician';
exception when insufficient_privilege then null;
end $$;
reset role;
set role authenticated;
select set_config('request.jwt.claim.sub', '22222222-2222-2222-2222-222222222222', false);
do $$ begin
  if exists (select 1 from jsonb_array_elements(public.local_musicians()->'items') i where i->>'slug' = 'test-pending')
    then raise exception 'a member sees pending musicians'; end if;
  update public.musicians set status = 'approved' where slug = 'test-pending';
  if exists (select 1 from public.musicians where slug = 'test-pending' and status = 'approved') then raise exception 'a member approved a musician'; end if;
end $$;
reset role;
set role authenticated;
select set_config('request.jwt.claim.sub', '33333333-3333-3333-3333-333333333333', false);
do $$ declare e jsonb; begin
  e := (select i from jsonb_array_elements(public.local_musicians()->'items') i where i->>'slug' = 'test-pending');
  if e is null or not (e->>'pending')::boolean then raise exception 'staff don''t see pending musicians marked'; end if;
  if exists (select 1 from jsonb_array_elements(public.local_musicians()->'items') i where i->>'slug' = 'test-hidden')
    then raise exception 'hidden musicians are listed'; end if;
end $$;
reset role;
delete from public.events where source = 'test' and source_id like 'mus%';
delete from public.musicians where slug like 'test-%';
-- A neighborhood's page takes in the smaller areas inside it.
update public.neighborhoods set parent_id = (select id from public.neighborhoods where slug = 'old-town') where slug = 'clifton-square';
update public.places set neighborhood_id = (select id from public.neighborhoods where slug = 'clifton-square')
  where id = 'dddddddd-0000-0000-0000-000000000004';
set role authenticated;
select set_config('request.jwt.claim.sub', '33333333-3333-3333-3333-333333333333', false);
do $$ declare l jsonb; h jsonb; begin
  l := public.directory_list(null, 'old-town');
  if not exists (select 1 from jsonb_array_elements(l->'items') i where i->>'name' = 'Test Café') then raise exception 'parent neighborhood missing a business in an area inside it: %', l; end if;
  l := public.directory_list(null, 'clifton-square');
  if not exists (select 1 from jsonb_array_elements(l->'items') i where i->>'name' = 'Test Café') then raise exception 'area lost its own business'; end if;
  if exists (select 1 from jsonb_array_elements(l->'items') i where i->>'name' = 'Test Boutique') then raise exception 'area shows its parent''s businesses'; end if;
  h := public.directory_home();
  if (select n->>'parent' from jsonb_array_elements(h->'neighborhoods') n where n->>'slug' = 'clifton-square') <> 'old-town' then raise exception 'area doesn''t name its parent'; end if;
end $$;
reset role;
update public.neighborhoods set parent_id = null where slug = 'clifton-square';
-- Reviews with a recommended dish: food and drink spots only, one per member, members can't hide them.
reset role;
update public.profiles set beta_tester = true where id = '22222222-2222-2222-2222-222222222222';
set role authenticated;
select set_config('request.jwt.claim.sub', '22222222-2222-2222-2222-222222222222', false);
do $$ declare b jsonb; begin
  if private.is_staff() then raise exception 'test user 2 is staff'; end if;
  insert into public.place_reviews (place_id, rating, body, dish) values ('dddddddd-0000-0000-0000-000000000004', 5, '  Great latte  ', 'Honey latte');
  begin
    insert into public.place_reviews (place_id, rating) values ('dddddddd-0000-0000-0000-000000000001', 4);
    raise exception 'reviewed a boutique';
  exception when check_violation then null; end;
  begin
    insert into public.place_reviews (place_id, rating) values ('dddddddd-0000-0000-0000-000000000004', 3);
    raise exception 'two reviews of one spot';
  exception when unique_violation then null; end;
  update public.place_reviews set hidden = true where user_id = auth.uid();
  if (select hidden from public.place_reviews where user_id = auth.uid()) then raise exception 'member hid a review'; end if;
  b := public.directory_business((select slug from public.places where id = 'dddddddd-0000-0000-0000-000000000004'));
  if (b->>'reviews')::int <> 1 or b->'dishes'->0->>'dish' <> 'Honey latte' or b->'review_list'->0->>'body' <> 'Great latte'
    or not (b->>'food')::boolean then raise exception 'review not on the page: %', b; end if;
  update public.place_reviews set visited_on = current_date - 3, price = 2 where user_id = auth.uid();
  begin
    update public.place_reviews set visited_on = current_date + 5 where user_id = auth.uid();
    raise exception 'review dated in the future';
  exception when check_violation then null; end;
  -- "A while ago" clears the day; picking a day again is fine.
  update public.place_reviews set visited_while_ago = true where user_id = auth.uid();
  if (select visited_on from public.place_reviews where user_id = auth.uid()) is not null
    or not (public.my_spots()->'reviews'->0->>'visited_while_ago')::boolean
    then raise exception '"a while ago" kept a day or was lost'; end if;
  update public.place_reviews set visited_while_ago = false, visited_on = current_date - 3 where user_id = auth.uid();
  b := public.my_spots();
  if jsonb_array_length(b->'reviews') <> 1 or (b->'reviews'->0->>'price')::int <> 2
    or (b->'reviews'->0->>'visited_on')::date <> current_date - 3 or b->'reviews'->0->>'slug' is null
    then raise exception 'my_spots missing the review: %', b; end if;
  insert into public.saved_spots (place_id) values ('dddddddd-0000-0000-0000-000000000001');
  if not exists (select 1 from jsonb_array_elements(public.my_spots()->'to_try') t where t->>'ref_id' = 'dddddddd-0000-0000-0000-000000000001')
    then raise exception 'To try list dropped a directory-only place'; end if;
  if (private.directory_card((select p from public.places p where p.id = 'dddddddd-0000-0000-0000-000000000004'))->>'price')::int <> 2
    then raise exception 'price not on the card'; end if;
  if private.review_name('  Sam   Taylor Jones ') <> 'Sam T.' or private.review_name('Sam') <> 'Sam' or private.review_name(' ') <> 'A member'
    then raise exception 'review names show too much'; end if;
end $$;
reset role;
update public.profiles set beta_tester = false where id in ('22222222-2222-2222-2222-222222222222', '33333333-3333-3333-3333-333333333333');
update public.place_reviews set hidden = true where place_id = 'dddddddd-0000-0000-0000-000000000004';
do $$ begin
  if (select (private.directory_card(p) ->> 'reviews')::int from public.places p where p.id = 'dddddddd-0000-0000-0000-000000000004') <> 0
    then raise exception 'hidden review still counted'; end if;
end $$;
set role authenticated;
select set_config('request.jwt.claim.sub', '22222222-2222-2222-2222-222222222222', false);
do $$ begin
  insert into public.place_reviews (place_id, rating) values ('dddddddd-0000-0000-0000-000000000004', 1);
  raise exception 'member reviewed before the directory opened to them';
exception when insufficient_privilege then null; end $$;
reset role;
set role anon;
do $$ begin
  if exists (select 1 from public.place_reviews) then raise exception 'visitors can read the reviews table'; end if;
exception when insufficient_privilege then null; end $$;
do $$ begin
  perform public.my_spots();
  raise exception 'visitors can call my_spots';
exception when insufficient_privilege then null; end $$;
reset role;
select set_config('request.jwt.claim.sub', '', false);

set role anon;
do $$ begin
  if public.directory_home() is not null or public.directory_list('coffee-shops') is not null or public.directory_business('test-boutique') is not null
    then raise exception 'directory functions answered the public before launch'; end if;
  if exists (select 1 from public.neighborhoods) or exists (select 1 from public.directory_categories) then raise exception 'directory visible before launch'; end if;
  if exists (select 1 from public.places where status = 'listed') then raise exception 'directory-only business visible to the public'; end if;
  if (public.directory_status() ->> 'open')::boolean then raise exception 'directory open to the public before launch'; end if;
  begin
    update public.directory_settings set live = true;
    if exists (select 1 from public.directory_settings where live) then raise exception 'anon switched the directory on'; end if;
  exception when insufficient_privilege then null; end;
end $$;
set role authenticated;
select set_config('request.jwt.claim.sub', '22222222-2222-2222-2222-222222222222', false);
do $$ begin
  if exists (select 1 from public.neighborhoods) then raise exception 'directory visible to a member before launch'; end if;
  update public.profiles set beta_tester = true where id = auth.uid();
  raise exception 'member made themselves a beta tester';
exception
  when insufficient_privilege then null;
  when check_violation then null;
end $$;
reset role;
do $$ begin
  if (select beta_tester from public.profiles where id = '22222222-2222-2222-2222-222222222222') then raise exception 'member is a beta tester'; end if;
end $$;
update public.profiles set beta_tester = true where id = '22222222-2222-2222-2222-222222222222';
set role authenticated;
select set_config('request.jwt.claim.sub', '22222222-2222-2222-2222-222222222222', false);
do $$ begin
  if not exists (select 1 from public.neighborhoods) then raise exception 'beta tester can''t see the directory'; end if;
  if not (public.directory_status() ->> 'open')::boolean then raise exception 'directory closed to a beta tester'; end if;
end $$;
reset role;
update public.profiles set beta_tester = false where id = '22222222-2222-2222-2222-222222222222';
set role anon;
do $$ begin
  if cardinality(public.directory_slugs()) <> 0 then raise exception 'sitemap listed businesses before launch'; end if;
end $$;
reset role;
update public.directory_settings set live = true;
set role anon;
do $$ begin
  if not exists (select 1 from public.neighborhoods) then raise exception 'directory hidden after launch'; end if;
  if cardinality(public.directory_slugs()) = 0 then raise exception 'sitemap has no businesses after launch'; end if;
end $$;
reset role;
update public.directory_settings set live = false;
-- Listing claims: signed-in members claim a listing (or ask to add a business); staff approve it in Staff tools.
reset role;
update public.profiles set role = 'admin' where id = '33333333-3333-3333-3333-333333333333';
update public.places set claim_status = 'unclaimed', owner_user_id = null where id = 'dddddddd-0000-0000-0000-000000000004';
set role anon;
do $$ begin
  begin
    insert into public.listing_claims (kind, place_id, user_id, contact_name, role, phone)
    values ('claim', 'dddddddd-0000-0000-0000-000000000004', '22222222-2222-2222-2222-222222222222', 'Someone', 'owner', '316-555-0100');
    raise exception 'a visitor sent a claim';
  exception when insufficient_privilege then null; end;
end $$;
reset role;
set role authenticated;
select set_config('request.jwt.claim.sub', '22222222-2222-2222-2222-222222222222', false);
do $$ declare c uuid; begin
  if private.is_staff() then raise exception 'test user 2 is staff'; end if;
  insert into public.listing_claims (kind, place_id, contact_name, role, phone, email, note, status)
  values ('claim', 'dddddddd-0000-0000-0000-000000000004', '  Pat Owner ', 'owner', '(316) 555-0100', ' Pat@Example.com ', 'New hours', 'approved')
  returning id into c;
  if (select status from public.listing_claims where id = c) <> 'pending' then raise exception 'member approved their own claim'; end if;
  if (select contact_name || email from public.listing_claims where id = c) <> 'Pat Ownerpat@example.com' then raise exception 'claim not tidied'; end if;
  begin
    insert into public.listing_claims (kind, place_id, contact_name, role, phone) values ('claim', 'dddddddd-0000-0000-0000-000000000004', 'Pat Owner', 'owner', '316-555-0100');
    raise exception 'two pending claims for one listing';
  exception when check_violation then null; end;
  begin
    insert into public.listing_claims (kind, place_id, contact_name, role) values ('claim', 'dddddddd-0000-0000-0000-000000000001', 'Pat Owner', 'owner');
    raise exception 'a claim with no way to reach them';
  exception when check_violation then null; end;
  begin
    insert into public.listing_claims (kind, place_id, user_id, contact_name, role, phone)
    values ('claim', 'dddddddd-0000-0000-0000-000000000001', '44444444-4444-4444-4444-444444444444', 'Pat Owner', 'owner', '316-555-0100');
    raise exception 'a claim sent in someone else''s name';
  exception when insufficient_privilege then null; end;
  insert into public.listing_claims (kind, business_name, business_kind, address, contact_name, role, email)
  values ('add', 'Brand New Bakery', 'Bakery', '100 E Douglas', 'Pat Owner', 'owner', 'pat@example.com');
  update public.listing_claims set status = 'approved' where id = c;
  if (select status from public.listing_claims where id = c) <> 'pending' then raise exception 'member approved a claim by editing it'; end if;
  begin
    perform public.review_listing_claim(c, true, null);
    raise exception 'member used the staff review';
  exception when insufficient_privilege then null; end;
end $$;
select set_config('request.jwt.claim.sub', '44444444-4444-4444-4444-444444444444', false);
do $$ begin
  if private.is_staff() then raise exception 'test user 4 is staff'; end if;
  if exists (select 1 from public.listing_claims) then raise exception 'a member can see someone else''s claim'; end if;
end $$;
reset role;
do $$ begin
  if (select claim_status from public.places where id = 'dddddddd-0000-0000-0000-000000000004') <> 'claim_pending' then raise exception 'claimed listing not marked pending'; end if;
  if (select count(*) from public.feedback where user_id = '22222222-2222-2222-2222-222222222222' and screen like 'directory:%'
      and message like '%Approve or turn it down%') <> 2 then raise exception 'claims not in the Feedback inbox'; end if;
end $$;
set role authenticated;
select set_config('request.jwt.claim.sub', '33333333-3333-3333-3333-333333333333', false);
do $$ declare c uuid; r jsonb; begin
  if (select count(*) from public.listing_claims) <> 2 then raise exception 'staff can''t see the claims'; end if;
  select id into c from public.listing_claims where kind = 'claim';
  r := public.review_listing_claim(c, true, 'Called them');
  if (r->>'listings')::int <> 1 then raise exception 'approval didn''t claim the listing: %', r; end if;
  if (select status || reviewed_by::text from public.listing_claims where id = c) <> 'approved33333333-3333-3333-3333-333333333333'
    then raise exception 'approval not recorded'; end if;
end $$;
reset role;
do $$ begin
  if (select claim_status || owner_user_id::text from public.places where id = 'dddddddd-0000-0000-0000-000000000004')
     <> 'claimed22222222-2222-2222-2222-222222222222' then raise exception 'approved claim didn''t make them the owner'; end if;
end $$;
set role authenticated;
select set_config('request.jwt.claim.sub', '44444444-4444-4444-4444-444444444444', false);
do $$ begin
  begin
    insert into public.listing_claims (kind, place_id, contact_name, role, phone) values ('claim', 'dddddddd-0000-0000-0000-000000000004', 'Someone Else', 'manager', '316-555-0199');
    raise exception 'claimed an already-claimed listing';
  exception when check_violation then null; end;
end $$;
reset role;
update public.places set claim_status = 'unclaimed', owner_user_id = null where id = 'dddddddd-0000-0000-0000-000000000004';
delete from public.listing_claims;
delete from public.feedback where screen like 'directory:%';
update public.profiles set role = 'member' where id = '33333333-3333-3333-3333-333333333333';

delete from public.places where id::text like 'dddddddd-%';

-- Preview links: a visitor with no account sees the directory only with a code that's on.
insert into private.directory_preview_links (label, code_hash)
values ('test', encode(sha256(convert_to('testcode123', 'UTF8')), 'hex'));
set role anon;
select set_config('request.jwt.claim.sub', '', false);
do $$ begin
  if (public.directory_status() ->> 'open')::boolean then raise exception 'directory open to a visitor with no link'; end if;
  perform set_config('request.headers', '{"x-directory-preview":"wrongcode"}', false);
  if (public.directory_status() ->> 'open')::boolean then raise exception 'a wrong preview code opened the directory'; end if;
  perform set_config('request.headers', '{"x-directory-preview":"testcode123"}', false);
  if not (public.directory_status() ->> 'open')::boolean then raise exception 'a preview link didn''t open the directory'; end if;
  if not exists (select 1 from public.neighborhoods) then raise exception 'preview visitor can''t see neighborhoods'; end if;
end $$;
reset role;
update private.directory_preview_links set revoked_at = now();
set role anon;
do $$ begin
  if (public.directory_status() ->> 'open')::boolean then raise exception 'a turned-off preview link still works'; end if;
  perform set_config('request.headers', '', false);
  if (public.directory_status() ->> 'open')::boolean then raise exception 'empty headers opened the directory'; end if;
end $$;
reset role;
delete from private.directory_preview_links;

select 'all security tests passed' as result;
