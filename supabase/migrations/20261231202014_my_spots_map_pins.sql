-- Your spots: each saved place's spot on the map and its category's icon, for the map at the top of the To try and
-- Saved lists (it redraws as places are added or taken off).

create or replace function public.my_spots() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  dir boolean := private.directory_open();
begin
  if me is null then return null; end if;
  return jsonb_build_object(
    'to_try', (select coalesce(jsonb_agg(x.item order by x.saved_at desc), '[]'::jsonb) from (
      select s.created_at saved_at, jsonb_build_object(
        'id', s.id, 'kind', 'place', 'ref_id', p.id, 'name', p.name, 'saved_at', s.created_at,
        'slug', case when dir and private.directory_listed(p) then p.slug end,
        'category', (select c.name from public.directory_categories c where c.id = p.directory_category_id),
        'neighborhood', (select n.name from public.neighborhoods n where n.id = p.neighborhood_id),
        'cuisine', p.cuisine, 'place_kind', p.kind, 'address', p.address, 'phone', p.phone, 'website', p.website,
        'food', private.place_is_food(p),
        'lat', round(p.lat::numeric, 5), 'lng', round(p.lng::numeric, 5), 'chain', coalesce(p.chain, false),
        'icon', (select coalesce(c.icon, pc.icon) from public.directory_categories c
                 left join public.directory_categories pc on pc.id = c.parent_id where c.id = p.directory_category_id)) item
      from public.saved_spots s join public.places p on p.id = s.place_id
      where s.user_id = me and p.closed_at is null and (p.status = 'active' or (dir and private.directory_listed(p)))
      union all
      select s.created_at, jsonb_build_object(
        'id', s.id, 'kind', 'activity', 'ref_id', a.id, 'name', a.name, 'saved_at', s.created_at,
        'about', nullif(a.blurb, ''), 'address', nullif(a.address, ''), 'website', a.website)
      from public.saved_spots s join public.activities a on a.id = s.activity_id
      where s.user_id = me) x),
    'reviews', (select coalesce(jsonb_agg(jsonb_build_object(
        'id', r.id, 'place_id', p.id, 'name', p.name, 'slug', case when dir and private.directory_listed(p) then p.slug end,
        'category', (select c.name from public.directory_categories c where c.id = p.directory_category_id),
        'neighborhood', (select n.name from public.neighborhoods n where n.id = p.neighborhood_id),
        'rating', r.rating, 'body', r.body, 'dish', r.dish, 'price', r.price, 'visited_on', r.visited_on,
        'created_at', r.created_at, 'hidden', r.hidden)
      order by coalesce(r.visited_on, r.created_at::date) desc, r.created_at desc), '[]'::jsonb)
      from public.place_reviews r join public.places p on p.id = r.place_id
      where r.user_id = me));
end $$;
revoke all on function public.my_spots() from public, anon;
grant execute on function public.my_spots() to authenticated;
