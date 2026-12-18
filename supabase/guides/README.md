# App guides

The app's own local guides (public.guides with source 'app'), separate from the guides on
wichitalifeict.com. Each file is one guide as it was published: title, summary, image and sections of
places. The database is the live copy; these files are the record of what was written and checked.

A seasonal guide has `show_until`, the last day (Central) it's listed. The night after, it's archived:
off the app's Guides list, the web guides page and the sitemap, while its own page keeps working for
anyone with the link (private.archive_past_guides, run nightly by pg_cron).
