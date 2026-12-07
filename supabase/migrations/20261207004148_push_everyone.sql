-- Staff tools → Send a push gets "Everyone with the app": every phone whose member has any of the four
-- topics on (Today in Wichita, Your weekend, Giveaways & deals, Big local news), each phone once.
-- Someone who turned every topic off still hears nothing. push_audience counts it for the Send a push page.
create or replace function public.push_audience(topic text, interests text[] default '{}')
returns int
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not private.is_staff() then raise exception 'staff only' using errcode = '42501'; end if;
  return (
    select count(distinct t.token)::int
    from public.push_tokens t
    join public.notification_prefs n on n.user_id = t.user_id
    join public.profiles p on p.id = t.user_id
    where case push_audience.topic
            when 'all' then n.daily or n.weekend or n.giveaways or n.breaking
            when 'daily' then n.daily
            when 'giveaways' then n.giveaways
            when 'weekend' then n.weekend
            when 'breaking' then n.breaking
            else false
          end
      and (cardinality(push_audience.interests) = 0 or p.interests && push_audience.interests)
  );
end;
$$;
