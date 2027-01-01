# Restaurant watch list

`watchlist.json` is every Wichita-area food spot from Overture Maps (the open map data Meta, Microsoft and
others publish, CDLA-Permissive-2.0) that isn't in the app yet and that we couldn't confirm is open.

How it was made (Jan 1, 2027): Overture release 2026-12-16.0, food places inside the Wichita box, minus
chains, minus anything already in `public.places`, minus anything Overture marks closed or low-confidence.
That left 514. Each was checked by web search for a current sign of life (recent posts, 2026 reviews, an
active online ordering page for that address). 39 were confirmed open and added to `public.places` as
`source = 'staff'`, `checked_at = 2027-01-01`. The other 475 are here:

- `unsure`: no current evidence either way. Most are probably open; we just couldn't prove it.
- `closed`: a source says it closed, moved away, or another business is at that address.
- `not_a_restaurant`: home bakers, food trucks with no fixed spot, delivery-only brands, offices, stores.

A monthly check (a scheduled task in the staff Claude session) rechecks the `unsure` ones, oldest
`checked_on` first, plus anything new in the latest Overture release. Anything confirmed open is added to
`public.places` and removed from this file; `times_checked` goes up for the rest. Closed ones are kept so
they don't get re-added by mistake.

## Google check (Jan 1, 2027)

The `google-place-check` function checks the watch list against Google (staff or cron only):
`{"watchlist":{"offset":0}}` checks 100 unsure and closed spots at a time and saves what Google says in
`place_watch_checks`; `{"add_watch":["<overture id>", ...]}` adds chosen spots to the app (anything already in
the app within about 300 m is skipped).

On Jan 1, 2027, 169 unsure spots that Google showed open at our address were added (165 new; 3 were already in
the app; one duplicate was hidden), and 59 that Google showed permanently closed were marked closed. Left on the
list as unsure on purpose: 5 franchises (Pokemoto, Smallcakes, Peachwave, Oh K-Dog, Paris Banh Mi), a food
truck, a grocery, two tortilla shops, a private golf club bar, spots whose names are too generic to trust
Google's match (The Eatery, Fried Rice, Mexican Burritos, Tacos Mexican Fast Food, Chicken Chicken), and
duplicate addresses. Each checked entry's evidence starts with what Google said.
