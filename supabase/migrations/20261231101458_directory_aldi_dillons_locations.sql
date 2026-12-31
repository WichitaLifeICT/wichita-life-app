-- ALDI and Dillons: one listing each with every store listed under it (the same way as the banks). The main listing
-- keeps its own store in its Locations list and links to the chain's site; each store keeps its own page and store link.

update public.places set name = 'ALDI', website = 'https://www.aldi.us/', website_fixed = true where slug = 'aldi';
update public.places m set name = 'ALDI', parent_id = (select id from public.places where slug = 'aldi')
 where m.slug in ('aldi-derby', 'aldi-north-wichita', 'aldi-south-wichita', 'aldi-east-wichita', 'aldi-west-wichita');

update public.places set website = 'https://www.dillons.com/', website_fixed = true where slug = 'dillons';
update public.places m set parent_id = (select id from public.places where slug = 'dillons')
 where m.slug in ('dillons-west-wichita', 'dillons-west-wichita-2', 'dillons-west-wichita-3', 'dillons-west-wichita-4',
                  'dillons-west-wichita-5', 'dillons-derby', 'dillons-derby-2', 'dillons-north-wichita',
                  'dillons-east-douglas', 'dillons-south-wichita', 'dillons-south-wichita-2', 'dillons-east-wichita',
                  'dillons-east-wichita-2', 'dillons-east-wichita-3', 'dillons-east-wichita-4', 'dillons-marketplace',
                  'dillons-marketplace-andover');
