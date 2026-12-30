-- Pins for the directory map: every listed location with a map pin (bank branches each get their own), narrowed
-- the same way the lists are (category, neighborhood including the areas inside it, Locally owned), or one
-- business with all its locations. Open to the same people as the directory.
create or replace function public.directory_map(p_category text default null, p_neighborhood text default null,
  p_local boolean default false, p_business text default null)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  ids uuid[];
  hood uuid;
  hoods uuid[];
  fam uuid;
begin
  if not private.directory_open() then return null; end if;
  if p_category is not null then
    ids := private.directory_category_ids(p_category);
    if ids is null then return jsonb_build_object('items', '[]'::jsonb); end if;
  end if;
  if p_neighborhood is not null then
    select n.id into hood from public.neighborhoods n where n.slug = p_neighborhood and n.active;
    if hood is null then return jsonb_build_object('items', '[]'::jsonb); end if;
    hoods := array(select n.id from public.neighborhoods n where n.id = hood or n.parent_id = hood);
  end if;
  if p_business is not null then
    -- A branch's map is its whole family: the main listing and every branch.
    select case when private.directory_branch(p) then p.parent_id else p.id end into fam
    from public.places p where p.slug = p_business and private.directory_listed(p);
    if fam is null then return jsonb_build_object('items', '[]'::jsonb); end if;
  end if;
  return (
    select jsonb_build_object('items', coalesce(jsonb_agg(jsonb_build_object(
             'slug', p.slug, 'name', p.name,
             'lat', round(p.lat::numeric, 5), 'lng', round(p.lng::numeric, 5),
             'category', c.name, 'icon', coalesce(c.icon, pc.icon),
             'neighborhood', n.name, 'address', p.address,
             'local', not coalesce(p.chain, false), 'featured', coalesce(p.is_featured, false))
           order by coalesce(p.is_featured, false) desc, lower(p.name)), '[]'::jsonb))
    from public.places p
    left join public.directory_categories c on c.id = p.directory_category_id
    left join public.directory_categories pc on pc.id = c.parent_id
    left join public.neighborhoods n on n.id = p.neighborhood_id
    where private.directory_listed(p)
      and p.lat is not null and p.lng is not null
      and (ids is null or p.directory_category_id = any(ids) or p.additional_category_ids && ids)
      and (hoods is null or p.neighborhood_id = any(hoods))
      and (not coalesce(p_local, false) or not coalesce(p.chain, false))
      and (fam is null or p.id = fam or (p.parent_id = fam and private.directory_branch(p))));
end $$;

revoke execute on function public.directory_map(text, text, boolean, text) from public;
grant execute on function public.directory_map(text, text, boolean, text) to anon, authenticated;
