-- Menu links for places to eat, and food-truck details on business pages (Jan 2, 2027).
-- menu_url is filled from each restaurant's own website by the find-menus function (menu_source 'website');
-- the owner of a claimed listing, or staff, can change or clear it (menu_source 'owner' / 'staff'), and the
-- job then leaves it alone.
alter table public.places
  add column if not exists menu_url text check (menu_url is null or (menu_url ~* '^https?://' and char_length(menu_url) <= 500)),
  add column if not exists menu_source text check (menu_source is null or menu_source in ('website', 'owner', 'staff')),
  add column if not exists menu_checked_at timestamptz;

/** The owner of a claimed listing (or staff) sets or clears its menu link. Returns the saved link. */
create or replace function public.set_listing_menu(listing_slug text, menu text)
returns text language plpgsql security definer set search_path = '' as $$
declare
  p public.places;
  owner uuid;
  m text := nullif(btrim(coalesce(menu, '')), '');
  staff boolean := private.is_staff();
begin
  select * into p from public.places where slug = listing_slug;
  if p.id is null then raise exception 'Listing not found'; end if;
  -- A branch is owned through its main listing.
  select q.owner_user_id into owner from public.places q
    where q.id = coalesce(p.parent_id, p.id) and q.claim_status = 'claimed';
  if not (staff or (auth.uid() is not null and owner = auth.uid())) then
    raise exception 'Only the owner can change this listing';
  end if;
  if m is not null and m !~* '^https?://' then m := 'https://' || m; end if;
  if m is not null and (char_length(m) > 500 or m !~* '^https?://[^[:space:]/]+\.[^[:space:]]+$') then
    raise exception 'That doesn''t look like a web link';
  end if;
  update public.places set menu_url = m, menu_checked_at = now(),
    menu_source = case when owner = auth.uid() then 'owner' else 'staff' end
  where id = p.id;
  return m;
end $$;
revoke all on function public.set_listing_menu(text, text) from public, anon;
grant execute on function public.set_listing_menu(text, text) to authenticated;

create or replace function public.directory_business(p_slug text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  p public.places;
  twin text;
  me uuid := auth.uid();
  staff boolean := private.is_staff();
  main uuid;
begin
  if not private.directory_open() then return null; end if;
  select * into p from public.places where slug = p_slug;
  if p.id is null then return null; end if;
  if p.redirect_to_slug is not null then return jsonb_build_object('redirect', p.redirect_to_slug); end if;
  if not private.directory_listed(p) then
    -- A second copy of a place (or one only in Explore's hidden list): send people to the copy that's listed.
    select q.slug into twin from public.places q
    where q.id <> p.id and private.directory_listed(q) and p.lat is not null and q.lat is not null
      and abs(q.lat - p.lat) < 0.0007 and abs(q.lng - p.lng) < 0.0009 and private.place_key(q.name) = private.place_key(p.name)
    limit 1;
    return case when twin is null then null else jsonb_build_object('redirect', twin) end;
  end if;
  -- The family this page belongs to: its main listing (itself, or the one it's a branch of).
  main := case when private.directory_branch(p) then p.parent_id else p.id end;
  return private.directory_card(p) || jsonb_build_object(
    'description', p.description, 'email', p.email, 'hours', p.hours, 'opening_hours', p.opening_hours,
    'social', p.social_links, 'cover', p.cover_image_url, 'photos', p.photos, 'deals', p.deals,
    'opened_on', p.opened_on, 'opened_precision', p.opened_precision,
    'claimed', p.claim_status = 'claimed', 'local_pick', coalesce(p.local_pick, false),
    'category_slug', (select c.slug from public.directory_categories c where c.id = p.directory_category_id),
    'also', (select coalesce(jsonb_agg(jsonb_build_object('slug', c.slug, 'name', c.name) order by c.sort), '[]'::jsonb)
             from public.directory_categories c where c.id = any(p.additional_category_ids) and c.active),
    'neighborhood_slug', (select n.slug from public.neighborhoods n where n.id = p.neighborhood_id),
    -- Every location, on a main listing's page (null for a single location).
    'location_list', case when main = p.id and exists (select 1 from public.places k where k.parent_id = p.id and private.directory_listed(k)) then
        (select jsonb_agg(jsonb_build_object(
            'slug', k.slug, 'address', k.address, 'phone', k.phone, 'lat', k.lat, 'lng', k.lng,
            'opening_hours', k.opening_hours, 'website', k.website, 'neighborhood', n.name)
          order by n.name nulls last, k.address nulls last, k.slug)
         from public.places k left join public.neighborhoods n on n.id = k.neighborhood_id
         where (k.id = p.id or k.parent_id = p.id) and private.directory_listed(k)) end,
    -- On a branch's page: its main listing.
    'parent', case when main <> p.id then
        (select jsonb_build_object('slug', m.slug, 'name', m.name,
                  'locations', 1 + (select count(*) from public.places k where k.parent_id = m.id and private.directory_listed(k)))
         from public.places m where m.id = main) end,
    'nearby', (select coalesce(jsonb_agg(private.directory_card(x) order by x.is_featured desc, x.name), '[]'::jsonb)
               from public.places x
               where x.id in (select q.id from public.places q
                              where q.id <> p.id and private.directory_listed(q) and q.directory_category_id = p.directory_category_id
                                and q.neighborhood_id is not distinct from p.neighborhood_id
                                -- Not its own other branches.
                                and q.id <> main and q.parent_id is distinct from main
                              order by coalesce(q.is_featured, false) desc, random() limit 6)),
    'price_monthly', (select s.price_monthly from public.directory_settings s where s.id),
    'food', private.place_is_food(p),
    -- A link to the menu (restaurants), and for food trucks where they usually park.
    'menu_url', case when private.place_is_food(p) then p.menu_url end,
    'truck', 'food_truck' = any (p.categories),
    'usual_spot', case when 'food_truck' = any (p.categories) then p.note end,
    -- The owner of a claimed listing (or staff) can change its menu link.
    'can_edit', staff or coalesce(me is not null and me = (select m.owner_user_id from public.places m
        where m.id = main and m.claim_status = 'claimed'), false),
    'price_votes', (select count(*) from public.place_reviews r where r.place_id = p.id and not r.hidden and r.price is not null),
    -- Most-recommended dishes, spelled the way most people spelled them.
    'dishes', (select coalesce(jsonb_agg(jsonb_build_object('dish', d.dish, 'count', d.n) order by d.n desc, d.dish), '[]'::jsonb)
               from (select mode() within group (order by r.dish) dish, count(*) n
                     from public.place_reviews r where r.place_id = p.id and not r.hidden and r.dish is not null
                     group by lower(r.dish) order by count(*) desc, lower(r.dish) limit 6) d),
    -- Newest first; your own review (and, for staff, hidden ones) included, marked.
    'review_list', (select coalesce(jsonb_agg(jsonb_build_object(
                      'id', r.id, 'rating', r.rating, 'body', r.body, 'dish', r.dish, 'created_at', r.created_at,
                      'visited_on', r.visited_on, 'visited_while_ago', r.visited_while_ago, 'price', r.price,
                      'name', private.review_name(pr.display_name), 'mine', r.user_id = me, 'hidden', r.hidden)
                    order by (r.user_id = me) desc, coalesce(r.visited_on, r.created_at::date) desc, r.created_at desc), '[]'::jsonb)
                    from (select * from public.place_reviews r0
                          where r0.place_id = p.id and (not r0.hidden or r0.user_id = me or staff)
                          order by (r0.user_id = me) desc, coalesce(r0.visited_on, r0.created_at::date) desc, r0.created_at desc limit 40) r
                    left join public.profiles pr on pr.id = r.user_id));
end $$;
