# App guides

The app's own local guides (public.guides with source 'app'), separate from the guides on
wichitalifeict.com. Each file is one guide as it was published: title, summary, image and sections of
places. The database is the live copy; these files are the record of what was written and checked.

A seasonal guide has `show_until`, the last day (Central) it's listed. The night after, it's archived:
off the app's Guides list, the web guides page and the sitemap, while its own page keeps working for
anyone with the link (private.archive_past_guides, run nightly by pg_cron).

Anything removed from a guide or left out of one goes in RECHECK.md with why and where to check again, so it
gets a fresh look the next time that guide is done (owner's rule, Dec 22, 2026).

Spotlights (Explore → Spotlights) are guides with `kind` = 'spotlight': the person, business or group, their links,
and their favorite places (which go on the map at the top). Their page ends with "Be our next Spotlight", which
opens the Nominate form; nominations land in Staff tools → Feedback.

Covers are made with app/scripts/guide-covers.cjs, colored by theme: food red, activities green, events navy,
Spotlights blue (with the person's photo or logo in place of the emoji, from app/public/press/people/). When a
cover changes, bump the `?v=` on the guide's image_url so phones fetch the new one.
