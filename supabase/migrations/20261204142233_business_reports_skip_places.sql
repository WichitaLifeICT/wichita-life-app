-- Business reports skip "venues" that aren't a business: the city itself, online, various places.
create or replace function private.biz_key(name text)
returns text language sql immutable as $$
  select case when k in ('wichita', 'wichitaks', 'wichitakansas', 'downtownwichita', 'online', 'virtual', 'various',
                         'variouslocations', 'multiplelocations', 'tba', 'tbd', 'citywide')
              then null else k end
  from (select nullif(regexp_replace(regexp_replace(lower(coalesce(name, '')), '^\s*the\s+', ''), '[^a-z0-9]+', '', 'g'), '') as k) x
$$;

delete from public.business_reports where private.biz_key(business) is null;
