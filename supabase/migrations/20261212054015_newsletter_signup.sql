-- Newsletter sign-up for visitors who aren't signed in (the email box on the holiday lights map, through the
-- newsletter-signup function). To keep it from being abused, each address (a hash of the IP, kept a day)
-- gets 5 tries an hour. Only the function (service role) can use this.

create table private.newsletter_signup_tries (
  ip_hash text not null,
  at timestamptz not null default now()
);
create index newsletter_signup_tries_ip on private.newsletter_signup_tries (ip_hash, at);
alter table private.newsletter_signup_tries enable row level security;
revoke all on private.newsletter_signup_tries from anon, authenticated;

create or replace function public.newsletter_signup_ok(p_ip_hash text)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
begin
  delete from private.newsletter_signup_tries where at < now() - interval '1 day';
  if (select count(*) from private.newsletter_signup_tries t
      where t.ip_hash = p_ip_hash and t.at > now() - interval '1 hour') >= 5 then
    return false;
  end if;
  insert into private.newsletter_signup_tries (ip_hash) values (p_ip_hash);
  return true;
end;
$$;

revoke execute on function public.newsletter_signup_ok(text) from public, anon, authenticated;
grant execute on function public.newsletter_signup_ok(text) to service_role;
