-- Two more food types (Dec 7, 2026): International (French, German, Ethiopian… which had no chip, so they
-- vanished as soon as you picked one) and Pubs & bar food (every pub, and breweries). The monthly sync
-- now sets them itself (sync-places, categoriesFor), so places it tags this way stay unlocked.
-- Then a hand check of the 21 places that had no food type at all.

-- What the sync would add now, without locking anything that wasn't locked already.
create temp table food_was_fixed on commit drop as select id, categories_fixed from public.places;

update public.places p set categories = (
  select array(select distinct c from unnest(p.categories || x.add) c order by c)
  from (select array_remove(array[
    case when p.cuisine && array['french','german','ethiopian','eritrean','african','somali','caribbean','jamaican','brazilian',
      'argentinian','spanish','tapas','european','polish','russian','ukrainian','czech','bosnian','afghan'] then 'international' end,
    case when p.kind = 'pub' or p.cuisine && array['pub','bar','brewery','gastropub','sports_bar','beer'] then 'bar' end
  ], null) add) x
)
where p.kind = 'pub'
   or p.cuisine && array['french','german','ethiopian','eritrean','african','somali','caribbean','jamaican','brazilian',
      'argentinian','spanish','tapas','european','polish','russian','ukrainian','czech','bosnian','afghan',
      'pub','bar','brewery','gastropub','sports_bar','beer'];

update public.places p set categories_fixed = false
from food_was_fixed w where w.id = p.id and not w.categories_fixed and p.categories_fixed;

-- By hand (these stay as set: OpenStreetMap has no food type for them).
update public.places set categories = '{mexican}' where status = 'active' and name = 'Gabby''s Peruvian Restaurant';
update public.places set categories = '{dessert,international}' where status = 'active' and name = 'La Galette Cafe';
update public.places set categories = '{breakfast,coffee,sandwiches}' where status = 'active' and name = 'Larcher''s Market';
update public.places set categories = '{american}' where status = 'active' and name = 'The Belmont';
update public.places set categories = '{asian,burgers}' where status = 'active' and name = 'Sharky''s Island Bites';
update public.places set categories = '{mediterranean}' where status = 'active' and name = 'YaYa''s Euro Bistro';
update public.places set categories = '{coffee}' where status = 'active' and name = 'Just a Sip';
update public.places set categories = '{bar}' where status = 'active' and name = 'The Sandbox at Derby';

-- Snack stands inside Sedgwick County Zoo (zoo admission needed), not restaurants to go to.
update public.places set status = 'hidden', note = 'Inside Sedgwick County Zoo (needs zoo admission).'
where status = 'active' and osm_id in ('way/470234627', 'way/1323274787', 'way/470234608', 'way/470234612', 'way/1323498878');
