-- Staff link checks: each row is one visit to a restaurant's or activity's website (made with pg_net),
-- so broken or wrong links can be found and fixed. Only the database owner reads it.
create table private.link_checks (
  id bigserial primary key,
  kind text not null check (kind in ('place', 'activity')),
  ref_id uuid not null,
  name text,
  url text not null,
  request_id bigint,
  checked_at timestamptz not null default now()
);
revoke all on private.link_checks from public, anon, authenticated;
revoke all on sequence private.link_checks_id_seq from public, anon, authenticated;
