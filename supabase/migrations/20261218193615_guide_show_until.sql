-- Seasonal guides (Christmas, New Year's Eve, winter break, a month's "what to expect") come off the Guides list
-- by themselves once they're over. show_until is the last day (Central) a guide is listed; the next night it's
-- archived: gone from the app's Guides list, the web guides page and the sitemap, but its own page still opens,
-- so links people shared keep working. Guides without a date stay up.
alter table public.guides add column if not exists show_until date;

comment on column public.guides.show_until is
  'Last day (Central) the guide is listed. The night after, private.archive_past_guides() archives it.';

create or replace function private.archive_past_guides() returns integer
language sql security definer set search_path = '' as $$
  with done as (
    update public.guides set archived = true
    where show_until is not null and not archived
      and show_until < (now() at time zone 'America/Chicago')::date
    returning 1)
  select count(*)::integer from done;
$$;
revoke all on function private.archive_past_guides() from public, anon, authenticated;

-- Just after midnight Central (06:07 UTC is 12:07 AM in winter, 1:07 AM in summer).
select cron.schedule('archive-past-guides', '7 6 * * *', 'select private.archive_past_guides()');

update public.guides set show_until = d.until
from (values
  ('open-on-christmas-2026', date '2026-12-25'),
  ('shop-local-holidays-2026', date '2026-12-25'),
  ('experience-gift-guide-2026', date '2026-12-25'),
  ('new-years-eve-2026', date '2027-01-01'),
  ('holiday-pop-up-bars', date '2027-01-04'),
  ('winter-break-kids-2026', date '2027-01-04'),
  ('january-2027', date '2027-01-31')
) as d(slug, until)
where public.guides.slug = d.slug;
