-- Staff announcements: one box at the top of Today, shown only while one is live (no live one = no box).
-- Added from Staff tools → Announcements: a headline, optional text, an optional button (an https:// link
-- or an app page like /play), and the dates it runs.
create table public.announcements (
  id uuid primary key default gen_random_uuid(),
  headline text not null check (char_length(headline) between 1 and 90),
  body text check (body is null or char_length(body) <= 300),
  cta_label text check (cta_label is null or char_length(cta_label) between 1 and 30),
  cta_url text check (cta_url is null or cta_url ~ '^(https://|/)'),
  starts_at timestamptz not null default now(),
  ends_at timestamptz not null,
  created_at timestamptz not null default now(),
  check (ends_at > starts_at)
);
create index announcements_ends_idx on public.announcements (ends_at desc);

alter table public.announcements enable row level security;
create policy "see live announcements" on public.announcements for select
  using ((starts_at <= now() and ends_at > now()) or private.is_staff());
create policy "staff manage announcements" on public.announcements for all
  using (private.is_staff()) with check (private.is_staff());

revoke all on public.announcements from anon, authenticated;
grant select on public.announcements to anon, authenticated;
grant insert, update, delete on public.announcements to authenticated;
