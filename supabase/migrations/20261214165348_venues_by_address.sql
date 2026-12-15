-- Venues by address, and more checked venues (owner, Dec 14: "make yours the best", so the app's calendar
-- is the most complete and correct and can be fed back into What's Good).
--   * Placeholder places the calendar uses ("All over Wichita", "Delano", "Old Town"…) count as no place.
--   * A listing with no real place but a street address that matches one checked venue gets that venue's
--     name and full address ("258 N. Fountain" → Wichita Community Theatre). Only when exactly one venue
--     is at that address (Century II's halls share one, so those stay as listed).
--   * More checked venues, each checked against its own site or official listing.
-- Staff fixes (locked venue/address) still win.

-- "258 North Fountain Street, Wichita" and "258 N. Fountain St" → "258 n fountain": house number,
-- direction and the first word of the street, which is what tells two addresses apart in practice.
create or replace function private.street_key(a text)
returns text language sql immutable set search_path = pg_catalog as $$
  select case when m is null then null else m[1] || ' ' || coalesce(m[2] || ' ', '') || m[3] end
  from (select regexp_match(
    regexp_replace(regexp_replace(regexp_replace(regexp_replace(lower(coalesce(a, '')),
      '\mnorth\M', 'n', 'g'), '\msouth\M', 's', 'g'), '\meast\M', 'e', 'g'), '\mwest\M', 'w', 'g'),
    '(?:^|[^0-9])(\d{1,6})\s+(?:([nsew])\.?\s+)?([a-z0-9]+)') as m) x;
$$;

-- A listing with no real place: no venue, or a venue/address that's just the city, the state, a
-- neighborhood or "All over Wichita".
create or replace function private.no_real_place(venue text, address text)
returns boolean language sql immutable set search_path = pg_catalog as $$
  select coalesce(btrim(venue), '') ~* '^(|wichita|west wichita|east wichita|kansas|wichita,? (ks|kansas)|all over wichita|delano|old town|downtown( wichita)?|various( locations)?|tbd|tba)$'
      or coalesce(btrim(address), '') ~* '^(|kansas|ks|wichita|wichita,? (ks|kansas)|all over wichita|various( locations)?|tbd|tba)$';
$$;

-- The one checked venue at this street address, if exactly one is.
create or replace function private.venue_at(p_address text)
returns uuid language sql stable security definer set search_path = public as $$
  select case when count(*) = 1 then min(v.id::text)::uuid end
  from public.venues v
  where private.street_key(p_address) is not null and private.street_key(v.address) = private.street_key(p_address);
$$;
revoke execute on function private.venue_at(text) from public, anon, authenticated;

create or replace function private.fix_event_place()
returns trigger
language plpgsql
-- Owner rights: staff edits from the app fire this too, and the helpers aren't granted to members.
security definer
set search_path = public
as $$
declare
  v public.venues;
begin
  -- Staff fixed this event's place by hand: leave it alone.
  if 'venue' = any(new.locked_fields) or 'address' = any(new.locked_fields) then
    return new;
  end if;
  -- 1. The listing names a checked venue (or one of its other names).
  select * into v from public.venues x
  where private.norm_venue(new.venue) <> ''
    and private.norm_venue(new.venue) in (select private.norm_venue(n) from unnest(x.name || x.aliases) n)
  limit 1;
  if v.id is null and private.no_real_place(new.venue, new.address) then
    -- 2. No real place, but its street address is a checked venue's.
    select * into v from public.venues x where x.id = private.venue_at(new.address);
    -- 3. No real place, but the title names a venue.
    if v.id is null then
      select * into v from public.venues x
      where x.title_pattern is not null and new.title ~* x.title_pattern
      order by char_length(x.title_pattern) desc
      limit 1;
    end if;
  end if;
  if v.id is not null then
    new.venue := v.name;
    new.address := v.address;
  end if;
  return new;
end;
$$;
revoke execute on function private.fix_event_place() from public, anon, authenticated;

-- Re-check events when a venue is added or changed: its names, its address, or its title pattern.
create or replace function private.refix_venue_events()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.events e set venue = e.venue
  where e.starts_at > now() - interval '1 day'
    and (private.norm_venue(e.venue) in (select private.norm_venue(n) from unnest(new.name || new.aliases) n)
         or (private.no_real_place(e.venue, e.address)
             and (private.street_key(e.address) = private.street_key(new.address)
                  or (new.title_pattern is not null and e.title ~* new.title_pattern))));
  return null;
end;
$$;
revoke execute on function private.refix_venue_events() from public, anon, authenticated;

-- More checked venues (source: where the name and address were checked). Businesses with more than one
-- location (Paint the Towne, Pathway Church, Halagains) match by street address only, not by name.
insert into public.venues (name, address, aliases, title_pattern, source, verified_on) values
  ('Carousel Skate Center', '312 N West St, Wichita, KS 67203', '{"Carousel Skate"}', 'carousel skate', 'https://carouselks.com/', '2026-12-14'),
  ('Wichita Community Theatre', '258 N Fountain St, Wichita, KS 67208', '{}', 'wichita community theat', 'Wichita Community Theatre listings', '2026-12-14'),
  ('Prairie Pines Playhouse', '4055 N Tyler Rd, Maize, KS 67101', '{"Prairie Pines"}', 'prairie pines', 'Prairie Pines Playhouse listings', '2026-12-14'),
  ('Wichita-Sedgwick County Historical Museum', '204 S Main St, Wichita, KS 67202', '{"Wichita Sedgwick County Historical Museum"}', 'sedgwick county historical museum', 'https://www.wichitahistory.org/hours-admission/', '2026-12-14'),
  ('Pathway Church (Maize Road)', '2001 N Maize Rd, Wichita, KS 67212', '{}', null, 'Pathway Church listing', '2026-12-14'),
  ('Wichita City Hall', '455 N Main St, Wichita, KS 67202', '{"City Hall"}', '^city council', 'https://www.wichita.gov', '2026-12-14'),
  ('Advanced Learning Library', '711 W 2nd St N, Wichita, KS 67203', '{"Wichita Public Library - Advanced Learning Library"}', 'advanced learning library', 'https://wichitalibrary.libnet.info/events', '2026-12-14'),
  ('Westlink Branch Library', '8515 Bekemeyer St, Wichita, KS 67212', '{"Westlink Library"}', 'westlink (branch )?library', 'https://www.wichita.gov/Calendar.aspx?EID=3518', '2026-12-14'),
  ('Evergreen Community Center & Library', '2601 N Arkansas Ave, Wichita, KS 67204', '{"Evergreen Library","Evergreen Recreation Center"}', null, 'https://www.wichita.gov/763/District-6-Advisory-Board-DAB-6', '2026-12-14'),
  ('Paint the Towne (East)', '1625 S Rock Rd #135, Wichita, KS 67207', '{}', null, 'https://www.paintthetowne.com', '2026-12-14'),
  ('The Cotillion', '11120 W Kellogg St, Wichita, KS 67209', '{"Cotillion","The Cotillion Ballroom"}', '\mcotillion\M', 'https://thecotillion.com/', '2026-12-14'),
  ('Wichita Union Stockyards', '6251 W MacArthur Rd, Wichita, KS 67215', '{"Union Stockyards"}', 'union stockyards', 'https://www.kwlsradio.com/stockyard-events', '2026-12-14'),
  ('Hyatt Regency Wichita', '400 W Waterman St, Wichita, KS 67202', '{}', 'hyatt regency wichita', 'https://www.hyatt.com', '2026-12-14'),
  ('Fever Night Life', '116 N Mead St, Wichita, KS 67202', '{"Fever Nightlife"}', '\mfever night ?life', 'Fever Night Life ticket listing (Eventbrite)', '2026-12-14'),
  ('Chuck & Don''s Pet Food & Supplies (East Wichita)', '2244 N Greenwich Rd, Wichita, KS 67226', '{}', null, 'https://stores.chuckanddons.com/ks-wichita-302', '2026-12-14'),
  ('Joy Lab Fitness + Social Club', '2424 N Woodlawn Blvd, Ste 101, Wichita, KS 67220', '{"Joy Lab"}', 'joy lab', 'https://joylabfit.com', '2026-12-14'),
  ('Wichita Brewing Company (Delano)', '901 W Douglas Ave, Wichita, KS 67213', '{"WBC Delano","Wichita Brewing Company Delano"}', 'wbc delano|wichita brewing (company|co\.?) delano', 'https://www.wichitabrew.com/', '2026-12-14'),
  ('Wichita Brewing Company (East)', '535 N Woodlawn St, Wichita, KS 67208', '{"WBC East","Wichita Brewing Company East"}', 'wbc east\M', 'https://www.wichitabrew.com/', '2026-12-14'),
  ('Wichita Brewing Company (West)', '8815 W 13th St N, Wichita, KS 67212', '{"WBC West","Wichita Brewing Company West"}', 'wbc west\M', 'https://www.wichitabrew.com/', '2026-12-14'),
  ('Riverside Bohemian', '1144 N Bitting Ave, Wichita, KS 67203', '{"Riverside Bohemian Wichita"}', 'riverside bohemian', 'https://www.facebook.com/p/Riverside-Bohemian-Wichita-61578763796198/', '2026-12-14'),
  ('The Furnace', '2225 E Central Ave, Wichita, KS 67214', '{"Furnace"}', '\mthe furnace\M', 'Venue listings (no website)', '2026-12-14'),
  ('Douglas Social', '2518 E Douglas Ave, Wichita, KS 67214', '{}', 'douglas social', 'https://www.instagram.com/douglassocial/', '2026-12-14'),
  ('Madrocks Sports Bar & Grill', '1821 E Madison Ave, Ste 100, Derby, KS 67037', '{"Madrocks","Mad Rocks"}', 'mad ?rocks', 'https://madrocks.restaurant/events/', '2026-12-14'),
  ('Dreamers Cocktail Lounge', '417 E Douglas Ave, Wichita, KS 67202', '{"Dreamers"}', 'dreamers (cocktail|lounge)', 'Downtown Wichita listing', '2026-12-14'),
  ('The Hive Bar & Grill', '231 E Main St, Valley Center, KS 67147', '{"Hive Bar & Grill","The Hive Bar"}', 'hive bar', 'https://www.facebook.com/hivebarict/', '2026-12-14'),
  ('Bricks Bar & Grill', '409 State St, Augusta, KS 67010', '{"Bricks Bar and Grill"}', 'bricks bar', 'https://bricksbarandgrillaugustaks.com/', '2026-12-14'),
  ('Halagains Bar & Grill (Wichita)', '1106 S Seneca St, Wichita, KS 67213', '{}', null, 'https://halagains.com/wichita-live-music', '2026-12-14')
on conflict (name) do nothing;
