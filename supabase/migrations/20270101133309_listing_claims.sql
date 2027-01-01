-- Directory claims: a business's owner, manager or agency asks to claim its listing, or to add a business that isn't
-- listed yet. Signed-in members only. Staff approve or turn them down in Staff tools > Listing claims; approving a
-- claim makes the listing Claimed with that member as its owner (every location, if they asked for all of them).
-- Each one also lands in the Feedback inbox from the person who sent it, so staff hear about it in the morning digest
-- and can reply to them in the app.

create table if not exists public.listing_claims (
  id uuid primary key default gen_random_uuid(),
  kind text not null default 'claim' check (kind in ('claim', 'add')),
  place_id uuid references public.places(id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  contact_name text not null check (char_length(contact_name) between 2 and 80),
  role text not null check (role in ('owner', 'manager', 'agency')),
  phone text check (char_length(phone) <= 40),
  email text check (char_length(email) <= 200),
  -- A business with several locations: claim them all at once.
  all_locations boolean not null default false,
  -- "Add my business": what it is and where.
  business_name text check (char_length(business_name) <= 120),
  business_kind text check (char_length(business_kind) <= 80),
  address text check (char_length(address) <= 200),
  website text check (char_length(website) <= 300),
  note text check (char_length(note) <= 2000),
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  staff_note text check (char_length(staff_note) <= 2000),
  reviewed_by uuid references auth.users(id) on delete set null,
  reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  constraint listing_claims_what check ((kind = 'claim' and place_id is not null) or (kind = 'add' and business_name is not null)),
  constraint listing_claims_reach check (phone is not null or email is not null)
);
create index if not exists listing_claims_pending on public.listing_claims (created_at) where status = 'pending';
create index if not exists listing_claims_user on public.listing_claims (user_id);
create index if not exists listing_claims_place on public.listing_claims (place_id);

alter table public.listing_claims enable row level security;
create policy "claims: own or staff read" on public.listing_claims for select to authenticated
  using (user_id = (select auth.uid()) or private.is_staff());
create policy "claims: members send their own" on public.listing_claims for insert to authenticated
  with check (user_id = (select auth.uid()));
create policy "claims: staff review" on public.listing_claims for update to authenticated
  using (private.is_staff()) with check (private.is_staff());
revoke all on public.listing_claims from anon, public;
grant select, insert, update on public.listing_claims to authenticated;

-- Tidy what's typed; members can't approve their own; one pending claim per listing per member; a listing that's
-- already claimed can't be claimed again (tell us instead); a few a day at most.
create or replace function private.listing_claims_check() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.contact_name := btrim(new.contact_name);
  new.phone := nullif(btrim(new.phone), '');
  new.email := nullif(lower(btrim(new.email)), '');
  new.business_name := nullif(btrim(new.business_name), '');
  new.business_kind := nullif(btrim(new.business_kind), '');
  new.address := nullif(btrim(new.address), '');
  new.website := nullif(btrim(new.website), '');
  new.note := nullif(btrim(new.note), '');
  new.staff_note := nullif(btrim(new.staff_note), '');
  if tg_op = 'INSERT' then
    if current_user in ('authenticated', 'anon') then
      new.status := 'pending';
      new.staff_note := null;
      new.reviewed_by := null;
      new.reviewed_at := null;
      new.created_at := now();
    end if;
    if new.kind = 'claim' then
      new.business_name := null;
      new.business_kind := null;
      new.address := null;
      if exists (select 1 from public.places p where p.id = new.place_id and p.claim_status = 'claimed') then
        raise exception 'This listing is already claimed. If that''s wrong, tell us from its page.' using errcode = 'check_violation';
      end if;
      if exists (select 1 from public.listing_claims c
                 where c.place_id = new.place_id and c.user_id = new.user_id and c.status = 'pending') then
        raise exception 'You already sent a claim for this listing. We''ll be in touch.' using errcode = 'check_violation';
      end if;
    else
      new.place_id := null;
      new.all_locations := false;
    end if;
    if (select count(*) from public.listing_claims c
        where c.user_id = new.user_id and c.created_at > now() - interval '1 day') >= 5 then
      raise exception 'That''s a lot for one day. Try again tomorrow, or message us.' using errcode = 'check_violation';
    end if;
  else
    -- What was asked and who asked stay as sent; a decision records who made it and when.
    new.user_id := old.user_id;
    new.kind := old.kind;
    new.place_id := old.place_id;
    new.created_at := old.created_at;
    if new.status is distinct from old.status then
      new.reviewed_at := now();
      new.reviewed_by := auth.uid();
    end if;
  end if;
  return new;
end $$;

drop trigger if exists listing_claims_check on public.listing_claims;
create trigger listing_claims_check before insert or update on public.listing_claims
  for each row execute function private.listing_claims_check();

-- A new claim marks the listing "claim pending" and drops a note in the Feedback inbox.
create or replace function private.listing_claims_notify() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  p public.places;
  who text := format('%s, %s', new.contact_name,
    case new.role when 'owner' then 'owner' when 'manager' then 'manager or employee' else 'their marketing agency' end);
  reach text := concat_ws(' · ', new.phone, new.email);
begin
  if new.kind = 'claim' then
    select * into p from public.places where id = new.place_id;
    update public.places set claim_status = 'claim_pending'
    where id = new.place_id and claim_status in ('unclaimed', 'claim_rejected');
  end if;
  insert into public.feedback (user_id, kind, message, screen, status)
  values (new.user_id, 'other', left(
    case when new.kind = 'claim'
      then format('Listing claim: %s%s. From %s · %s.', p.name, case when new.all_locations then ' (all locations)' else '' end, who, reach)
      else format('Add my business: %s%s%s%s. From %s · %s.', new.business_name,
                  coalesce(' (' || new.business_kind || ')', ''), coalesce(' · ' || new.address, ''),
                  coalesce(' · ' || new.website, ''), who, reach) end
    || coalesce(' Note: ' || new.note, '')
    || ' Approve or turn it down in Staff tools > Listing claims.', 4000),
    case when new.kind = 'claim' then 'directory:claim:' || p.slug else 'directory:add' end, 'new');
  return new;
end $$;
revoke all on function private.listing_claims_notify() from public, anon, authenticated;

drop trigger if exists listing_claims_notify on public.listing_claims;
create trigger listing_claims_notify after insert on public.listing_claims
  for each row execute function private.listing_claims_notify();

-- Staff: approve or turn down a claim. Approving makes the listing Claimed with the member as its owner (with
-- "all locations", the whole family: the main listing and every branch). An "add" is marked done once staff add it.
create or replace function public.review_listing_claim(p_id uuid, p_approve boolean, p_note text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  c public.listing_claims;
  root uuid;
  n int := 0;
begin
  if not private.is_staff() then
    raise exception 'Staff only.' using errcode = 'insufficient_privilege';
  end if;
  select * into c from public.listing_claims where id = p_id for update;
  if c.id is null then raise exception 'That claim is gone.' using errcode = 'no_data_found'; end if;
  update public.listing_claims
  set status = case when p_approve then 'approved' else 'rejected' end, staff_note = p_note
  where id = p_id;
  if c.kind = 'claim' then
    if p_approve then
      select coalesce(parent_id, id) into root from public.places where id = c.place_id;
      update public.places set claim_status = 'claimed', owner_user_id = c.user_id
      where id = c.place_id or (c.all_locations and (id = root or parent_id = root));
      get diagnostics n = row_count;
    else
      update public.places set claim_status = 'claim_rejected'
      where id = c.place_id and claim_status = 'claim_pending'
        and not exists (select 1 from public.listing_claims o where o.place_id = c.place_id and o.status = 'pending');
    end if;
  end if;
  return jsonb_build_object('status', case when p_approve then 'approved' else 'rejected' end, 'listings', n);
end $$;
revoke all on function public.review_listing_claim(uuid, boolean, text) from public, anon;
grant execute on function public.review_listing_claim(uuid, boolean, text) to authenticated;
