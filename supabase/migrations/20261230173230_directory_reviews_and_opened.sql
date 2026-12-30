-- Directory: member reviews with a recommended dish at places to eat and drink, and how precise an opening
-- date is (a full date, just the month, or just the year).
--
-- One review per member per spot (stars required; words and a dish optional), editable and deletable by its
-- author. Staff can hide a review; members can't hide or unhide their own. Reviews open with the directory
-- (staff and beta testers until launch) and only for food and drink spots. Business pages read them through
-- directory_business(); lists show the star average.

alter table public.places add column if not exists opened_precision text
  check (opened_precision in ('day', 'month', 'year'));
comment on column public.places.opened_on is 'When it opened. With opened_precision month or year, only that part is known (the rest is the 1st / Jan 1).';

/** Places to eat and drink: restaurants, cafés, bars from Explore, and businesses filed under Eat & drink. */
create or replace function private.place_is_food(p public.places) returns boolean
language sql stable security definer set search_path = '' as $$
  select p.kind <> 'business'
    or exists (select 1 from public.directory_categories c where c.id = p.directory_category_id and c.grp = 'Eat & drink');
$$;

create table public.place_reviews (
  id uuid primary key default gen_random_uuid(),
  place_id uuid not null references public.places (id) on delete cascade,
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  rating smallint not null check (rating between 1 and 5),
  body text check (char_length(body) <= 1000),
  dish text check (char_length(dish) <= 80),
  hidden boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (place_id, user_id)
);
create index place_reviews_place on public.place_reviews (place_id) where not hidden;

alter table public.place_reviews enable row level security;
create policy "own reviews" on public.place_reviews for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()) and private.directory_open());
create policy "staff manage reviews" on public.place_reviews for all to authenticated
  using (private.is_staff()) with check (private.is_staff());
revoke all on public.place_reviews from anon, authenticated;
grant select, insert, update, delete on public.place_reviews to authenticated;

/** Whether a place can be reviewed: listed in the directory and a place to eat or drink. */
create or replace function private.place_reviewable(p_place uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.places p where p.id = p_place and private.directory_listed(p) and private.place_is_food(p));
$$;

-- Runs as the caller (not security definer), so current_user tells members apart from staff tools and the database.
create or replace function private.place_reviews_check()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.body := nullif(btrim(new.body), '');
  new.dish := nullif(btrim(new.dish), '');
  new.updated_at := now();
  -- Members (not staff, not the database itself) can't hide or unhide reviews.
  if current_user in ('authenticated', 'anon') and not private.is_staff() then
    new.hidden := case when tg_op = 'UPDATE' then old.hidden else false end;
    if tg_op = 'UPDATE' and (new.place_id <> old.place_id or new.user_id <> old.user_id) then
      raise exception 'A review stays with its place and author.' using errcode = 'check_violation';
    end if;
  end if;
  if tg_op = 'INSERT' or new.place_id <> old.place_id then
    if not private.place_reviewable(new.place_id) then
      raise exception 'Reviews are for places to eat and drink.' using errcode = 'check_violation';
    end if;
  end if;
  -- Plenty for anyone; stops a runaway script.
  if tg_op = 'INSERT' and (select count(*) from public.place_reviews r
                           where r.user_id = new.user_id and r.created_at > now() - interval '1 day') >= 20 then
    raise exception 'That''s a lot of reviews for one day. Try again tomorrow.' using errcode = 'check_violation';
  end if;
  return new;
end $$;
create trigger place_reviews_check before insert or update on public.place_reviews
  for each row execute function private.place_reviews_check();

/** The short form of a place, for lists, now with its star average. */
create or replace function private.directory_card(p public.places) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'id', p.id, 'slug', p.slug, 'name', p.name, 'kind', p.kind,
    'category', (select c.name from public.directory_categories c where c.id = p.directory_category_id),
    'neighborhood', (select n.name from public.neighborhoods n where n.id = p.neighborhood_id),
    'address', p.address, 'phone', p.phone, 'website', p.website,
    'chain', coalesce(p.chain, false), 'featured', coalesce(p.is_featured, false),
    'blurb', p.short_description, 'logo', p.logo_url, 'lat', p.lat, 'lng', p.lng,
    'rating', (select round(avg(r.rating), 1) from public.place_reviews r where r.place_id = p.id and not r.hidden),
    'reviews', (select count(*) from public.place_reviews r where r.place_id = p.id and not r.hidden));
$$;

create or replace function public.directory_business(p_slug text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  p public.places;
  twin text;
  me uuid := auth.uid();
  staff boolean := private.is_staff();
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
  return private.directory_card(p) || jsonb_build_object(
    'description', p.description, 'email', p.email, 'hours', p.hours, 'opening_hours', p.opening_hours,
    'social', p.social_links, 'cover', p.cover_image_url, 'photos', p.photos, 'deals', p.deals,
    'opened_on', p.opened_on, 'opened_precision', p.opened_precision,
    'claimed', p.claim_status = 'claimed', 'local_pick', coalesce(p.local_pick, false),
    'category_slug', (select c.slug from public.directory_categories c where c.id = p.directory_category_id),
    'also', (select coalesce(jsonb_agg(jsonb_build_object('slug', c.slug, 'name', c.name) order by c.sort), '[]'::jsonb)
             from public.directory_categories c where c.id = any(p.additional_category_ids) and c.active),
    'neighborhood_slug', (select n.slug from public.neighborhoods n where n.id = p.neighborhood_id),
    'nearby', (select coalesce(jsonb_agg(private.directory_card(x) order by x.is_featured desc, x.name), '[]'::jsonb)
               from public.places x
               where x.id in (select q.id from public.places q
                              where q.id <> p.id and private.directory_listed(q) and q.directory_category_id = p.directory_category_id
                                and q.neighborhood_id is not distinct from p.neighborhood_id
                              order by coalesce(q.is_featured, false) desc, random() limit 6)),
    'price_monthly', (select s.price_monthly from public.directory_settings s where s.id),
    'food', private.place_is_food(p),
    -- Most-recommended dishes, spelled the way most people spelled them.
    'dishes', (select coalesce(jsonb_agg(jsonb_build_object('dish', d.dish, 'count', d.n) order by d.n desc, d.dish), '[]'::jsonb)
               from (select mode() within group (order by r.dish) dish, count(*) n
                     from public.place_reviews r where r.place_id = p.id and not r.hidden and r.dish is not null
                     group by lower(r.dish) order by count(*) desc, lower(r.dish) limit 6) d),
    -- Newest first; your own review (and, for staff, hidden ones) included, marked.
    'review_list', (select coalesce(jsonb_agg(jsonb_build_object(
                      'id', r.id, 'rating', r.rating, 'body', r.body, 'dish', r.dish, 'created_at', r.created_at,
                      'name', coalesce(nullif(btrim(pr.display_name), ''), 'A member'), 'mine', r.user_id = me, 'hidden', r.hidden)
                    order by (r.user_id = me) desc, r.created_at desc), '[]'::jsonb)
                    from (select * from public.place_reviews r0
                          where r0.place_id = p.id and (not r0.hidden or r0.user_id = me or staff)
                          order by (r0.user_id = me) desc, r0.created_at desc limit 40) r
                    left join public.profiles pr on pr.id = r.user_id));
end $$;
