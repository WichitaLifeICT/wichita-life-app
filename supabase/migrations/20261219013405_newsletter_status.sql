-- The newsletter invite on Today: members who aren't on the Wichita Life newsletter get a card to join with
-- one tap. Whether they're on it lives in beehiiv, so the newsletter-subscribe function looks it up (and records
-- it here) when the app asks, and again whenever they subscribe in the app. 'none' means the email isn't on the
-- list at all; people who unsubscribed keep beehiiv's status ('inactive') and never get the card.
-- Members only read their own row; the function (service role) writes it.
create table public.newsletter_status (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  status text not null check (char_length(status) <= 40),
  checked_at timestamptz not null default now(),
  -- "Not now" on the card: it stays away on every device.
  dismissed_at timestamptz
);
alter table public.newsletter_status enable row level security;
create policy "members read their newsletter status" on public.newsletter_status for select to authenticated
  using (user_id = auth.uid());
revoke all on public.newsletter_status from anon, authenticated;
grant select on public.newsletter_status to authenticated;

/** "Not now" on the newsletter invite. */
create function public.dismiss_newsletter_invite()
returns void language sql security definer set search_path = '' as $$
  update public.newsletter_status set dismissed_at = now() where user_id = auth.uid() and dismissed_at is null;
$$;
revoke all on function public.dismiss_newsletter_invite() from public, anon;
grant execute on function public.dismiss_newsletter_invite() to authenticated;
