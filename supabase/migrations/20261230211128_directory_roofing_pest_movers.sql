-- Directory: Roofing, Pest Control and Movers categories under Home services. The roofers that were filed under
-- Contractors move to Roofing; the climbing gym and adventure park also show under Jump & Climb; the yoga studio
-- moves to Yoga & Pilates.
insert into public.directory_categories (slug, name, singular_name, grp, description, icon, sort, featured_slot_limit, active)
values
  ('roofing', 'Roofing', 'Roofer', 'Home services', 'Roof replacement, repairs and storm-damage inspections.', '🏠', 85, 2, true),
  ('pest-control', 'Pest Control', 'Pest control company', 'Home services', 'Bugs, termites, rodents and wildlife removal.', '🐜', 86, 2, true),
  ('movers', 'Movers', 'Moving company', 'Home services', 'Local and long-distance movers, packing and storage.', '📦', 87, 2, true)
on conflict (slug) do nothing;

update public.places set directory_category_id = (select id from public.directory_categories where slug = 'roofing')
where slug in ('apple-roofing', 'farha-roofing', 'gary-wilbert-roofing')
  and directory_category_id = (select id from public.directory_categories where slug = 'contractors');

update public.places
set additional_category_ids = array_append(additional_category_ids, (select id from public.directory_categories where slug = 'jump-climb'))
where slug in ('bliss-climbing-and-fitness', 'urban-air-adventure-park')
  and not ((select id from public.directory_categories where slug = 'jump-climb') = any(additional_category_ids));

update public.places set directory_category_id = (select id from public.directory_categories where slug = 'yoga-pilates')
where slug = 'ganesh-yoga-studio';
