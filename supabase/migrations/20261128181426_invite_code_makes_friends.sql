-- A member's invite code also makes the two of them friends (the same as tapping their friend link).
-- Staff codes (admin, moderator) never do: those codes get posted publicly, and staff don't want every
-- new member on their friends list. Blocks still win. Returns 'friends' when it made them friends, so
-- the app can say so; staff codes and blocked pairs still return 'ok'.
create or replace function public.claim_referral(code text)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  me uuid := auth.uid();
  friend uuid;
  friend_role text;
  was text;
begin
  if me is null then return 'sign_in'; end if;
  if exists (select 1 from public.referrals where referred_id = me) then return 'already_claimed'; end if;
  if not exists (select 1 from public.profiles where id = me and created_at > now() - interval '7 days') then
    return 'too_late';
  end if;
  select id, role into friend, friend_role from public.profiles where referral_code = upper(trim(claim_referral.code));
  if friend is null then return 'not_found'; end if;
  if friend = me then return 'own_code'; end if;
  if (select private.normalize_email(email) from auth.users where id = me)
     = (select private.normalize_email(email) from auth.users where id = friend) then
    return 'own_code';
  end if;
  insert into public.referrals (referred_id, referrer_id) values (me, friend);
  perform private.grant_referral_bonus(friend);

  if friend_role in ('admin', 'moderator') or private.blocked_either(me, friend) then
    return 'ok';
  end if;
  select status into was from public.friendships
  where least(requester_id, addressee_id) = least(me, friend) and greatest(requester_id, addressee_id) = greatest(me, friend);
  insert into public.friendships (requester_id, addressee_id, status, accepted_at)
    values (friend, me, 'accepted', now())
  on conflict ((least(requester_id, addressee_id)), (greatest(requester_id, addressee_id)))
    do update set status = 'accepted', accepted_at = coalesce(public.friendships.accepted_at, now());
  if was is distinct from 'accepted' then
    perform private.notify('friend', jsonb_build_object('kind', 'invited', 'to', friend, 'from', me));
  end if;
  return 'friends';
end;
$$;
revoke execute on function public.claim_referral(text) from public, anon;
grant execute on function public.claim_referral(text) to authenticated;
