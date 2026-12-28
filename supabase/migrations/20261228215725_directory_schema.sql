-- Business directory (Phase 1, private beta): docs/directory-build-prompt.md.
-- The directory is built on public.places, the one list of businesses (no copy):
--   * Food places keep status 'active' / 'hidden' and stay in Explore, the map and search as before.
--   * Shops and services are added with status 'listed': directory only. Explore, the map and search all read
--     status = 'active' (and the public read rule only shows 'active' rows), so they never see them.
-- Categories, neighborhoods and settings get their own tables. Everything directory-only is readable only while
-- private.directory_open(): staff and beta testers now, everyone once directory_settings.live is switched on.

-- places: new kinds, statuses and sources ------------------------------------------------------------------
alter table public.places drop constraint places_kind_check;
alter table public.places add constraint places_kind_check
  check (kind in ('restaurant', 'fast_food', 'cafe', 'dessert', 'pub', 'business'));
alter table public.places drop constraint places_status_check;
alter table public.places add constraint places_status_check check (status in ('active', 'hidden', 'closed', 'listed'));
alter table public.places drop constraint places_source_check;
alter table public.places add constraint places_source_check check (source in ('osm', 'staff', 'submission'));

-- Categories and neighborhoods ------------------------------------------------------------------------------
create table public.directory_categories (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  name text not null,
  singular_name text not null,
  grp text not null,               -- 'Eat & drink', 'Things to do', 'Shopping', …
  parent_id uuid references public.directory_categories (id),  -- cuisine types sit under Restaurants
  description text,
  icon text,
  sort int not null default 0,
  featured_slot_limit int not null default 2,
  active boolean not null default true
);

create table public.neighborhoods (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  name text not null,
  kind text not null check (kind in ('district', 'area', 'suburb')),
  -- Assignment (private.neighborhood_for): a pin inside `boundary` (GeoJSON Polygon, [lng, lat] pairs), checked in
  -- `sort` order so small districts win over the larger areas around them; then `cities` (a suburb named in the
  -- address); then `zips`. 'area' rows with no boundary (East/West/North/South Wichita) catch the rest by direction.
  boundary jsonb,
  cities text[] not null default '{}',
  zips text[] not null default '{}',
  aliases text[] not null default '{}',
  description text,
  sort int not null default 100,
  active boolean not null default true
);

-- Settings (one row) and beta testers ----------------------------------------------------------------------
create table public.directory_settings (
  id boolean primary key default true check (id),
  live boolean not null default false,
  price_monthly numeric(8,2) not null default 29,
  price_yearly numeric(8,2) not null default 290,
  featured_slot_limit int not null default 2,
  neighborhood_min_listings int not null default 5,
  staff_email text,
  quotes_enabled boolean not null default true,
  updated_at timestamptz not null default now()
);
insert into public.directory_settings (id) values (true);

alter table public.profiles add column if not exists beta_tester boolean not null default false;
-- Members can't make themselves testers (or staff): the rule compares the protected columns with what's stored.
drop policy "edit own profile" on public.profiles;
create policy "edit own profile" on public.profiles for update to authenticated
  using (id = auth.uid())
  with check (
    id = auth.uid()
    and role = (select p.role from public.profiles p where p.id = auth.uid())
    and test_account = (select p.test_account from public.profiles p where p.id = auth.uid())
    and beta_tester = (select p.beta_tester from public.profiles p where p.id = auth.uid())
  );

/** Whether this viewer may see the directory: everyone once it's live; staff and beta testers before. */
create or replace function private.directory_open() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select live from public.directory_settings where id), false)
    or private.is_staff()
    or coalesce((select beta_tester from public.profiles where id = auth.uid()), false);
$$;
revoke all on function private.directory_open() from public;
grant execute on function private.directory_open() to anon, authenticated;

alter table public.directory_categories enable row level security;
alter table public.neighborhoods enable row level security;
alter table public.directory_settings enable row level security;
create policy "directory categories while open" on public.directory_categories for select using (private.directory_open());
create policy "staff manage directory categories" on public.directory_categories for all
  using (private.is_staff()) with check (private.is_staff());
create policy "neighborhoods while open" on public.neighborhoods for select using (private.directory_open());
create policy "staff manage neighborhoods" on public.neighborhoods for all
  using (private.is_staff()) with check (private.is_staff());
create policy "staff manage directory settings" on public.directory_settings for all
  using (private.is_staff()) with check (private.is_staff());
revoke all on public.directory_settings from anon;

/** For the app: may this viewer see the directory, and is it live for everyone yet. */
create or replace function public.directory_status() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('open', private.directory_open(),
    'live', coalesce((select live from public.directory_settings where id), false));
$$;
grant execute on function public.directory_status() to anon, authenticated;

-- Directory columns on places ------------------------------------------------------------------------------
alter table public.places
  add column slug text unique,
  add column brand text,
  add column directory_category_id uuid references public.directory_categories (id),
  add column additional_category_ids uuid[] not null default '{}',
  add column neighborhood_id uuid references public.neighborhoods (id),
  add column neighborhood_override boolean not null default false,
  add column short_description text check (short_description is null or char_length(short_description) <= 200),
  add column description text check (description is null or char_length(description) <= 3000),
  add column email text,
  add column logo_url text,
  add column cover_image_url text,
  add column photos jsonb not null default '[]',
  add column hours jsonb,
  add column social_links jsonb not null default '{}',
  add column deals jsonb not null default '[]',
  add column opened_on date,
  add column opened_precision text check (opened_precision in ('year', 'month', 'day')),
  add column opened_source text check (opened_source in ('owner', 'website', 'staff', 'public record')),
  add column claim_status text not null default 'unclaimed'
    check (claim_status in ('unclaimed', 'claim_pending', 'claimed', 'claim_rejected')),
  add column plan text not null default 'free' check (plan in ('free', 'featured_monthly', 'featured_yearly')),
  add column payment_status text not null default 'none'
    check (payment_status in ('none', 'pending_manual', 'active', 'past_due', 'canceled', 'comped')),
  add column is_featured boolean not null default false,
  add column featured_override boolean,           -- staff: true/false forces Featured on or off; null follows the plan
  add column featured_override_reason text,
  add column featured_order int,
  add column featured_since timestamptz,
  add column featured_until date,
  add column owner_user_id uuid references public.profiles (id) on delete set null,
  add column seo_title text,
  add column seo_description text,
  add column listed_at timestamptz not null default now(),
  add column checked_at date,
  add column directory_visible boolean not null default true,
  add column closed_at date,
  add column redirect_to_slug text,
  -- Reserved for Stripe (later; not used in the beta).
  add column stripe_customer_id text,
  add column stripe_subscription_id text,
  add column stripe_price_id text,
  add column current_period_end timestamptz,
  add column cancel_at_period_end boolean;
create index places_directory_category_idx on public.places (directory_category_id);
create index places_neighborhood_idx on public.places (neighborhood_id);
create index places_brand_idx on public.places (lower(brand)) where brand is not null;

-- Neighborhood assignment ----------------------------------------------------------------------------------
/** Whether a point is inside a GeoJSON Polygon (outer ring only; ray casting). */
create or replace function private.point_in_polygon(p_lat double precision, p_lng double precision, p_poly jsonb)
returns boolean language plpgsql immutable set search_path = '' as $$
declare
  ring jsonb := p_poly -> 'coordinates' -> 0;
  n int := jsonb_array_length(coalesce(p_poly -> 'coordinates' -> 0, '[]'));
  inside boolean := false;
  i int; j int;
  xi double precision; yi double precision; xj double precision; yj double precision;
begin
  if p_lat is null or p_lng is null or n < 3 then return false; end if;
  j := n - 1;
  for i in 0 .. n - 1 loop
    xi := (ring -> i ->> 0)::double precision; yi := (ring -> i ->> 1)::double precision;
    xj := (ring -> j ->> 0)::double precision; yj := (ring -> j ->> 1)::double precision;
    if ((yi > p_lat) <> (yj > p_lat)) and (p_lng < (xj - xi) * (p_lat - yi) / nullif(yj - yi, 0) + xi) then
      inside := not inside;
    end if;
    j := i;
  end loop;
  return inside;
end $$;

/**
 * The neighborhood for a place: a suburb named in the address; otherwise the first district or suburb whose
 * boundary holds the pin (Wichita addresses skip suburb boundaries); otherwise a ZIP in the address; otherwise
 * East/West/North/South Wichita by direction from Douglas & Broadway.
 */
create or replace function private.neighborhood_for(p_address text, p_lat double precision, p_lng double precision)
returns uuid language plpgsql stable security definer set search_path = '' as $$
declare
  addr text := lower(coalesce(p_address, ''));
  says_wichita boolean := addr ~ '\mwichita\M';
  zip text := substring(addr from '\m(67\d{3})\M');
  found uuid;
  dx double precision; dy double precision;
begin
  select n.id into found from public.neighborhoods n
    where n.active and n.kind = 'suburb' and exists (select 1 from unnest(n.cities) c where addr ~ ('\m' || lower(c) || '\M'))
    order by n.sort limit 1;
  if found is not null then return found; end if;

  if p_lat is not null and p_lng is not null then
    select n.id into found from public.neighborhoods n
      where n.active and n.boundary is not null and not (says_wichita and n.kind = 'suburb')
        and private.point_in_polygon(p_lat, p_lng, n.boundary)
      order by n.sort limit 1;
    if found is not null then return found; end if;
  end if;

  if zip is not null then
    select n.id into found from public.neighborhoods n where n.active and zip = any (n.zips) order by n.sort limit 1;
    if found is not null then return found; end if;
  end if;

  -- Only places in and around Wichita get a direction (a rough box from Goddard to Andover, Haysville to Park City).
  if p_lat is null or p_lng is null or p_lat not between 37.55 and 37.80 or p_lng not between -97.56 and -97.12 then
    return null;
  end if;
  dx := (p_lng + 97.3355) * 0.79;   -- km-ish east of Broadway (longitude shrinks at this latitude)
  dy := p_lat - 37.6858;            -- north of Douglas
  select n.id into found from public.neighborhoods n
    where n.active and n.slug = case when abs(dx) >= abs(dy) then (case when dx > 0 then 'east-wichita' else 'west-wichita' end)
                                      else (case when dy > 0 then 'north-wichita' else 'south-wichita' end) end;
  return found;
end $$;

-- Web addresses (slugs) ------------------------------------------------------------------------------------
create or replace function private.slugify(p text) returns text
language sql immutable set search_path = '' as $$
  select trim(both '-' from regexp_replace(
    regexp_replace(lower(translate(coalesce(p, ''), 'áàâäãåéèêëíìîïóòôöõúùûüñç’''', 'aaaaaaeeeeiiiiooooouuuunc')),
      '&', ' and ', 'g'),
    '[^a-z0-9]+', '-', 'g'));
$$;

/** A unique slug for a place: its name, then name + neighborhood (chains), then a number. */
create or replace function private.place_slug(p_id uuid, p_name text, p_neighborhood uuid) returns text
language plpgsql stable security definer set search_path = '' as $$
declare
  base text := nullif(left(private.slugify(p_name), 70), '');
  hood text := (select slug from public.neighborhoods where id = p_neighborhood);
  candidate text;
  k int := 2;
begin
  if base is null then base := 'business'; end if;
  candidate := base;
  if exists (select 1 from public.places where slug = candidate and id <> p_id) and hood is not null then
    candidate := base || '-' || hood;
  end if;
  while exists (select 1 from public.places where slug = candidate and id <> p_id) loop
    candidate := base || coalesce('-' || hood, '') || '-' || k;
    k := k + 1;
  end loop;
  return candidate;
end $$;


-- Food places' categories ---------------------------------------------------------------------------------
/** The app's cuisine ids (EAT_CATEGORIES) and the directory category each one belongs to. */
create or replace function private.cuisine_category_map() returns table (cat text, slug text)
language sql immutable set search_path = '' as $$
  values ('mexican','mexican-latin'),('bbq','bbq'),('pizza','pizza'),('burgers','burgers'),('asian','asian'),
    ('breakfast','breakfast'),('sandwiches','sandwiches'),('italian','italian'),('mediterranean','mediterranean'),
    ('indian','indian'),('chicken','chicken'),('steak_seafood','steak-seafood'),('american','american'),
    ('international','international'),('coffee','coffee-shops'),('dessert','bakeries-desserts'),('bar','bars-breweries');
$$;

/** The directory category for a food place, from its kind and the app's cuisine categories. */
create or replace function private.food_category_id(p_kind text, p_categories text[]) returns uuid
language sql stable security definer set search_path = '' as $$
  select dc.id from public.directory_categories dc where dc.slug = case
    when p_kind = 'cafe' or 'coffee' = any (p_categories) then 'coffee-shops'
    when p_kind = 'dessert' or ('dessert' = any (p_categories) and p_kind <> 'restaurant') then 'bakeries-desserts'
    when p_kind = 'pub' then 'bars-breweries'
    else coalesce((select m.slug from unnest(p_categories) with ordinality u(cat, ord)
                     join private.cuisine_category_map() m on m.cat = u.cat
                     where m.slug not in ('coffee-shops', 'bakeries-desserts', 'bars-breweries')
                     order by u.ord limit 1), 'restaurants') end;
$$;

/** A food place's other categories (every cuisine it has), not repeating its main one. */
create or replace function private.food_extra_category_ids(p_categories text[], p_primary uuid) returns uuid[]
language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(dc.id order by dc.sort), '{}') from public.directory_categories dc
    join private.cuisine_category_map() m on m.slug = dc.slug
    where m.cat = any (p_categories) and dc.id is distinct from p_primary;
$$;

/** Keeps a place's neighborhood, slug and Featured flag up to date. */
create or replace function private.places_directory_fields() returns trigger
language plpgsql set search_path = '' as $$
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
  new.is_featured := coalesce(new.featured_override,
    new.claim_status = 'claimed' and new.plan in ('featured_monthly', 'featured_yearly')
      and new.payment_status in ('active', 'comped'));
  return new;
end $$;
create trigger places_directory_fields before insert or update on public.places
  for each row execute function private.places_directory_fields();

-- Seed: categories -----------------------------------------------------------------------------------------
insert into public.directory_categories (slug, name, singular_name, grp, icon, sort) values
  ('restaurants', 'Restaurants', 'Restaurant', 'Eat & drink', '🍽️', 10),
  ('coffee-shops', 'Coffee Shops', 'Coffee shop', 'Eat & drink', '☕', 11),
  ('bakeries-desserts', 'Bakeries & Desserts', 'Bakery', 'Eat & drink', '🧁', 12),
  ('bars-breweries', 'Bars & Breweries', 'Bar', 'Eat & drink', '🍺', 13),
  ('golf', 'Golf', 'Golf course', 'Things to do', '⛳', 20),
  ('pickleball-sports', 'Pickleball & Sports', 'Sports spot', 'Things to do', '🏓', 21),
  ('bowling-arcades', 'Bowling & Arcades', 'Bowling alley or arcade', 'Things to do', '🎳', 22),
  ('museums', 'Museums', 'Museum', 'Things to do', '🏛️', 23),
  ('mini-golf-go-karts', 'Mini Golf & Go-Karts', 'Mini golf or go-kart track', 'Things to do', '🏎️', 24),
  ('jump-climb', 'Jump & Climb', 'Trampoline park or climbing gym', 'Things to do', '🤸', 25),
  ('skating', 'Skating', 'Skating rink', 'Things to do', '⛸️', 26),
  ('movie-theaters', 'Movie Theaters', 'Movie theater', 'Things to do', '🍿', 27),
  ('arts-classes', 'Arts & Classes', 'Studio', 'Things to do', '🎨', 28),
  ('event-venues', 'Event Venues', 'Event venue', 'Things to do', '🎪', 29),
  ('boutiques-clothing', 'Boutiques & Clothing', 'Boutique', 'Shopping', '👗', 30),
  ('gifts-home', 'Gifts & Home', 'Gift shop', 'Shopping', '🎁', 31),
  ('bookstores', 'Bookstores', 'Bookstore', 'Shopping', '📚', 32),
  ('thrift-vintage', 'Thrift & Vintage', 'Thrift store', 'Shopping', '🧥', 33),
  ('jewelry', 'Jewelry', 'Jeweler', 'Shopping', '💍', 34),
  ('florists', 'Florists', 'Florist', 'Shopping', '💐', 35),
  ('garden-centers', 'Garden Centers', 'Garden center', 'Shopping', '🪴', 36),
  ('sporting-goods', 'Sporting Goods', 'Sporting goods store', 'Shopping', '⚾', 37),
  ('specialty-food-grocery', 'Specialty Food & Grocery', 'Grocery store', 'Shopping', '🧺', 38),
  ('liquor-stores', 'Liquor Stores', 'Liquor store', 'Shopping', '🍾', 39),
  ('salons-barbershops', 'Salons & Barbershops', 'Salon', 'Beauty & wellness', '💇', 40),
  ('nail-salons', 'Nail Salons', 'Nail salon', 'Beauty & wellness', '💅', 41),
  ('spas-massage', 'Spas & Massage', 'Spa', 'Beauty & wellness', '💆', 42),
  ('gyms-fitness', 'Gyms & Fitness', 'Gym', 'Beauty & wellness', '🏋️', 43),
  ('yoga-pilates', 'Yoga & Pilates', 'Studio', 'Beauty & wellness', '🧘', 44),
  ('tattoo', 'Tattoo & Piercing', 'Tattoo shop', 'Beauty & wellness', '🖋️', 45),
  ('dentists', 'Dentists', 'Dentist', 'Health', '🦷', 50),
  ('doctors-clinics', 'Doctors & Clinics', 'Clinic', 'Health', '🩺', 51),
  ('chiropractors', 'Chiropractors', 'Chiropractor', 'Health', '🦴', 52),
  ('eye-care', 'Eye Care', 'Eye doctor', 'Health', '👓', 53),
  ('pharmacies', 'Pharmacies', 'Pharmacy', 'Health', '💊', 54),
  ('veterinarians', 'Veterinarians', 'Veterinarian', 'Pets', '🐾', 60),
  ('pet-stores', 'Pet Stores', 'Pet store', 'Pets', '🐶', 61),
  ('pet-grooming-boarding', 'Pet Grooming & Boarding', 'Groomer', 'Pets', '🐩', 62),
  ('auto-repair', 'Auto Repair', 'Auto shop', 'Auto', '🔧', 70),
  ('tires', 'Tires', 'Tire shop', 'Auto', '🛞', 71),
  ('car-washes', 'Car Washes', 'Car wash', 'Auto', '🧽', 72),
  ('car-dealerships', 'Car Dealerships', 'Dealership', 'Auto', '🚗', 73),
  ('contractors', 'Contractors', 'Contractor', 'Home services', '🔨', 80),
  ('plumbing-hvac', 'Plumbing, HVAC & Electrical', 'Plumber', 'Home services', '🚿', 81),
  ('cleaning', 'Cleaning', 'Cleaning service', 'Home services', '🧹', 82),
  ('landscaping', 'Landscaping', 'Landscaper', 'Home services', '🌳', 83),
  ('banks-credit-unions', 'Banks & Credit Unions', 'Bank', 'Professional services', '🏦', 90),
  ('insurance', 'Insurance', 'Insurance agency', 'Professional services', '📄', 91),
  ('real-estate', 'Real Estate', 'Real estate office', 'Professional services', '🏠', 92),
  ('legal', 'Legal', 'Law office', 'Professional services', '⚖️', 93),
  ('accounting', 'Accounting & Tax', 'Accountant', 'Professional services', '🧾', 94),
  ('coworking', 'Coworking', 'Coworking space', 'Professional services', '💻', 95),
  ('childcare-schools', 'Childcare & Schools', 'Childcare center', 'Professional services', '🧒', 96);

-- Cuisine types under Restaurants (the app's EAT_CATEGORIES; coffee, dessert and bar have their own categories).
insert into public.directory_categories (slug, name, singular_name, grp, icon, sort, parent_id)
select v.slug, v.name, v.singular, 'Eat & drink', v.icon, v.sort, (select id from public.directory_categories where slug = 'restaurants')
from (values
  ('mexican-latin', 'Mexican & Latin', 'Mexican restaurant', '🌮', 1),
  ('bbq', 'BBQ', 'BBQ joint', '🍖', 2),
  ('pizza', 'Pizza', 'Pizzeria', '🍕', 3),
  ('burgers', 'Burgers', 'Burger joint', '🍔', 4),
  ('asian', 'Asian', 'Asian restaurant', '🍜', 5),
  ('breakfast', 'Breakfast & Brunch', 'Breakfast spot', '🥞', 6),
  ('sandwiches', 'Sandwiches', 'Sandwich shop', '🥪', 7),
  ('italian', 'Italian', 'Italian restaurant', '🍝', 8),
  ('mediterranean', 'Mediterranean', 'Mediterranean restaurant', '🥙', 9),
  ('indian', 'Indian', 'Indian restaurant', '🍛', 10),
  ('chicken', 'Chicken', 'Chicken place', '🍗', 11),
  ('steak-seafood', 'Steak & Seafood', 'Steakhouse', '🥩', 12),
  ('american', 'American', 'American restaurant', '🍽️', 13),
  ('international', 'International', 'Restaurant', '🌍', 14)
) as v(slug, name, singular, icon, sort);

-- Seed: neighborhoods --------------------------------------------------------------------------------------
-- Boundaries are first drafts (boxes along major streets) for the owner to confirm on a map.
create or replace function private.box(s double precision, w double precision, n double precision, e double precision)
returns jsonb language sql immutable set search_path = '' as $$
  select jsonb_build_object('type', 'Polygon', 'coordinates',
    jsonb_build_array(jsonb_build_array(jsonb_build_array(w, s), jsonb_build_array(e, s), jsonb_build_array(e, n),
      jsonb_build_array(w, n), jsonb_build_array(w, s))));
$$;

insert into public.neighborhoods (slug, name, kind, boundary, cities, zips, sort) values
  -- Small districts first (they sit inside larger ones).
  ('clifton-square', 'Clifton Square', 'district', private.box(37.6840, -97.2925, 37.6880, -97.2870), '{}', '{}', 1),
  ('old-town', 'Old Town', 'district', private.box(37.6864, -97.3305, 37.6925, -97.3250), '{}', '{}', 2),
  ('bradley-fair', 'Bradley Fair', 'district', private.box(37.7015, -97.2530, 37.7230, -97.2262), '{}', '{}', 3),
  ('east-douglas', 'East Douglas', 'district', private.box(37.6825, -97.3250, 37.6905, -97.2994), '{}', '{67214}', 4),
  ('downtown', 'Downtown', 'district', private.box(37.6785, -97.3440, 37.6942, -97.3250), '{}', '{67202}', 5),
  ('delano', 'Delano', 'district', private.box(37.6785, -97.3714, 37.6942, -97.3440), '{}', '{67213,67203}', 6),
  ('riverside', 'Riverside', 'district', private.box(37.6942, -97.3640, 37.7083, -97.3440), '{}', '{}', 7),
  ('midtown', 'Midtown', 'district', private.box(37.6942, -97.3440, 37.7226, -97.3290), '{}', '{}', 8),
  ('college-hill', 'College Hill', 'district', private.box(37.6785, -97.2994, 37.6942, -97.2800), '{}', '{67208,67260}', 9),
  ('crown-heights', 'Crown Heights', 'district', private.box(37.6785, -97.2800, 37.6942, -97.2620), '{}', '{67218}', 10),
  ('planeview', 'Planeview', 'district', private.box(37.6240, -97.2930, 37.6400, -97.2650), '{}', '{}', 11),
  -- Suburbs: named in the address, or a pin inside these rough city boxes.
  ('kechi', 'Kechi', 'suburb', private.box(37.7850, -97.3000, 37.8100, -97.2600), '{Kechi}', '{67067}', 20),
  ('park-city', 'Park City', 'suburb', private.box(37.7850, -97.3600, 37.8300, -97.3000), '{Park City}', '{}', 21),
  ('valley-center', 'Valley Center', 'suburb', private.box(37.8150, -97.4100, 37.8600, -97.3400), '{Valley Center}', '{}', 22),
  ('bel-aire', 'Bel Aire', 'suburb', private.box(37.7450, -97.3000, 37.7850, -97.2200), '{Bel Aire}', '{}', 23),
  ('maize', 'Maize', 'suburb', private.box(37.7600, -97.4900, 37.8000, -97.4400), '{Maize}', '{67101}', 24),
  ('andover', 'Andover', 'suburb', private.box(37.6600, -97.1650, 37.7500, -97.0700), '{Andover}', '{67002}', 25),
  ('goddard', 'Goddard', 'suburb', private.box(37.6300, -97.6100, 37.6900, -97.5400), '{Goddard}', '{67052}', 26),
  ('haysville', 'Haysville', 'suburb', private.box(37.5300, -97.3900, 37.5900, -97.3200), '{Haysville}', '{67060}', 27),
  ('derby', 'Derby', 'suburb', private.box(37.5000, -97.3000, 37.5850, -97.2100), '{Derby}', '{67037}', 28),
  -- The rest of Wichita, by ZIP or by direction from Douglas & Broadway.
  ('east-wichita', 'East Wichita', 'area', null, '{}', '{67206,67207,67220,67226,67228,67230}', 50),
  ('west-wichita', 'West Wichita', 'area', null, '{}', '{67205,67209,67212,67215,67223,67235}', 51),
  ('north-wichita', 'North Wichita', 'area', null, '{}', '{67204,67219}', 52),
  ('south-wichita', 'South Wichita', 'area', null, '{}', '{67210,67211,67216,67217,67221}', 53);

-- Backfill the existing food places ------------------------------------------------------------------------
update public.places set
  directory_category_id = private.food_category_id(kind, categories),
  additional_category_ids = private.food_extra_category_ids(categories, private.food_category_id(kind, categories)),
  directory_visible = status <> 'closed';
-- Neighborhoods and slugs, oldest first so the first location of a name keeps the plain slug (placeholders first,
-- so the order of the update above doesn't matter).
update public.places set slug = 'tmp-' || id::text;
do $$ declare r record; begin
  for r in select id from public.places order by created_at, id loop
    update public.places set slug = null, neighborhood_id = private.neighborhood_for(address, lat, lng) where id = r.id;
  end loop;
end $$;
