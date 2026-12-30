-- Directory: Old Town takes in the Douglas Avenue strip and St. Francis Street, and a Pool & Spa Services category.
--
-- Old Town's box stopped just north of Douglas and east of the rail line, so Larkspur, Beacon, Wasabi, Emerson
-- Biggin's, Greater Grounds, Bite Me BBQ, Prost, Nortons and Old Mill Tasty Shop all read as Downtown. The Old
-- Town Association's own Eat & Drink list (oldtownwichita.com/eat-drink) counts every one of them as Old Town.
-- New edge: both sides of St. Francis on the west, both sides of Douglas on the south as far east as Washington,
-- and the old box's north and east edges above 1st Street.

insert into public.directory_categories (slug, name, singular_name, grp, description, icon, sort)
values ('pool-spa', 'Pool & Spa Services', 'pool & spa company', 'Home services',
        'Pool builders, pool and hot tub service, and pool supply stores.', '🏊', 84)
on conflict (slug) do nothing;

update public.neighborhoods set boundary = jsonb_build_object('type', 'Polygon', 'coordinates', jsonb_build_array(jsonb_build_array(
  jsonb_build_array(-97.3324, 37.6850), jsonb_build_array(-97.3262, 37.6850), jsonb_build_array(-97.3262, 37.6872),
  jsonb_build_array(-97.3250, 37.6872), jsonb_build_array(-97.3250, 37.6925), jsonb_build_array(-97.3324, 37.6925),
  jsonb_build_array(-97.3324, 37.6850))))
where slug = 'old-town';

-- Re-sort places into neighborhoods; a place that moved gets a fresh slug only if its old one named its old
-- neighborhood (second locations carry the neighborhood in their slug).
do $$
declare r record;
begin
  for r in
    with moved as (
      update public.places p set neighborhood_id = private.neighborhood_for(p.address, p.lat, p.lng)
      where not p.neighborhood_override and p.neighborhood_id is distinct from private.neighborhood_for(p.address, p.lat, p.lng)
      returning p.id, p.slug, p.created_at
    )
    select m.id from moved m
    where exists (select 1 from public.neighborhoods n where m.slug like '%-' || n.slug || '%')
    order by m.created_at, m.id
  loop
    update public.places set slug = null where id = r.id;
  end loop;
end $$;
