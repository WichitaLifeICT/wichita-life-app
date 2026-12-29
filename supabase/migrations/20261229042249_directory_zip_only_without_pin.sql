-- A district's ZIP code reaches far past the district (67213 covers much of west Wichita, not just Delano), so a
-- district gets a place by ZIP only when the place has no pin. A pinned place outside every box goes to a suburb or
-- East/West/North/South Wichita by ZIP, else by direction. Then every place is sorted again and, since nothing is
-- public yet, web addresses are rebuilt so chain locations carry their new neighborhood.
create or replace function private.neighborhood_for(p_address text, p_lat double precision, p_lng double precision)
returns uuid language plpgsql stable security definer set search_path = '' as $$
declare
  addr text := lower(coalesce(p_address, ''));
  says_wichita boolean := addr ~ '\mwichita\M';
  zip text := substring(addr from '\m(67\d{3})\M');
  pinned boolean := p_lat is not null and p_lng is not null;
  found uuid;
  dx double precision; dy double precision;
begin
  select n.id into found from public.neighborhoods n
    where n.active and n.kind = 'suburb' and exists (select 1 from unnest(n.cities) c where addr ~ ('\m' || lower(c) || '\M'))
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

update public.places set neighborhood_id = private.neighborhood_for(address, lat, lng) where not neighborhood_override;
update public.places set slug = 'tmp-' || id::text;
do $$ declare r record; begin
  for r in select id from public.places order by created_at, id loop
    update public.places set slug = null where id = r.id;
  end loop;
end $$;
