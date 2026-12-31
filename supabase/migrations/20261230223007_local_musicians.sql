-- Local musicians: Wichita-area bands and artists on the Live music tab, with their own pages (website, Instagram,
-- Facebook, Spotify...) and their next show from the calendar. Staff add them as 'pending' and approve them;
-- only approved musicians are public. Staff see pending ones in the app (marked) so they can check them first.
create table public.musicians (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  name text not null,
  genre text,
  -- One of a short list, for the genre chips: Rock, Country, Metal & punk, Hip-hop, Jazz & blues, Folk & Americana,
  -- Soul & funk, Party & covers, Singer-songwriter, Electronic, Other.
  genre_group text,
  hometown text,
  description text,
  -- {website, instagram, facebook, tiktok, youtube, spotify, bandcamp, soundcloud, apple_music, other}: URLs, any may be missing.
  links jsonb not null default '{}'::jsonb check (jsonb_typeof(links) = 'object'),
  -- Other names the calendar bills them under ("Nick McEwen" for "Nick McEwen & the 33").
  match_names text[] not null default '{}',
  status text not null default 'pending' check (status in ('pending', 'approved', 'hidden')),
  note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.musicians enable row level security;
create policy musicians_read on public.musicians for select to anon, authenticated
  using (status = 'approved' or (select private.is_staff()));
create policy musicians_staff_insert on public.musicians for insert to authenticated with check ((select private.is_staff()));
create policy musicians_staff_update on public.musicians for update to authenticated
  using ((select private.is_staff())) with check ((select private.is_staff()));
create policy musicians_staff_delete on public.musicians for delete to authenticated using ((select private.is_staff()));
grant select on public.musicians to anon, authenticated;
grant insert, update, delete on public.musicians to authenticated;

-- A name as a whole-word, any-case pattern: "Eclipse" finds "Eclipse at Brickyard" but not "Total Eclipsed".
create or replace function private.name_pattern(n text) returns text
language sql immutable set search_path = '' as $$
  select '(^|[^[:alnum:]])' || regexp_replace(n, '([][(){}.^$*+?|\\])', '\\\1', 'g') || '($|[^[:alnum:]])'
$$;

-- The musicians list: approved acts (staff also get pending ones, marked), each with its next music show on the
-- calendar from today on (Wichita time) and how many it has coming up.
create or replace function public.local_musicians()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  staff boolean := private.is_staff();
  today timestamptz := ((now() at time zone 'America/Chicago')::date)::timestamp at time zone 'America/Chicago';
  result jsonb;
begin
  with m as (
    select * from public.musicians mu where mu.status = 'approved' or (staff and mu.status = 'pending')
  ), ev as (
    select e.id, e.title, e.venue, e.starts_at, e.time_tbd, e.all_day from public.events e
    where not e.hidden and e.starts_at >= today and e.starts_at < today + interval '180 days'
      and ('music' = any(e.tags) or 'Live Music' = any(e.calendar_tags))
  ), shows as (
    select m.id musician, ev.* from m join ev
      on exists (select 1 from unnest(array[m.name] || m.match_names) n where ev.title ~* private.name_pattern(n))
  )
  select jsonb_build_object('items', coalesce(jsonb_agg(jsonb_build_object(
      'slug', m.slug, 'name', m.name, 'genre', m.genre, 'genre_group', m.genre_group, 'hometown', m.hometown,
      'description', m.description, 'links', m.links, 'pending', m.status = 'pending',
      'upcoming', (select count(*) from shows s where s.musician = m.id),
      'next_show', (select jsonb_build_object('id', s.id, 'title', s.title, 'venue', s.venue, 'starts_at', s.starts_at,
                                              'time_tbd', s.time_tbd, 'all_day', s.all_day)
                    from shows s where s.musician = m.id order by s.starts_at limit 1))
    order by lower(regexp_replace(m.name, '^the ', '', 'i'))), '[]'::jsonb))
  into result from m;
  return result;
end $$;
revoke all on function public.local_musicians() from public;
grant execute on function public.local_musicians() to anon, authenticated;
