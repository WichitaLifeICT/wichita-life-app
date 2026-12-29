-- Directory neighborhoods, second pass:
--  * Clifton Square's box moves onto the village itself (3700 E Douglas, at Clifton).
--  * A suburb counts from the address only when its name is the town, after a comma: "2835 N Maize Rd, Wichita"
--    was landing in Maize, and Andover Rd / Kechi Rd addresses could do the same.
--  * The same place entered twice (its building and a point inside it, or an import and a staff entry) shows
--    once in the directory: the extra copy gets directory_visible = false, now and for new imports.
--  * Then every place is sorted again and web addresses rebuilt (nothing is public yet).
update public.neighborhoods set boundary = private.box(37.6864, -97.2945, 37.6890, -97.2925) where slug = 'clifton-square';

create or replace function private.neighborhood_for(p_address text, p_lat double precision, p_lng double precision)
returns uuid language plpgsql stable security definer set search_path = '' as $$
declare
  addr text := lower(coalesce(p_address, ''));
  says_wichita boolean := addr ~ ',\s*wichita\M';
  zip text := substring(addr from '\m(67\d{3})\M');
  pinned boolean := p_lat is not null and p_lng is not null;
  found uuid;
  dx double precision; dy double precision;
begin
  select n.id into found from public.neighborhoods n
    where n.active and n.kind = 'suburb' and exists (select 1 from unnest(n.cities) c where addr ~ (',\s*' || lower(c) || '\M'))
    order by n.sort limit 1;
  if found is not null then return found; end if;

  if pinned then
    select n.id into found from public.neighborhoods n
      where n.active and n.boundary is not null and not (says_wichita and n.kind = 'suburb')
        and private.point_in_polygon(p_lat, p_lng, n.boundary)
      order by n.sort limit 1;
    if found is not null then return found; end if;
  end if;

  if zip is not null then
    select n.id into found from public.neighborhoods n
      where n.active and zip = any (n.zips) and (not pinned or n.kind <> 'district')
      order by n.sort limit 1;
    if found is not null then return found; end if;
  end if;

  -- Only places in and around Wichita get a direction (a rough box from Goddard to Andover, Haysville to Park City).
  if not pinned or p_lat not between 37.55 and 37.80 or p_lng not between -97.56 and -97.12 then
    return null;
  end if;
  dx := (p_lng + 97.3355) * 0.79;   -- km-ish east of Broadway (longitude shrinks at this latitude)
  dy := p_lat - 37.6858;            -- north of Douglas
  select n.id into found from public.neighborhoods n
    where n.active and n.slug = case when abs(dx) >= abs(dy) then (case when dx > 0 then 'east-wichita' else 'west-wichita' end)
                                      else (case when dy > 0 then 'north-wichita' else 'south-wichita' end) end;
  return found;
end $$;

/** A place's name for spotting the same place twice: no "The", case or punctuation. */
create or replace function private.place_key(p text) returns text
language sql immutable set search_path = '' as $$
  select regexp_replace(regexp_replace(lower(coalesce(p, '')), '^the\s+', ''), '[^a-z0-9]+', '', 'g');
$$;

/** Another place with the same name within about 75 m (the same place entered twice). */
create or replace function private.has_twin(p_id uuid, p_name text, p_lat double precision, p_lng double precision)
returns boolean language sql stable security definer set search_path = '' as $$
  select p_lat is not null and exists (
    select 1 from public.places q
    where q.id <> p_id and q.status <> 'closed' and q.directory_visible and q.lat is not null
      and abs(q.lat - p_lat) < 0.0007 and abs(q.lng - p_lng) < 0.0009
      and private.place_key(q.name) = private.place_key(p_name));
$$;

create or replace function private.places_directory_fields() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if not new.neighborhood_override and (tg_op = 'INSERT' or new.lat is distinct from old.lat or new.lng is distinct from old.lng
      or new.address is distinct from old.address or new.neighborhood_override is distinct from old.neighborhood_override) then
    new.neighborhood_id := private.neighborhood_for(new.address, new.lat, new.lng);
  end if;
  if new.slug is null then
    new.slug := private.place_slug(new.id, new.name, new.neighborhood_id);
  end if;
  -- New restaurants from the monthly OpenStreetMap import get a directory category from their cuisine.
  if new.directory_category_id is null and new.kind <> 'business' then
    new.directory_category_id := private.food_category_id(new.kind, new.categories);
    new.additional_category_ids := private.food_extra_category_ids(new.categories, new.directory_category_id);
  end if;
  -- A second copy of a place from the import stays out of the directory (staff entries are kept: staff decide).
  if tg_op = 'INSERT' and new.source = 'osm' and private.has_twin(new.id, new.name, new.lat, new.lng) then
    new.directory_visible := false;
  end if;
  new.is_featured := coalesce(new.featured_override,
    new.claim_status = 'claimed' and new.plan in ('featured_monthly', 'featured_yearly')
      and new.payment_status in ('active', 'comped'));
  return new;
end $$;

-- Existing copies: keep the best one of each (shown in Explore, then directory-only, then hidden; staff entries
-- before imported ones; then the oldest), hide the rest from the directory.
with ranked as (
  select id, name, lat, lng, created_at,
    (case status when 'active' then 0 when 'listed' then 1 else 2 end) * 2 + (source <> 'staff')::int as r
  from public.places where status <> 'closed' and lat is not null
)
update public.places p set directory_visible = false
from ranked a
where a.id = p.id and exists (
  select 1 from ranked b
  where b.id <> a.id and abs(b.lat - a.lat) < 0.0007 and abs(b.lng - a.lng) < 0.0009
    and private.place_key(b.name) = private.place_key(a.name)
    and (b.r, b.created_at, b.id) < (a.r, a.created_at, a.id));

update public.places set neighborhood_id = private.neighborhood_for(address, lat, lng) where not neighborhood_override;
update public.places set slug = 'tmp-' || id::text;
do $$ declare r record; begin
  for r in select id from public.places order by created_at, id loop
    update public.places set slug = null where id = r.id;
  end loop;
end $$;
