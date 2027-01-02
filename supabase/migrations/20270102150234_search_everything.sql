-- Search finds every business in the directory, ranks the best match first, forgives plurals and common
-- other words, and shows a repeating event once (Jan 2, 2027). An outside audit found "plumber" returned nothing
-- (search only looked at restaurants) and "pizza" listed five Sunday football watch parties (tagged pizza)
-- ahead of any pizza place.
-- - Places: every listed directory business (main listings; branches show under them), matched on name,
--   categories, cuisine, neighborhood and short description. id is the listing's slug and url its page in the
--   app, so older app versions open the page too.
-- - Each word also matches its plain form (plumbers -> plumb, breweries -> brewery, tacos -> taco) and a few
--   everyday words for directory categories (electrician -> electrical, vet -> veterinarian, lawyer -> legal).
-- - Rows come back best match first: a name that is the search, starts with it or has every word, then a
--   category match, then matches only in a venue, tag or description. The app shows groups in that order.
-- - A weekly event (the same title again and again) shows once: the next date, with how many more.
-- - Nothing found: a spelling-tolerant pass over business names and event titles: every searched word of 4+
--   letters within one typo (two for 7+ letters) of a word in the name (fuzzystrmatch).

create extension if not exists fuzzystrmatch with schema extensions;

create or replace function private.search_stem(w text)
returns text language sql immutable set search_path = pg_catalog as $$
  select case
    when length(w) >= 5 and w ~ 'ies$' then left(w, -3) || 'y'
    when length(w) >= 8 and w ~ 'ers$' then left(w, -3)
    when length(w) >= 7 and w ~ 'er$' then left(w, -2)
    when length(w) >= 5 and w ~ '(s|sh|ch|x)es$' then left(w, -2)
    when length(w) >= 7 and w ~ 'ing$' then left(w, -3)
    when length(w) >= 4 and w ~ '[^s]s$' then left(w, -1)
    else w end;
$$;

-- Everyday words for what the directory calls something else.
create or replace function private.search_synonyms(w text)
returns text[] language sql immutable set search_path = pg_catalog as $$
  select case w
    when 'electrician' then array['electrical'] when 'electric' then array['electrical']
    when 'hvac' then array['heating', 'air conditioning', 'plumbing, hvac'] when 'ac' then array['hvac', 'air conditioning']
    when 'furnace' then array['hvac', 'heating'] when 'heating' then array['hvac']
    when 'mechanic' then array['auto repair', 'auto shop'] when 'oil' then array['auto repair', 'oil change']
    when 'dentist' then array['dental'] when 'dental' then array['dentist']
    when 'doctor' then array['clinic', 'medical', 'health'] when 'urgent' then array['clinic', 'urgent care']
    when 'vet' then array['veterinar'] when 'lawyer' then array['legal', 'law office', 'attorney'] when 'attorney' then array['legal', 'law office']
    when 'cpa' then array['accounting'] when 'tax' then array['accounting'] when 'accountant' then array['accounting']
    when 'haircut' then array['salon', 'barber'] when 'hair' then array['salon', 'barber'] when 'nail' then array['nail salon']
    when 'massage' then array['spa'] when 'gym' then array['fitness'] when 'workout' then array['fitness', 'gym']
    when 'coffee' then array['cafe', 'espresso'] when 'cafe' then array['coffee']
    when 'barbecue' then array['bbq'] when 'bbq' then array['barbecue']
    when 'beer' then array['brewer', 'bar', 'pub'] when 'brewery' then array['brewer'] when 'pub' then array['bar']
    when 'drink' then array['bar', 'cocktail'] when 'cocktail' then array['bar']
    when 'taco' then array['mexican'] when 'burrito' then array['mexican']
    when 'sushi' then array['japanese'] when 'pho' then array['vietnamese'] when 'ramen' then array['japanese', 'asian']
    when 'dessert' then array['bakeries & desserts', 'ice cream', 'bakery'] when 'donut' then array['doughnut', 'bakery'] when 'doughnut' then array['donut']
    when 'daycare' then array['childcare'] when 'preschool' then array['childcare', 'school']
    when 'flower' then array['florist'] when 'grocery' then array['specialty food'] when 'movie' then array['theater', 'cinema']
    when 'lawn' then array['landscap'] when 'yard' then array['landscap'] when 'maid' then array['cleaning'] when 'housekeeping' then array['cleaning']
    when 'exterminator' then array['pest'] when 'bug' then array['pest'] when 'realtor' then array['real estate']
    when 'moving' then array['mover'] when 'kid' then array['family', 'children', 'childcare']
    else '{}'::text[] end;
$$;

-- The ways one searched word can appear (escaped for LIKE).
create or replace function private.search_alts(w text)
returns text[] language sql immutable set search_path = pg_catalog as $$
  select array(
    select distinct replace(replace(replace(a, '\', '\\'), '%', '\%'), '_', '\_')
    from unnest(array[w, private.search_stem(w)] || private.search_synonyms(w) || private.search_synonyms(private.search_stem(w))) a
    where length(a) > 0);
$$;

-- Every word found (any of its forms) in the text.
create or replace function private.search_has_all(hay text, words jsonb)
returns boolean language sql immutable set search_path = pg_catalog as $$
  select coalesce(hay, '') <> '' and not exists (
    select 1 from jsonb_array_elements(words) w
    where not exists (select 1 from jsonb_array_elements_text(w) a where hay like '%' || a || '%'));
$$;

-- Every searched word is in the name, allowing a typo or two in longer words ("abuleos" finds Abuelo's).
create or replace function private.search_close(name text, ql text)
returns boolean language sql immutable set search_path = pg_catalog as $$
  select btrim(ql) <> '' and not exists (
    select 1 from unnest(regexp_split_to_array(btrim(regexp_replace(lower(ql), '[^a-z0-9 ]+', '', 'g')), '\s+')) qw
    where qw <> '' and not exists (
      select 1 from unnest(regexp_split_to_array(regexp_replace(lower(coalesce(name, '')), '[^a-z0-9 ]+', '', 'g'), '\s+')) nw
      where nw = qw
        or (length(qw) >= 4 and (nw like qw || '%'
          or extensions.levenshtein(qw, nw) <= case when length(qw) >= 7 then 2 else 1 end))));
$$;

create or replace function public.search_all(q text)
returns table (kind text, id text, title text, detail text, url text, starts_at timestamp with time zone)
language sql stable security definer set search_path = public as $$
  with qq as (select lower(btrim(coalesce(q, ''))) as ql),
  ws as (
    select coalesce(jsonb_agg(to_jsonb(private.search_alts(w))), '[]'::jsonb) as words
    from qq, unnest(regexp_split_to_array(regexp_replace(qq.ql, '[^a-z0-9&'' -]+', ' ', 'g'), '\s+')) w
    where length(w) > 0
  ),
  biz as (
    select p.*, c.name as cat_name, n.name as hood_name,
      lower(concat_ws(' ', c.name, c.singular_name,
        (select string_agg(concat_ws(' ', ac.name, ac.singular_name), ' ') from public.directory_categories ac where ac.id = any (p.additional_category_ids)),
        array_to_string(p.cuisine, ' '), replace(array_to_string(p.categories, ' '), '_', ' '))) as cats
    from public.places p
    left join public.directory_categories c on c.id = p.directory_category_id
    left join public.neighborhoods n on n.id = p.neighborhood_id
    where p.slug is not null and private.directory_listed(p) and not private.directory_branch(p)
  ),
  -- Businesses in the directory.
  pl as (
    select 'place' as kind, b.slug as id, b.name as title, concat_ws(' · ', b.cat_name, b.hood_name) as detail,
      'https://app.wichitalifeict.com/biz/' || b.slug as url, null::timestamptz as starts_at,
      case when lower(b.name) = qq.ql then 100 when lower(b.name) like qq.ql || '%' then 90
           when private.search_has_all(lower(b.name), ws.words) then 75 when private.search_has_all(b.cats, ws.words) then 60 else 30 end
        + case when coalesce(b.local_pick, false) then 2 when coalesce(b.chain, false) then 0 else 1 end as score,
      row_number() over (order by b.name) as pos
    from biz b, qq, ws
    where private.search_has_all(lower(concat_ws(' ', b.name, b.cats, b.hood_name, b.short_description)), ws.words)
  ),
  -- Upcoming events; a repeating one once (its next date).
  evm as (
    select distinct on (private.norm_text(e.title)) e.*, count(*) over (partition by private.norm_text(e.title)) - 1 as more
    from public.events e, ws
    where not e.hidden and e.starts_at >= now() - interval '6 hours'
      and private.search_has_all(lower(e.title || ' ' || coalesce(e.venue, '') || ' ' || array_to_string(e.calendar_tags, ' ')), ws.words)
    order by private.norm_text(e.title), e.starts_at
  ),
  ev as (
    select 'event', e.id::text, e.title,
      concat_ws(' · ', nullif(e.venue, ''), case when e.more > 0 then '+' || e.more || case when e.more = 1 then ' more date' else ' more dates' end end),
      e.url, e.starts_at,
      case when lower(e.title) = qq.ql then 95 when private.search_has_all(lower(e.title), ws.words) then 65
           when private.search_has_all(lower(coalesce(e.venue, '')), ws.words) then 35 else 15 end,
      row_number() over (order by e.starts_at)
    from evm e, qq, ws
  ),
  wk as (
    select 'weekly', w.id::text, w.title, w.venue, w.url, null::timestamptz,
      case when private.search_has_all(lower(w.title || ' ' || w.venue), ws.words) then 55 else 25 end, row_number() over (order by w.venue)
    from public.weekly_specials w, ws
    where w.active and private.search_has_all(lower(w.title || ' ' || w.venue || ' ' || replace(w.kind, '_', ' ') || ' ' || coalesce(w.details, '') || ' ' ||
        coalesce((select string_agg(d.name, ' ') from unnest(array['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'])
          with ordinality as d(name, n) where (d.n - 1)::smallint = any (w.days)), '')), ws.words)
  ),
  st as (
    select 'story', s.id, s.title, s.kind, s.url, s.published_at,
      case when private.search_has_all(lower(s.title), ws.words) then 45 else 20 end, row_number() over (order by s.published_at desc)
    from public.posts s, ws
    where not s.hidden and s.kind <> 'spotlight' and private.search_has_all(lower(s.title || ' ' || coalesce(s.subtitle, '')), ws.words)
  ),
  gd as (
    select 'guide', g.id::text, g.title, coalesce(g.summary, ''), g.url, null::timestamptz,
      case when private.search_has_all(lower(g.title), ws.words) then 58 else 28 end, row_number() over (order by g.position)
    from public.guides g, ws
    where g.active and not g.archived and g.source = 'app' and private.search_has_all(lower(g.title || ' ' || coalesce(g.summary, '')), ws.words)
  ),
  jb as (
    select 'job', j.id::text, j.title, j.company, j.url, j.posted_at,
      case when private.search_has_all(lower(j.title), ws.words) then 40 else 18 end, row_number() over (order by j.posted_at desc)
    from public.jobs j, ws
    where j.active and private.search_has_all(lower(j.title || ' ' || j.company), ws.words)
  ),
  hits as (
    select * from pl union all select * from ev union all select * from wk union all select * from st union all select * from gd union all select * from jb
  ),
  -- Nothing at all: maybe a typo. Close business names and event titles.
  fuzzy as (
    select 'place', b.slug, b.name, concat_ws(' · ', b.cat_name, b.hood_name), 'https://app.wichitalifeict.com/biz/' || b.slug, null::timestamptz,
      40, row_number() over (order by b.name)
    from biz b, qq
    where not exists (select 1 from hits) and private.search_close(b.name, qq.ql)
    union all
    select * from (
      select distinct on (private.norm_text(e.title)) 'event', e.id::text, e.title, coalesce(e.venue, ''), e.url, e.starts_at,
        35, 0::bigint
      from public.events e, qq
      where not exists (select 1 from hits) and not e.hidden and e.starts_at >= now() - interval '6 hours'
        and private.search_close(e.title, qq.ql)
      order by private.norm_text(e.title), e.starts_at
    ) fe
  ),
  ranked as (
    select a.*, row_number() over (partition by a.kind order by a.score desc, a.pos) as rn, max(a.score) over (partition by a.kind) as best
    from (select * from hits union all select * from fuzzy) a
  )
  select r.kind, r.id, r.title, r.detail, r.url, r.starts_at
  from ranked r, qq
  where length(qq.ql) >= 2 and r.rn <= case r.kind when 'place' then 8 when 'event' then 6 else 5 end
  order by r.best desc, r.kind, r.score desc, r.rn;
$$;
