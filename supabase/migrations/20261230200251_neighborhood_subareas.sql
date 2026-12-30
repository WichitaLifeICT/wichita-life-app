-- Smaller areas inside a neighborhood: Clifton Square sits inside College Hill, so College Hill's page and count take in
-- Clifton Square's businesses too (Clifton Square keeps its own page). A place keeps its most specific neighborhood.

alter table public.neighborhoods add column parent_id uuid references public.neighborhoods (id) on delete set null;
alter table public.neighborhoods add constraint neighborhoods_parent_not_self check (parent_id <> id);
comment on column public.neighborhoods.parent_id is 'The bigger neighborhood this area sits inside (Clifton Square is in College Hill).';
update public.neighborhoods set parent_id = (select id from public.neighborhoods where slug = 'college-hill')
where slug = 'clifton-square';

create or replace function public.directory_list(p_category text default null, p_neighborhood text default null,
  p_query text default null, p_local boolean default false, p_limit integer default 60, p_offset integer default 0)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  ids uuid[];
  hood uuid;
  hoods uuid[];
  q text := nullif(trim(coalesce(p_query, '')), '');
begin
  if not private.directory_open() then return null; end if;
  if p_category is not null then
    ids := private.directory_category_ids(p_category);
    if ids is null then return jsonb_build_object('total', 0, 'items', '[]'::jsonb); end if;
  end if;
  if p_neighborhood is not null then
    select n.id into hood from public.neighborhoods n where n.slug = p_neighborhood and n.active;
    if hood is null then return jsonb_build_object('total', 0, 'items', '[]'::jsonb); end if;
    -- A neighborhood takes in the smaller areas inside it (College Hill includes Clifton Square).
    hoods := array(select n.id from public.neighborhoods n where n.id = hood or n.parent_id = hood);
  end if;
  -- Searched words match literally (a % or _ in the search isn't a wildcard).
  q := replace(replace(replace(q, '\', '\\'), '%', '\%'), '_', '\_');
  return (
    with m as (
      select p.id, coalesce(p.is_featured, false) featured, (q is not null and p.name ilike q || '%') starts,
             p.featured_order forder, lower(p.name) lname
      from public.places p
      left join public.directory_categories c on c.id = p.directory_category_id
      where private.directory_listed(p)
        -- Branches show under their main listing, except on their own neighborhood's page.
        and (hood is not null or not private.directory_branch(p))
        and (ids is null or p.directory_category_id = any(ids) or p.additional_category_ids && ids)
        and (hood is null or p.neighborhood_id = any(hoods))
        and (not coalesce(p_local, false) or not coalesce(p.chain, false))
        and (q is null or p.name ilike '%' || q || '%' or c.name ilike '%' || q || '%'
             or p.short_description ilike '%' || q || '%' or array_to_string(p.cuisine, ' ') ilike '%' || q || '%')
    ), pg as (
      select * from m order by featured desc, starts desc, forder nulls last, lname
      limit least(greatest(coalesce(p_limit, 60), 1), 200) offset greatest(coalesce(p_offset, 0), 0)
    )
    select jsonb_build_object(
      'total', (select count(*) from m),
      'items', coalesce((select jsonb_agg(private.directory_card(p) order by pg.featured desc, pg.starts desc, pg.forder nulls last, pg.lname)
                         from pg join public.places p on p.id = pg.id), '[]'::jsonb)));
end $$;

/** The directory front page: businesses count once (branches under their main listing); neighborhoods count every
 * location, including the smaller areas inside them. */
create or replace function public.directory_home() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.directory_open() then return null; end if;
  return (
    with every as materialized (select p.id, p.directory_category_id, p.additional_category_ids, p.neighborhood_id, p.parent_id
               from public.places p where private.directory_listed(p)),
    v as materialized (select * from every e where e.parent_id is null or not exists (select 1 from every m where m.id = e.parent_id)),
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
      -- Each neighborhood counts the smaller areas inside it too; `parent` is the one an area sits inside.
      'neighborhoods', (select coalesce(jsonb_agg(jsonb_build_object('slug', n.slug, 'name', n.name, 'kind', n.kind,
                          'parent', par.slug,
                          'count', (select count(*) from every e
                                    where e.neighborhood_id = n.id
                                       or e.neighborhood_id in (select k.id from public.neighborhoods k where k.parent_id = n.id)))
                          order by n.sort), '[]'::jsonb)
                        from public.neighborhoods n left join public.neighborhoods par on par.id = n.parent_id and par.active
                        where n.active)));
end $$;

