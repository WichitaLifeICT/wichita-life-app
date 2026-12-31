-- Hand-checked name, address, pin and phone stay put: the monthly OpenStreetMap syncs refresh those for places that
-- came from the map, which would undo a correction. details_fixed works like website_fixed (kept by the same trigger).
-- Then the Dec 31, 2026 corrections (checked against each place's own page or listing and a second source).

alter table public.places add column if not exists details_fixed boolean not null default false;

create or replace function private.keep_fixed_place_website()
returns trigger
language plpgsql
set search_path to 'public'
as $function$
begin
  -- Sync updates always set a new synced_at; staff edits don't.
  if new.synced_at is distinct from old.synced_at then
    if old.website_fixed then
      new.website := old.website;
      new.website_fixed := true;
    end if;
    if old.categories_fixed then
      new.categories := old.categories;
      new.categories_fixed := true;
    end if;
    if old.details_fixed then
      new.name := old.name;
      new.address := old.address;
      new.lat := old.lat;
      new.lng := old.lng;
      new.phone := old.phone;
      new.details_fixed := true;
    end if;
  elsif new.categories is distinct from old.categories then
    new.categories_fixed := true;
  end if;
  return new;
end;
$function$;

-- Wrong street numbers.
update public.places set address = '132 N St Francis St, Wichita, KS 67202', lat = 37.686690, lng = -97.331568,
  website = 'https://biteme-bbq.com/', website_fixed = true, details_fixed = true
 where slug = 'bite-me-bbq';
update public.places set address = '909 E Douglas Ave, Wichita, KS 67202', lat = 37.686025, lng = -97.327337, details_fixed = true
 where slug = 'beacon-restaurant';
update public.places set address = '608 E Douglas Ave, Wichita, KS 67202', lat = 37.686109, lng = -97.331476,
  website = 'https://barleycornswichita.com/', website_fixed = true, phone = '(316) 866-6792', details_fixed = true
 where slug = 'john-barleycorns-rock-and-roll-hall';
update public.places set name = 'Wasabi Hinkaku', address = '912 E Douglas Ave, Wichita, KS 67202', lat = 37.686140, lng = -97.327300,
  website = 'https://wasabiwichita.com/', website_fixed = true, phone = '(316) 927-3524', details_fixed = true
 where slug = 'wasabi';

-- Moved (Sept 2026): Fish And More is on East Harry now.
update public.places set address = '4857 E Harry St, Wichita, KS 67218', lat = 37.664624, lng = -97.278650, details_fixed = true
 where slug = 'fish-and-more';

-- Pins for the two Taqueria El Fogon locations (both open).
update public.places set lat = 37.667563, lng = -97.290040 where slug = 'taqueria-el-fogon' and lat is null;
update public.places set lat = 37.729960, lng = -97.344727 where slug = 'taqueria-el-fogon-north-wichita' and lat is null;

-- Closed: Mead Street Gallery and Gifts.
update public.places set status = 'hidden', directory_visible = false, note = 'Closed (checked Dec 31, 2026)', closed_at = coalesce(closed_at, now())
 where slug = 'mead-street-gallery-and-gifts';
