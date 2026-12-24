-- Spotlights: a Wichitan (or a business or group) and their favorite places, read in the app. They're built like
-- app guides (sections of spots, a map at the top, a page at /guide/<slug>) with kind 'spotlight', so they
-- show under Explore → Spotlights instead of the Local guides list, and end with a way to nominate the next one.
alter table public.guides add column if not exists kind text not null default 'guide';
alter table public.guides drop constraint if exists guides_kind_check;
alter table public.guides add constraint guides_kind_check check (kind in ('guide', 'spotlight'));

comment on column public.guides.kind is
  'guide: a local guide (Explore → Local guides). spotlight: a person, business or group and their picks (Explore → Spotlights).';
