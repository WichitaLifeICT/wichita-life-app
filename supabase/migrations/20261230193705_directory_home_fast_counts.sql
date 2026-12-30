-- The directory front page took about 7 seconds: each category's id list was worked out again for every listed
-- place (68 categories x 1,472 places, twice). Working each list out once brings it to about 50 ms, well inside the
-- 3-second limit for visitors without an account (preview links).
create or replace function public.directory_home() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.directory_open() then return null; end if;
  return (
    with v as materialized (select p.id, p.directory_category_id, p.additional_category_ids, p.neighborhood_id
               from public.places p where private.directory_listed(p)),
    cats as materialized (select c.id, c.slug, c.name, c.grp, c.icon, c.sort, c.parent_id,
                                 private.directory_category_ids(c.slug) a
               from public.directory_categories c where c.active)
    select jsonb_build_object(
      'total', (select count(*) from v),
      'settings', (select jsonb_build_object('live', s.live, 'price_monthly', s.price_monthly, 'price_yearly', s.price_yearly,
                     'neighborhood_min', s.neighborhood_min_listings) from public.directory_settings s where s.id),
      'categories', (select coalesce(jsonb_agg(jsonb_build_object(
                       'slug', c.slug, 'name', c.name, 'group', c.grp, 'parent', par.slug, 'icon', c.icon,
                       'count', (select count(*) from v where v.directory_category_id = any(c.a) or v.additional_category_ids && c.a))
                     order by c.sort, c.name), '[]'::jsonb)
                     from cats c
                     left join public.directory_categories par on par.id = c.parent_id),
      'neighborhoods', (select coalesce(jsonb_agg(jsonb_build_object('slug', n.slug, 'name', n.name, 'kind', n.kind,
                          'count', (select count(*) from v where v.neighborhood_id = n.id)) order by n.sort), '[]'::jsonb)
                        from public.neighborhoods n where n.active)));
end $$;
