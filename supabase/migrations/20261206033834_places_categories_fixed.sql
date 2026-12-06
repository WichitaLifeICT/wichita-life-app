-- Restaurant food types ("categories": the Burgers, Pizza… chips in "Where should I eat?") set by hand now
-- survive the monthly OpenStreetMap sync, the way fixed websites do. Any edit to a place's food types that
-- isn't the sync (Staff tools → Restaurants, or a fix like the ones below) marks it categories_fixed, and
-- the sync then keeps them.
--
-- Also a check of every restaurant on the list (Dec 6, 2026), after FioRito Ristorante came up for
-- "American + Burgers": OpenStreetMap's "regional" (as in regional Italian) had counted as American.
-- Duplicates hidden, missing or wrong food types set, national chains marked as chains.

alter table public.places add column categories_fixed boolean not null default false;

-- Same trigger as before (places_keep_fixed_website), now covering food types too.
create or replace function private.keep_fixed_place_website()
returns trigger
language plpgsql
set search_path = public
as $$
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
  elsif new.categories is distinct from old.categories then
    new.categories_fixed := true;
  end if;
  return new;
end;
$$;
revoke execute on function private.keep_fixed_place_website() from public, anon, authenticated;

-- The same restaurant twice (OpenStreetMap had its building and a point inside it, or a misspelling).
-- The copy with the better details stays.
update public.places set status = 'hidden' where id in (
  '570a4238-e2c0-468f-9675-4bfde80679ce', -- Bionic Burger, 2404 S Meridian
  '63aac8c8-8ca6-4edb-9e35-3c7d68d3adf1', -- Pollo Express, 2501 W Pawnee
  'cfef36d5-7468-4409-b12b-21fb1ad39866', -- MilkFloat, 535 W Douglas
  'e78a8802-1041-43d3-9539-6d9ab4302d29', -- The Easy Egg Breakfast & Lunch, N Rock Rd
  '1fac5de8-844a-4b1a-aec1-d1e29be418b9'  -- "Alberto Bistro" = Albero Bistro, N Greenwich Rd
);

-- Food types: wrong ones fixed, missing ones filled in where the name or menu makes it plain.
-- Places that fit no chip (French, Ethiopian, bars…) stay without one: they come up for "Anything".
update public.places p set categories = v.cats
from (values
  ('4a554569-cef1-4e9f-936f-a9d6c7db944d'::uuid, '{italian}'::text[]),            -- FioRito Ristorante (was also American)
  ('8bec7d2b-8448-45c0-89ad-29885b4a38e3', '{bbq}'),                               -- Two Brothers BBQ East (was American)
  ('b2c80c12-4f9a-4c03-9570-709fd5a4c636', '{bbq}'),                               -- Two Brothers BBQ West
  ('f0a21c7f-e67a-4be6-82bb-2633fd06c25d', '{bbq}'),                               -- Two Brothers BBQ Woodlawn
  ('11e808f7-e89f-4ee0-bf5f-4867020aa29b', '{burgers,american}'),                  -- Black Bird Burger
  ('85dfc3e5-b713-4680-ab6b-50be1910d537', '{burgers,dessert}'),                   -- Freddy's Frozen Custard
  ('fda63a6b-ed0c-44b5-8a46-62622104821a', '{asian,sandwiches}'),                  -- Kimlan Sandwiches
  ('c5afba40-adb9-4edb-a04f-bd95b92e041c', '{dessert,burgers}'),                   -- Yo-B Yogurt & Burgers
  ('11d9cc2e-4635-44e6-a796-f1b30183f1e6', '{coffee,dessert}'),                    -- Milkfloat (its twin had dessert)
  ('af35aad1-224b-4fdd-8657-dbbd40818684', '{breakfast}'),                         -- Big Biscuit
  ('baf446df-ec15-4c01-9ab4-816b60341193', '{burgers}'),                           -- Bionic Burger, N Ridge Rd
  ('981906dd-ff68-4e0a-8dbb-a01ef9e5a9eb', '{american}'),                          -- Bricktown Brewery, N Rock Rd
  ('dd1b070d-418f-48de-a71a-58f022781bff', '{chicken}'),                           -- Chick'N Max
  ('628ace7e-3d1d-4a12-8c0a-5274b4f05b2c', '{american}'),                          -- Country Cafe
  ('ec50fb06-72e0-4526-b469-7746987c3195', '{breakfast}'),                         -- The Easy Egg Breakfast & Lunch
  ('0be1bd4b-c8e8-462b-a864-3fe7baa59460', '{breakfast}'),                         -- Eggcetera
  ('5dfd411f-2f82-44ff-ba78-064e9b612761', '{mexican,steak_seafood}'),             -- El Capitan Seafood and Grill
  ('92b595c5-bf8e-468b-afed-7ef7e7c4932b', '{mexican}'),                           -- El Mexico Cafe
  ('bea49e9a-a78d-43fd-a8dd-6c81e394cc7b', '{dessert}'),                           -- Funky Monkeys Shaved Ice
  ('9ee62dc9-af64-4bc5-87e5-651b5fcf2661', '{dessert}'),                           -- Funky Monkeys Shaved Ice
  ('afe8dfad-1d63-4d73-95aa-88356bf9863f', '{dessert}'),                           -- Funky Monkeys Shaved Ice
  ('cd2c1f99-b1df-4719-9178-4a197bd7133b', '{pizza}'),                             -- Gambino's Pizza
  ('3a7cb1a4-4c59-4998-bf5b-3d3fde940cc7', '{mexican}'),                           -- Goyo's Mexican Fast Food
  ('ffdb4eb3-c57b-4bde-ac41-353c9c4ec503', '{sandwiches}'),                        -- Great Harvest Bread Co
  ('b38edf5d-9ebc-4b3d-b342-dc7d6863a0f0', '{asian}'),                             -- Gyoza Bar
  ('81b39079-279b-4596-a80e-5264699e7a0f', '{american}'),                          -- Harry's Uptown Bar & Grill
  ('58271011-4339-4287-9647-4c25717b63db', '{asian}'),                             -- Hibachi Boy
  ('462adcec-34a0-4cc5-886e-4ca598aee396', '{pizza,italian}'),                     -- Il Vicino
  ('ddd2a042-9907-4cd8-8fa3-f7ac30b3fef9', '{asian}'),                             -- Izumi Sushi & Hibachi
  ('23fcd4f1-428b-43d3-ba36-262cdb810119', '{pizza}'),                             -- Knolla's Pizza Cafe
  ('b63a62cb-03f7-45bc-9473-ae032d3e5fd7', '{sandwiches}'),                        -- M & M Bierock
  ('369e86da-b006-4d68-9fce-08e95c8789e8', '{sandwiches}'),                        -- M. I. F. Deli
  ('039412de-65d6-4d9c-8ce5-cf92346eab02', '{asian}'),                             -- Manna Wok
  ('865cecdf-ef62-4342-bc77-a9cd2a5622c3', '{mediterranean}'),                     -- Meddys, downtown
  ('624d9115-10f4-4399-b4b4-f1c4b13d090c', '{mexican}'),                           -- Molino's
  ('fc5fe4c6-51be-4e8a-99fd-c42d5b44c211', '{sandwiches}'),                        -- Mr. Goodcents
  ('f461e584-481f-4188-a97d-397ab40e6f3b', '{breakfast,american}'),                -- North Broadway Diner
  ('a3da3335-e9aa-4f9b-9f23-a4d76a430182', '{burgers}'),                           -- NuWAY Burgers, W Central
  ('4d26b114-943a-49fe-906b-c489dd1f660d', '{italian}'),                           -- Olive Garden
  ('cdbb260c-7fe0-4564-a713-bb1444804dfd', '{pizza}'),                             -- Picasso's Pizzeria
  ('6011883e-9d58-4ac4-8fb9-ae7e44599264', '{mexican}'),                           -- Playa Azul
  ('c6e3769c-54fa-44a8-98b0-6e7ba3230638', '{asian}'),                             -- Saigon
  ('8f38222d-e8da-491d-a34e-cc94b7ca0bd9', '{burgers}'),                           -- Spangles
  ('3378ad88-782a-4773-a829-801ae9d62de4', '{burgers}'),                           -- Spangles
  ('b4ab6342-50bc-4e6f-833f-9c08bc98c72a', '{burgers}'),                           -- Spangles
  ('074824c3-9905-4054-9974-dd416f1bc0f8', '{american}'),                          -- Spears Restaurant
  ('5c53e2e1-f666-4d64-9640-011eee07a4a6', '{mexican}'),                           -- Taco Shop
  ('bba8a14a-43c7-4ca4-85c8-a8d01e64e6ef', '{mexican}'),                           -- Taco Shop
  ('9ad6efff-91f4-48f4-81f3-08936cf0a7f8', '{mexican,steak_seafood}'),             -- Tacos Y Mariscos Guadalajara
  ('c9082b24-a0a6-43fb-aba1-2d081ab4094c', '{sandwiches}'),                        -- Tanya's Soup Kitchen
  ('939a555e-3ac5-47c0-b94f-adf2e068b5ad', '{mexican}'),                           -- Taqueria La Authentica
  ('d88577f8-7f7d-4082-a7ef-88ca5e1b591e', '{pizza}'),                             -- The Depot Pizza & Taps
  ('cfe15cd6-ea0d-4315-96e0-36e42d896035', '{american}'),                          -- The Hill Bar & Grill
  ('f03ddf4f-b829-49f8-979f-bc417a8bc0e3', '{burgers,american}'),                  -- Ty's Diner
  ('8d6fb7cb-e7c6-4d21-a05d-6865a6964722', '{american,steak_seafood}'),            -- Walk-On's Sports Bistreaux
  ('c74a3ee0-acee-4537-ad60-79b9ebcd8567', '{pizza,burgers}'),                     -- Wichita Brewing Company, W 13th
  ('51116186-7631-4d72-8b57-dff9a5d44b9f', '{pizza}'),                             -- Ziggy's Pizza
  ('cfea9fe5-9bcf-4806-baca-0f447ba3fec1', '{pizza}')                              -- Ziggy's Pizza
) as v(id, cats)
where p.id = v.id;

-- National and out-of-town chains that came in without a chain tag. They stay on the list but only come
-- up when "Local spots only" is off. Staff can flip any back (Staff tools → Restaurants).
update public.places set chain = true where id in (
  '4d26b114-943a-49fe-906b-c489dd1f660d', -- Olive Garden
  '13254be0-adab-4955-823b-9ad6c2f4369f', -- Carrabba's
  '955f8931-f519-49f9-aaab-78c948b7a735', -- Sonic Drive-In
  'd93a57d9-3aea-44d5-8a87-ac0952122878', -- 7 Brew
  'a2f97090-f04b-42f0-b33e-802f8213256a', -- Scooter's
  '5e157bc6-6405-49ea-9cc7-2d775d2c8a86', -- Scooter's
  '1af5fce4-4263-4672-8c94-485b791587b9', -- Ziggi's Coffee
  '8d6fb7cb-e7c6-4d21-a05d-6865a6964722', -- Walk-On's
  '566a53af-3892-4a09-9d08-c56263c054d1', -- Abuelo's
  'af35aad1-224b-4fdd-8657-dbbd40818684', -- Big Biscuit
  'ffdb4eb3-c57b-4bde-ac41-353c9c4ec503', -- Great Harvest Bread Co
  '0932e711-8eeb-40af-8466-58d3ce50bc1d', -- Jose Peppers
  'fc5fe4c6-51be-4e8a-99fd-c42d5b44c211', -- Mr. Goodcents
  '3087c8da-6272-4fbd-a7eb-6922dee2237c', -- Mr. Goodcents
  '19ac1875-2e75-4b6e-9768-6fb4e1cf8f94', -- Bricktown Brewery
  '981906dd-ff68-4e0a-8dbb-a01ef9e5a9eb', -- Bricktown Brewery
  'e04a45b3-354b-4d7d-9cf2-cdb4f9b26995'  -- Louisiana's Famous Fried Chicken
);
