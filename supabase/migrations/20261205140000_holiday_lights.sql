-- Holiday lights on the map (app.wichitalifeict.com/map/?show=lights): the big light shows, the
-- houses and streets in Wichita and the ones around the area, from Wichita Life's Christmas Lights in
-- Wichita 2026 map. Each spot shows from show_from through show_until (Central time), so the lights
-- leave the map on their own after the season. Staff edit them in the table (no app screen yet).
-- Pins come from the address like everything else (geocode-addresses); lat/lng here, when set,
-- override that for a spot the geocoder can't find.

create table public.holiday_lights (
  id text primary key default gen_random_uuid()::text,
  name text not null check (char_length(name) between 2 and 120),
  -- shows = big shows & festivals, wichita = houses & streets in Wichita, nearby = the towns around it.
  area text not null check (area in ('shows', 'wichita', 'nearby')),
  address text not null check (char_length(address) between 5 and 200),
  blurb text not null default '' check (char_length(blurb) <= 400),
  hours text not null default '' check (char_length(hours) <= 300),
  cost text not null default '' check (char_length(cost) <= 200),
  radio text check (radio is null or char_length(radio) <= 40),
  website text check (website is null or website ~ '^https?://'),
  lat double precision,
  lng double precision,
  show_from date not null default '2026-11-20',
  show_until date not null,
  active boolean not null default true,
  sort int not null default 0,
  created_at timestamptz not null default now(),
  check (show_until >= show_from)
);

alter table public.holiday_lights enable row level security;
create policy "see active holiday lights" on public.holiday_lights for select using (active or private.is_staff());
create policy "staff manage holiday lights" on public.holiday_lights for all using (private.is_staff()) with check (private.is_staff());

insert into public.holiday_lights (id, name, area, address, blurb, hours, cost, radio, website, show_until, sort) values
  ('botanica-illuminations', 'Illuminations at Botanica', 'shows', '701 N Amidon St, Wichita, KS 67203',
   'Wichita’s biggest light show: 2 million+ lights across the gardens, a 60-foot Mega Tree and the carousel. New this year: Winter Rose Meadow and Tulipscapes.',
   'Nightly 5:30–10pm through Jan. 2 (entry at 5:30, 6:30, 7:30 or 8:30). Closed Christmas Day. Weeknights are calmer.', '$19 adults ($15 members), $12 kids 3–12, 2 and under free', null, 'https://botanica.org/illuminations/', '2027-01-02', 0),
  ('zoo-wild-lights', 'Wild Lights at Sedgwick County Zoo', 'shows', '5555 W Zoo Blvd, Wichita, KS 67212',
   'Giant glowing lantern sculptures of animals, plants and mythical creatures all over the zoo after dark. Rain or shine.',
   'Wed–Sun 6–9pm through Dec. 20', '$19 online Thu–Sun ($17 members), $21 at the gate. Wednesdays $16 with Dillons discount.', null, 'https://scz.org/event/wild-lights', '2026-12-20', 1),
  ('fulton-valley-farms', 'A Country Christmas at Fulton Valley Farms', 'shows', '5079 SW Fulton Rd, Towanda, KS 67144',
   '2 million+ lights along wooded paths set to Christmas music, plus live reindeer, a live Nativity at 7:30 and Santa before Christmas.',
   'Dec. 4–5, 11–12, 18–23 and 26–30, 5:30–9pm (last entry 8:30). No Santa Dec. 26–30.', 'Tickets required (2025 adult price: $15 online)', null, null, '2026-12-30', 2),
  ('cowtown-victorian-christmas', 'Victorian Christmas at Old Cowtown', 'shows', '1865 W Museum Blvd, Wichita, KS 67203',
   'Lamp-lit 1870s streets, carolers, hot chocolate and a whole frontier town dressed for Christmas.',
   'Dec. 4–5 and 11–12, evenings (2025 hours: 6–9pm)', '2025: $15 at the door, free for members. No advance tickets needed.', null, 'https://www.oldcowtown.org', '2026-12-12', 3),
  ('watsons-christmas-express', 'Watson’s Christmas Express', 'shows', '3022 S McLean Blvd, Wichita, KS 67217',
   'Polar Express-style train ride to see Santa at the North Pole, with s’mores and hot chocolate at the campfire. PJs encouraged.',
   'Dec. 4–6, 11–13 and 18–20. Walk-ins 5–6:30pm; VIP time slots 5–8:45pm.', 'Walk-in train ride $18 (+$5 s’mores and cocoa). VIP $20 residents / $25 non-residents.', null, 'https://www.wichita.gov/656/Watsons-Christmas-Express', '2026-12-20', 4),
  ('somewhere-in-winter', 'Somewhere in Winter', 'shows', '250 N St Francis Ave, Wichita, KS 67202',
   'Downtown’s winter festival: a real outdoor ice rink, heated igloos and night markets. Igloos sell out fast.',
   'Nov. 26 – Jan. 2', '2025: free to wander; skating $10 plus $3 skate rental. Book at somewhere-fest.com.', null, 'https://somewhere-fest.com/pages/somewhere-in-winter', '2027-01-02', 5),
  ('old-town-tree', 'Old Town Square Christmas Tree', 'shows', 'Old Town Square, 353 N Mead St, Wichita, KS 67202',
   'A 20-foot Christmas tree anchors Old Town for the season. Pair it with dinner and a walk around the district.',
   'All season', 'Free', null, null, '2027-01-01', 6),
  ('andover-central-park', 'Andover Hometown Christmas & Lights in Central Park', 'shows', '1607 E Central Ave, Andover, KS 67002',
   'Andover’s big night has a 6pm tree lighting, Santa, hay rack rides and s’mores with first responders. The park lights stay up as a drive-through after.',
   'Hometown Christmas: Thu., Dec. 10. Park lights nightly (2025: 5:30–10pm into early January).', 'Free. Canned goods welcome for the Andover Food Bank.', '104.9 FM (2025)', 'https://www.andoverks.gov/456/Hometown-Christmas', '2027-01-04', 7),
  ('augusta-winter-wonderland', 'Ignite Augusta Winter Wonderland', 'shows', '1802 N Meadow Ave, Augusta, KS 67010',
   'Volunteer-run drive-through at Garvin Park with 40+ displays and a 200-foot light tunnel.',
   '2026 dates not posted yet (2025: Sun–Thu 6–9pm, Fri–Sat 6–10pm through Dec. 28)', 'Free, donations accepted', null, null, '2026-12-28', 8),
  ('council-of-hope', 'Council of Hope Light Show', 'shows', '719 N Main St, Garden Plain, KS 67050',
   'A towering show at Beck Field: 75,000+ lights synced to about two hours of Christmas songs and movie soundtracks. On-site parking.',
   'Through Dec. 25. Sun–Thu 6–10pm, Fri–Sat 6–11pm.', 'Free. Donations support Council of Hope’s community space.', null, null, '2026-12-25', 9),
  ('winfield-isle-of-lights', 'Winfield Isle of Lights', 'shows', '200 N Main St, Winfield, KS 67156',
   'Worth the 45-minute drive: a mile-plus, all-volunteer drive-through of Island Park, lit every year since 1993.',
   '2026 dates not posted yet (2025: nightly 6–10pm through Dec. 30)', 'Free, donations appreciated', null, null, '2026-12-30', 10),
  ('candy-cane-lane', 'Candy Cane Lane', 'wichita', '1004 N Azure Cir, Wichita, KS 67235',
   'West Wichita’s most famous street: about 20 houses in Deer Glen (near 119th and Central) with giant candy canes and lights. Cruise slowly.',
   'Nightly, usually 6–10pm (2026 hours not confirmed). Weeknights have less traffic.', 'Free', null, null, '2026-12-31', 11),
  ('reindeer-road', 'Reindeer Road', 'wichita', '941 N Firefly St, Wichita, KS 67235',
   'One street over from Candy Cane Lane: yard after yard of towering handmade reindeer, 8 and 16 feet tall. Do both back to back.',
   'Nightly from dusk (2026 dates not confirmed)', 'Free', null, null, '2026-12-31', 12),
  ('mckinneys', 'Christmas at the McKinneys’', 'wichita', '1462 N Coolidge Ave, Wichita, KS 67203',
   'A North Riverside institution for 25+ years, with an elaborate show set to music.',
   'Nightly from 5:30pm (2026 dates not confirmed)', 'Free. Donations support the Kansas Humane Society and HumanKind Ministries.', '89.7 FM', null, '2026-12-31', 13),
  ('white-tail', 'Christmas on White Tail', 'wichita', '944 N White Tail Cir, Wichita, KS 67206',
   'Red, green and white lights synced to Christmas songs and sports fight songs. Not suitable for buses.',
   'Nightly 5:30–10pm', 'Free', '89.5 FM', null, '2026-12-31', 14),
  ('elizabeth-street', 'Elizabeth Street in Delano', 'wichita', '235 N Elizabeth St, Wichita, KS 67203',
   'A home display in historic Delano. Drive north on Elizabeth and watch from your car.',
   'Nightly, dusk to dawn, through New Year’s', 'Free', null, null, '2027-01-01', 15),
  ('lights-of-midtown', 'The Lights of Midtown', 'wichita', '1350 Wellington Pl, Wichita, KS 67203',
   'A festive display in the heart of Midtown.',
   'Dusk–10pm through Jan. 3', 'Free to drive by', null, null, '2027-01-03', 16),
  ('lights-on-lockwood', 'Lights on Lockwood', 'wichita', '1001 W Lockwood St, Wichita, KS 67217',
   '40,000+ lights in south Wichita, plus a sleigh set up for family photos.',
   'Through Dec. 27. Sun–Thu 6–10pm, Fri–Sat 6–11pm.', 'Free', null, null, '2026-12-27', 17),
  ('marshall-family', 'Marshall Family Christmas Lights', 'wichita', '620 N Stratford Ln, Wichita, KS',
   'East Wichita heavyweight near Central and Rock: 100,000+ lights dancing on 260 channels, going since 2007. Don’t block driveways.',
   'Thanksgiving through Christmas (2026 dates not confirmed)', 'Free', '91.7 FM', null, '2026-12-25', 18),
  ('lights-on-longview', 'Lights on Longview', 'wichita', '3805 E Longview Ln, Wichita, KS',
   'An EDM-style animated show near Kellogg and Hillside: tens of thousands of LEDs synced to Christmas remixes.',
   'Thanksgiving through New Year’s (2025: Sun–Thu 6–10:30pm, Fri–Sat 6–11pm)', 'Free', '106.9 FM', null, '2027-01-01', 19),
  ('christmas-on-westgate', 'Christmas on Westgate', 'wichita', '3720 S Westgate St, Wichita, KS 67215',
   'Pixel light show in southwest Wichita. Request songs on its website.',
   'Daily 5:30–11pm', 'Free', '87.9 FM', null, '2026-12-31', 20),
  ('titus-on-battin', 'Titus Christmas Lights on Battin', 'wichita', '1850 S Battin St, Wichita, KS 67218',
   'Two homes near Mt. Vernon and Oliver with 70,000+ lights, a 20-foot tree, a talking Rudolph and shows that change nightly.',
   'Nightly from 5:30pm', 'Free', '104.1 FM', null, '2026-12-31', 21),
  ('jennie-street', 'Jennie Street Light Show', 'wichita', '11912 W Jennie St, Wichita, KS 67212',
   '20,000+ lights in west Wichita. Pick the next song from your phone on its Remote Falcon page.',
   'Nightly (2026 hours not confirmed)', 'Free', '100.7 FM', 'https://jenniestreetlights.remotefalcon.com', '2026-12-31', 22),
  ('ninth-street-lights', '9th Street Lights', 'wichita', '3821 W 9th St N, Wichita, KS 67203',
   'About 30,000 lights set to music. No show when it’s raining.',
   'Sun–Thu 6–10pm, Fri–Sat 6–11pm', 'Free', '101.7 FM', null, '2026-12-31', 23),
  ('lights-on-45th', 'Lights on 45th', 'wichita', '1802 E 45th St S, Wichita, KS 67216',
   'South Wichita show that runs late, so it’s a good last stop for night owls.',
   'Thanksgiving through New Year’s Day, 6pm–midnight', 'Free', '89.5 FM', null, '2027-01-01', 24),
  ('yosemite-santas', 'Yosemite Santas', 'wichita', '9738 W Yosemite Ct, Wichita, KS',
   'One yard, 30+ inflatable Santas.',
   'Inflated daily 4–11pm', 'Free', null, null, '2026-12-31', 25),
  ('hanneman-lights', 'Hanneman Family Lights', 'nearby', '1620 Oxford Ct, Andover, KS 67002',
   'Two houses, 30,000+ pixel lights, 24 songs and an 18-minute show. Best of Andover 2024 and 2025, plus a national lighting award in 2025.',
   'Nightly through New Year’s. Sun–Thu 5–10pm, Fri–Sat 5–11pm.', 'Free', '89.5 FM', null, '2027-01-01', 26),
  ('magic-of-christmas-goddard', 'Magic of Christmas', 'nearby', '143 E 4th St, Goddard, KS 67052',
   'Computerized show with an animated train, a 25-foot mega tree, drumming soldiers and an animated band. From US-54, turn south at Pizza Hut onto Cedar, go two blocks.',
   'Through Dec. 25, nightly 6–10pm, weather permitting', 'Free', '98.5 FM', null, '2026-12-25', 27),
  ('glennwalds', 'Christmas at the Glennwalds', 'nearby', '108 W Poplar St, Goddard, KS 67052',
   'A Christmas Vacation-themed yard in Goddard. An easy loop with Magic of Christmas and Buesch Lights.',
   '2025 hours: Mon–Thu 5:30–9:30pm, Fri–Sun 5:30–10:30pm', 'Free', null, null, '2026-12-31', 28),
  ('buesch-lights', 'Buesch Lights', 'nearby', '226 S Wellcrest Cir, Goddard, KS 67052',
   'A light show set to music, and the third stop on a Goddard loop.',
   'Sun–Thu 5:30–9:30pm, Fri–Sat 5:30–10:30pm', 'Free', '89.5 FM', null, '2026-12-31', 29),
  ('griswold-rose-hill', 'The Griswold House of Rose Hill', 'nearby', '1610 Tanglewood Rd, Rose Hill, KS 67133',
   'Over the top in the best way: lights and inflatables across the front and back yards, plus fire pits.',
   '2026 hours not confirmed (2025: Sun–Thu 6–10pm, Fri–Sat 6pm–midnight)', 'Free', null, null, '2026-12-31', 30),
  ('lights-on-cassie', 'Lights on Cassie', 'nearby', '4423 N Cassie St, Maize, KS 67101',
   'Musical show in Maize. Request songs at lightsoncassie.com. Dim your headlights and don’t block driveways.',
   'Mon–Thu 5:30–10pm, weekends 5:30–11pm', 'Free', null, null, '2026-12-31', 31),
  ('we-sleigh-park-city', 'We Sleigh Family Lights', 'nearby', '2537 E Ventnor Ct, Park City, KS 67219',
   'Animated RGB light show in Park City.',
   'Nightly 5:30–10pm', 'Free', '100.7 FM', null, '2026-12-31', 32),
  ('lights-in-the-valley', 'Lights in the Valley', 'nearby', '210 Southwind Dr, Valley Center, KS 67147',
   '35,000 lights synced to music: pixel mega trees, leaping arches, snowflakes, a Bethlehem star and a manger scene.',
   'Through New Year’s. Weekdays 5:30–10:30pm, weekends until 11.', 'Free', '88.1 FM', null, '2027-01-01', 33),
  ('snoopy-house-derby', 'Snoopy House of Derby', 'nearby', '563 S Derby Ave, Derby, KS 67037',
   'A light show set to the music of A Charlie Brown Christmas.',
   'Through Dec. 26', 'Free', '89.5 FM', null, '2026-12-26', 34),
  ('lights-on-tawakoni', 'Lights on Tawakoni', 'nearby', '10813 SW Tawakoni Rd, Augusta, KS 67010',
   'About 95,000 lights on nearly 8 acres: a castle, dinosaurs, a stagecoach with six life-size horses and a flying Santa. You can drive up the driveway.',
   'Nightly 5:30–10pm (2025 ran Thanksgiving through Christmas)', 'Free, donations welcome', null, null, '2026-12-25', 35),
  ('chance-family-cheney', 'Chance Family Christmas Drive-Through', 'nearby', '15379 SE 20th St, Cheney, KS 67025',
   'A quarter-mile drive-through on the family’s property, with a barn full of photo props, candy and cocoa. They take letters to Santa.',
   'Nightly through Christmas (2025 schedule)', 'Free. Donations go to the food bank.', null, null, '2026-12-25', 36),
  ('mason-family-haysville', 'Mason Family Christmas', 'nearby', '1316 E Hurley St, Haysville, KS 67060',
   'Home of Nutmeg, a 16-foot reindeer, and a giant selfie bench.',
   'Nightly (2026 hours not confirmed)', 'Free', null, null, '2026-12-31', 37),
  ('sparky-lights-haysville', 'Sparky Lights', 'nearby', '612 Cattail St, Haysville, KS 67060',
   'Lights choreographed to music in Haysville’s Country Lakes neighborhood.',
   'Nightly (2026 hours not confirmed)', 'Free', null, null, '2026-12-31', 38)
on conflict (id) do nothing;

-- The lights' addresses get pins too (only ones still in season and without a pin of their own).
create or replace function public.addresses_to_geocode(max_rows int default 150)
returns table (address_key text, address text)
language sql stable security definer set search_path = public as $$
  with wanted as (
    select e.address from public.events e
    where not e.hidden and e.duplicate_of is null and e.address is not null
      and e.starts_at < now() + interval '60 days' and coalesce(e.ends_at, e.starts_at) > now() - interval '1 day'
    union select w.address from public.weekly_specials w where w.active and not w.pending and w.address is not null
    union select nullif(a.address, '') from public.activities a where a.active
    union select p.address from public.places p where p.status = 'active' and p.lat is null and p.address is not null
    union select h.address from public.holiday_lights h
      where h.active and h.lat is null and h.show_until >= (now() at time zone 'America/Chicago')::date
  )
  select distinct on (private.address_key(w.address)) private.address_key(w.address), w.address
  from wanted w
  left join public.geocodes g on g.address_key = private.address_key(w.address)
  where private.address_key(w.address) is not null
    and (g.address_key is null or (g.lat is null and g.looked_up_at < now() - interval '30 days'))
  order by private.address_key(w.address)
  limit max_rows;
$$;
revoke all on function public.addresses_to_geocode(int) from public, anon, authenticated;
grant execute on function public.addresses_to_geocode(int) to service_role;

-- The map gets a "lights" kind: area, blurb, hours, cost, radio station and website.
create or replace function public.map_items()
returns jsonb language sql stable security definer set search_path = public as $$
  with name_pins as (
    select distinct on (private.biz_key(name)) private.biz_key(name) as k, lat, lng
    from public.places where status = 'active' and lat is not null and private.biz_key(name) is not null
    order by private.biz_key(name), local_pick desc
  ),
  pin as (
    select g.address_key, g.lat, g.lng from public.geocodes g where g.lat is not null
  ),
  items as (
    select 'event' as kind, e.id::text as id, e.title, e.venue, e.address,
      coalesce(g.lat, n.lat) as lat, coalesce(g.lng, n.lng) as lng,
      jsonb_build_object('starts_at', e.starts_at, 'ends_at', e.ends_at, 'all_day', e.all_day, 'time_tbd', e.time_tbd,
        'tags', e.tags, 'calendar_tags', e.calendar_tags,
        -- Only where the app's arts rule reads it: shows the calendar tags Performing Arts or Comedy.
        'description', case when e.calendar_tags && array['Performing Arts', 'Comedy'] then left(e.description, 800) end) as extra
    from public.events e
    left join pin g on g.address_key = private.address_key(e.address)
    left join name_pins n on n.k = private.biz_key(e.venue)
    where not e.hidden and e.duplicate_of is null
      and e.starts_at < now() + interval '8 days'
      and coalesce(e.ends_at, e.starts_at + interval '3 hours') > now()
    union all
    select 'special', w.id::text, w.title, w.venue, w.address,
      coalesce(g.lat, n.lat), coalesce(g.lng, n.lng),
      jsonb_build_object('special_kind', w.kind, 'days', w.days, 'starts', w.starts, 'ends', w.ends, 'details', w.details)
    from public.weekly_specials w
    left join pin g on g.address_key = private.address_key(w.address)
    left join name_pins n on n.k = private.biz_key(w.venue)
    where w.active and not w.pending
    union all
    select 'place', p.id::text, p.name, null, p.address,
      coalesce(p.lat, g.lat), coalesce(p.lng, g.lng),
      jsonb_build_object('cuisine', p.cuisine, 'categories', p.categories, 'place_kind', p.kind, 'local_pick', p.local_pick,
        'chain', p.chain, 'website', p.website)
    from public.places p
    left join pin g on g.address_key = private.address_key(p.address)
    where p.status = 'active'
    union all
    select 'activity', a.id, a.name, null, nullif(a.address, ''),
      coalesce(g.lat, n.lat), coalesce(g.lng, n.lng),
      jsonb_build_object('blurb', nullif(a.blurb, ''), 'kinds', a.kinds, 'website', a.website)
    from public.activities a
    left join pin g on g.address_key = private.address_key(nullif(a.address, ''))
    left join name_pins n on n.k = private.biz_key(a.name)
    where a.active
    union all
    -- Holiday lights while they're in season (Central time).
    select 'lights', h.id, h.name, null, h.address,
      coalesce(h.lat, g.lat), coalesce(h.lng, g.lng),
      jsonb_build_object('area', h.area, 'blurb', nullif(h.blurb, ''), 'hours', nullif(h.hours, ''),
        'cost', nullif(h.cost, ''), 'radio', h.radio, 'website', h.website)
    from public.holiday_lights h
    left join pin g on g.address_key = private.address_key(h.address)
    where h.active and (now() at time zone 'America/Chicago')::date between h.show_from and h.show_until
  )
  select jsonb_build_object(
    'generated_at', now(),
    'items', coalesce(jsonb_agg(to_jsonb(i) - 'extra' || i.extra), '[]'::jsonb)
  )
  from items i
  where i.lat is not null and i.lng is not null;
$$;
revoke all on function public.map_items() from public;
grant execute on function public.map_items() to anon, authenticated;
