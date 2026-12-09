-- Staff tools → Send a push: drafts to finish later, and the pushes staff sent, so an old one can be reused
-- (copied into the form and edited). Staff only. Sent rows are recorded by the app after send-push succeeds.
create table public.staff_pushes (
  id uuid primary key default gen_random_uuid(),
  title text not null default '' check (char_length(title) <= 60),
  body text not null default '' check (char_length(body) <= 180),
  -- Who it goes to, as chosen on the screen: everyone, one topic (optionally narrowed by interests) or a group.
  mode text not null default 'all' check (mode in ('all', 'topic', 'group')),
  topic text check (topic in ('daily', 'weekend', 'giveaways', 'breaking')),
  interests text[] not null default '{}',
  group_id uuid references public.groups (id) on delete set null,
  -- What a tap opens: 'app', 'shop' or a shop product's handle.
  opens text not null default 'app',
  status text not null default 'draft' check (status in ('draft', 'sent')),
  sent_count integer,
  sent_at timestamptz,
  created_by uuid default auth.uid() references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index staff_pushes_recent_idx on public.staff_pushes (status, (coalesce(sent_at, updated_at)) desc);
alter table public.staff_pushes enable row level security;
create policy "staff manage pushes" on public.staff_pushes for all to authenticated
  using (private.is_staff()) with check (private.is_staff());
revoke all on public.staff_pushes from anon, authenticated;
grant select, insert, update, delete on public.staff_pushes to authenticated;
