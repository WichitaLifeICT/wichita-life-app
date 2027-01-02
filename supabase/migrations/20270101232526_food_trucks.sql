-- Food trucks: their own directory category and a choice in "Where should I eat?" (Jan 1, 2027). A truck has
-- 'food_truck' in places.categories. Trucks move around, so "Anything" and cuisine-only picks skip them; they come
-- up when Food trucks is picked.
insert into public.directory_categories (slug, name, singular_name, grp, icon, sort, description)
select 'food-trucks', 'Food Trucks', 'Food truck', 'Eat & drink', '🚚', 14, 'Local food trucks and trailers, and where to find them.'
where not exists (select 1 from public.directory_categories where slug = 'food-trucks');

/** The app's cuisine ids (EAT_CATEGORIES) and the directory category each one belongs to. */
create or replace function private.cuisine_category_map() returns table (cat text, slug text)
language sql immutable set search_path = '' as $$
  values ('mexican','mexican-latin'),('bbq','bbq'),('pizza','pizza'),('burgers','burgers'),('asian','asian'),
    ('breakfast','breakfast'),('sandwiches','sandwiches'),('italian','italian'),('mediterranean','mediterranean'),
    ('indian','indian'),('chicken','chicken'),('steak_seafood','steak-seafood'),('american','american'),
    ('international','international'),('coffee','coffee-shops'),('dessert','bakeries-desserts'),('bar','bars-breweries'),
    ('food_truck','food-trucks');
$$;

/** The directory category for a food place, from its kind and the app's cuisine categories (trucks first). */
create or replace function private.food_category_id(p_kind text, p_categories text[]) returns uuid
language sql stable security definer set search_path = '' as $$
  select dc.id from public.directory_categories dc where dc.slug = case
    when 'food_truck' = any (p_categories) then 'food-trucks'
    when p_kind = 'cafe' or 'coffee' = any (p_categories) then 'coffee-shops'
    when p_kind = 'dessert' or ('dessert' = any (p_categories) and p_kind <> 'restaurant') then 'bakeries-desserts'
    when p_kind = 'pub' then 'bars-breweries'
    else coalesce((select m.slug from unnest(p_categories) with ordinality u(cat, ord)
                     join private.cuisine_category_map() m on m.cat = u.cat
                     where m.slug not in ('coffee-shops', 'bakeries-desserts', 'bars-breweries', 'food-trucks')
                     order by u.ord limit 1), 'restaurants') end;
$$;

/** A random open place in any of the chosen groups; trucks only when Food trucks is one of them. */
create or replace function public.random_place_in(want_categories text[] default null::text[], local_only boolean default true,
  skip uuid[] default '{}'::uuid[])
returns setof public.places
language sql set search_path to 'public' as $$
  select * from public.places
  where status = 'active'
    and (not local_only or not chain)
    and (coalesce(cardinality(want_categories), 0) = 0 or categories && want_categories)
    and (not ('food_truck' = any (categories)) or 'food_truck' = any (coalesce(want_categories, '{}')))
    and not (id = any (skip))
  order by random() * (case when local_pick then 3 else 1 end) desc
  limit 1;
$$;
