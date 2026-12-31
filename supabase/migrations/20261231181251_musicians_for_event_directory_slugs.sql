-- Local acts on an event page, and the directory's page list for the sitemap.

-- The approved local musicians a music event's title names (staff also get pending ones, marked), with their links,
-- for the "Local act" card on the event page. Same whole-name matching as local_musicians().
create or replace function public.musicians_for_event(p_event uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
      'slug', m.slug, 'name', m.name, 'genre', m.genre, 'genre_group', m.genre_group, 'hometown', m.hometown,
      'description', m.description, 'links', m.links, 'pending', m.status <> 'approved')
    order by regexp_replace(lower(m.name), '^the ', '')), '[]'::jsonb)
  from public.events e
  join public.musicians m
    on (m.status = 'approved' or (m.status = 'pending' and (select private.is_staff())))
   and exists (select 1 from unnest(array[m.name] || m.match_names) x where e.title ~* private.name_pattern(x))
  where e.id = p_event
    and not e.hidden
    and ('music' = any(e.tags) or 'Live Music' = any(e.calendar_tags));
$$;
revoke all on function public.musicians_for_event(uuid) from public;
grant execute on function public.musicians_for_event(uuid) to anon, authenticated;

-- Every listed business page (main listings and their locations), for the sitemap. Empty until the directory is
-- open to whoever asks (so nothing leaks before launch).
create or replace function public.directory_slugs()
returns text[]
language sql
stable
security definer
set search_path = ''
as $$
  select case when private.directory_open() then
    coalesce((select array_agg(p.slug order by p.slug) from public.places p where private.directory_listed(p) and p.slug is not null), '{}')
  else '{}' end;
$$;
revoke all on function public.directory_slugs() from public;
grant execute on function public.directory_slugs() to anon, authenticated;
