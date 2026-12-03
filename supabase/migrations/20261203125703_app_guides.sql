-- Guides written for the app itself, read inside the app (source 'app', content in `sections`), next to
-- the ones synced from wichitalifeict.com/guides (source 'site'). The site sync leaves app guides alone.
-- sections: [{ "title": "...", "intro": "...", "items": [{ "name", "note", "address", "url" }] }]
alter table public.guides add column source text not null default 'site' check (source in ('site', 'app'));
alter table public.guides add column sections jsonb;
