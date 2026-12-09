-- Send a test to my phone (Staff tools → Send a push): staff can open a test push's message screen before
-- it's sent for real. Members still only see pushes that went out.
create or replace function public.push_message(p_id uuid)
returns table (id uuid, title text, body text, opens text, allow_replies boolean, sent_at timestamptz, group_slug text)
language sql stable security definer set search_path = public as $$
  select s.id, s.title, s.body, s.opens, s.allow_replies, s.sent_at, g.slug
  from public.staff_pushes s
  left join public.groups g on g.id = s.group_id
  where s.id = p_id and auth.uid() is not null and (s.status = 'sent' or private.is_staff());
$$;
