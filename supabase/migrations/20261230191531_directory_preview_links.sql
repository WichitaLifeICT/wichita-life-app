-- Private preview links for the directory before it launches: anyone who opens
-- app.wichitalifeict.com/directory?preview=<code> can browse it without an account, so it can go out for review
-- without being in the public app. The app sends the code in the x-directory-preview header on database requests;
-- only the code's SHA-256 is stored here, codes are added by hand (never in this repo), and setting revoked_at turns
-- a link off. Search engines stay out either way (/directory and /biz are noindex until launch).

create table private.directory_preview_links (
  id uuid primary key default gen_random_uuid(),
  label text not null,
  code_hash text not null unique,
  created_at timestamptz not null default now(),
  revoked_at timestamptz
);
revoke all on private.directory_preview_links from public, anon, authenticated;

/** Whether this request carries a preview link code that's still on. */
create or replace function private.directory_preview_ok() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from private.directory_preview_links l
    where l.revoked_at is null
      and l.code_hash = encode(sha256(convert_to(
            nullif(current_setting('request.headers', true), '')::json ->> 'x-directory-preview', 'UTF8')), 'hex'));
$$;
revoke all on function private.directory_preview_ok() from public, anon, authenticated;

/** The directory is open once it's live; before that, to staff, beta testers, and anyone with a preview link. */
create or replace function private.directory_open() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select live from public.directory_settings where id), false)
    or private.is_staff()
    or coalesce((select beta_tester from public.profiles where id = auth.uid()), false)
    or private.directory_preview_ok();
$$;
