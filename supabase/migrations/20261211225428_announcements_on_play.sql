-- An announcement can also show at the top of the Play tab (Staff tools → Announcements → "Also at the
-- top of Play"), e.g. a new game. Today shows every live announcement, as before.
alter table public.announcements add column on_play boolean not null default false;
