-- One listing per business with every location under it (the way the banks, ALDI and Dillons work), for every chain
-- and local business that was listed more than once: McDonald's, Arby's, Spangles, Freddy's and so on. Each location
-- keeps its own page, address, hours and map pin; the main listing links to the business's own site.
-- Kept apart: businesses that only share a name (the separately owned Great Wall restaurants) and insurance agents
-- who each run their own office under a brand (State Farm, American Family).
-- Also: second copies of one spot point to the listed one, hand-fixed names survive the monthly map syncs, and new
-- locations the syncs add join their business's listing on their own.

alter table public.places add column if not exists name_fixed boolean not null default false;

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
    if old.name_fixed then
      new.name := old.name;
      new.name_fixed := true;
    end if;
  elsif new.categories is distinct from old.categories then
    new.categories_fixed := true;
  end if;
  return new;
end;
$function$;

-- Second copies of one spot: hide them and send their pages to the listed one.
update public.places t set lat = s.lat, lng = s.lng
  from public.places s where t.slug = 'tor-brewing' and s.slug = 'tor-brewing-downtown' and t.lat is null;
update public.places set directory_visible = false, redirect_to_slug = 'tor-brewing' where slug = 'tor-brewing-downtown';
update public.places set directory_visible = false, redirect_to_slug = 'scooters-coffee' where slug = 'scooters';
-- The pharmacy counters inside Walmart stores.
update public.places set directory_visible = false, redirect_to_slug = 'walmart-supercenter-south-wichita' where slug = 'walmart-pharmacy';
update public.places set directory_visible = false, redirect_to_slug = 'walmart-neighborhood-market' where slug = 'walmart-pharmacy-south-wichita';
update public.places set directory_visible = false, redirect_to_slug = 'walmart-neighborhood-market-north-wichita' where slug = 'walmart-pharmacy-north-wichita';
-- A Famous Footwear store had a Sally Beauty link.
update public.places set website = null, website_fixed = true where slug like 'famous-footwear%' and website ilike '%sallybeauty%';

-- Group every listed main listing by business, pick the best-filled one as the main, and put the rest under it.
create temporary table chain_family on commit drop as
with alias(k, fam) as (values
  ('sonicdrivein', 'sonic'), ('pizzahutdelivery', 'pizzahut'), ('scooters', 'scooterscoffee'), ('scootersdrivethrucoffee', 'scooterscoffee'),
  ('freddysfrozencustard', 'freddys'), ('hogwildpitbarbq', 'hogwild'), ('hogwildpitbarbecue', 'hogwild'), ('knollaspizzacafe', 'knollaspizza'),
  ('olivegardenitalianrestaurant', 'olivegarden'), ('firestonecompleteautocare', 'firestone'),
  ('walmartsupercenter', 'walmart'), ('walmartneighborhoodmarket', 'walmart')),
l as (
  select p.id, p.slug, p.address, p.lat, p.website, coalesce(a.fam, private.place_key(p.name)) fam,
    exists (select 1 from public.places c where c.parent_id = p.id) has_kids,
    lower(nullif(substring(p.website from '^https?://([^/?#:]+)'), '')) host
  from public.places p left join alias a on a.k = private.place_key(p.name)
  where p.parent_id is null and private.directory_listed(p)
),
g as (select fam from l group by fam
      having count(*) > 1 and fam not in ('greatwall', 'greatwallrestaurant', 'statefarm', 'americanfamilyinsurance'))
select l.*, row_number() over (partition by l.fam order by has_kids desc, (address is not null) desc, (lat is not null) desc,
                                (website is not null) desc, length(slug), slug) rn
from l join g using (fam);

update public.places p set parent_id = m.id
  from chain_family b join chain_family m on m.fam = b.fam and m.rn = 1
 where p.id = b.id and b.rn > 1;

-- One spelling per business (kept through the map syncs). Walmart's stores keep "Supercenter" / "Neighborhood Market".
with label(fam, name) as (values
  ('sonic', 'Sonic'), ('pizzahut', 'Pizza Hut'), ('scooterscoffee', 'Scooter''s Coffee'), ('oreillyautoparts', 'O''Reilly Auto Parts'),
  ('7brew', '7 Brew'), ('freddys', 'Freddy''s'), ('hogwild', 'Hog Wild Pit Bar-B-Q'), ('knollaspizza', 'Knolla''s Pizza'),
  ('meddys', 'Meddy''s'), ('mokascafe', 'Moka''s Cafe'), ('olivegarden', 'Olive Garden'),
  ('firestone', 'Firestone Complete Auto Care'), ('walmart', 'Walmart'))
update public.places p set name = label.name, name_fixed = true
  from chain_family f join label using (fam)
 where p.id = f.id and (f.fam <> 'walmart' or f.rn = 1);

-- The main listing links to the business's own site (its home page, not one store's page), unless it has a
-- different link of its own (a Facebook page, say) or a page that already covers every location (Cocoa Dolce).
with brand as (
  select fam, mode() within group (order by host) host from chain_family
  where host is not null and host !~ '(facebook|instagram|linktr|order|doordash|grubhub|ubereats|toasttab|yelp|google|square)'
  group by fam
),
site as (
  select fam, host,
    regexp_replace(host, '^(www|locations|restaurants|stores|local|salons|pizza|app)\.', '') apex,
    case when host ~ '^(locations|restaurants|stores|local|salons|pizza|app)\.'
         then 'https://www.' || regexp_replace(host, '^(locations|restaurants|stores|local|salons|pizza|app)\.', '') || '/'
         else 'https://' || host || '/' end home
  from brand
)
update public.places p set website = s.home, website_fixed = true
  from chain_family m join site s using (fam)
 where p.id = m.id and m.rn = 1 and p.slug <> 'cocoa-dolce'
   and (m.host is null
        or regexp_replace(m.host, '^(www|locations|restaurants|stores|local|salons|pizza|app)\.', '') = s.apex);

-- New locations the map syncs add join their business's listing (when it already has locations listed under it):
-- chains the sync recognizes, or a place that links to the same site.
create or replace function private.join_place_family()
returns trigger
language plpgsql
security definer
set search_path to ''
as $function$
begin
  if new.parent_id is not null or new.name is null then return new; end if;
  select coalesce(m.parent_id, m.id) into new.parent_id
  from public.places m
  where private.place_key(m.name) = private.place_key(new.name)
    and (m.parent_id is not null or exists (select 1 from public.places c where c.parent_id = m.id))
    and (coalesce(new.chain, false)
         or lower(substring(new.website from '^https?://([^/?#:]+)')) = lower(substring(m.website from '^https?://([^/?#:]+)')))
  order by (m.parent_id is null) desc
  limit 1;
  return new;
end;
$function$;

create trigger places_join_family before insert on public.places
  for each row execute function private.join_place_family();
