# Build the Wichita Life Business Directory (beta)

You are working inside the existing Wichita Life app codebase (live at https://app.wichitalifeict.com). Build a local
business directory for Wichita, Kansas and the surrounding metro. It should work like the Scottsdale Scoop directory
(https://directory.thescottsdalescoop.com) but look like Wichita Life.

This is a **private beta**. Build the full claim-to-featured flow (data, pages, admin approval), but:
- keep the whole directory **hidden from the public until launch** (section 4), and
- **do not connect live payments.** Stripe comes later; stub it cleanly (section 11).

Work in the phases in section 2, and stop for approval at the end of each phase.

---

## 1. Start by inspecting what already exists (before writing any code)

### How the app is built (confirm in the repo)
- **Expo Router** app (React Native) in `app/`, shipped to iPhone/Android and exported as a **static single-page web
  app** on Netlify (`app.wichitalifeict.com`). Web pages are rendered in the browser.
- **Crawlable HTML comes from a Netlify edge function**, `app/netlify/edge-functions/seo.ts`. For known paths
  (`/guide/[slug]`, `/event/[id]`, `/special/[id]`, `/story/[id]`) its `findPage()` reads Supabase and injects the
  title, description, canonical URL, Open Graph tags, JSON-LD and a plain HTML body into the page. It also serves
  `/sitemap.xml` and `/llms.txt`. `app/netlify/edge-functions/map-preview.ts` does link previews for the map.
  **Directory SEO means extending `seo.ts`** (new path handlers, sitemap and llms.txt entries). Do not try to convert
  the app to server rendering.
- **Supabase** (Postgres + Auth + Storage + Edge Functions in `supabase/functions/`). Migrations live in
  `supabase/migrations/`; security tests in `supabase/tests/10_rls_test.sql`, which CI runs. Add tests for every new
  table's row-level security.
- **Auth:** Supabase Auth (email link/code, Apple, Google). Staff are checked with `private.is_staff()`. Staff tools
  live under `/admin`.
- **The repository is public.** Never put keys, prices, email addresses or other settings in code. Settings go in a
  database table (section 13); secrets go in Supabase secrets.

### Existing data to reuse (confirm against the real schema)
- `places`: the restaurant list behind "Where should I eat?" on Explore, about 1,100 rows. Started from
  OpenStreetMap and refreshed monthly without overwriting staff edits. Columns seen: `id, name, kind, cuisine,
  categories, address, website, phone, opening_hours, chain, status, local_pick, note, source`. Admin screen
  `/admin/places` ("Restaurants"). Map pins come from a geocoder (see `map_items()` and the geocode cron job).
- `activities`: things to do (`id, name, kinds, blurb, address, website, months, active, sort`).
- `venues`: event venues (`name, address, aliases, source, verified_on`).
- `weekly_specials`: happy hours, trivia and similar (`kind, title, venue, address, days, starts, ends, details,
  url, active, verified_on, pending`).
- `guides`: local guides and Spotlights (`slug, title, summary, sections, kind, ...`) at `/guide/[slug]`, with maps via
  the `guide_map` RPC.
- Also: `events`, `clubs`, `sponsors` / `live_sponsors`, `business_reports` (monthly sponsor reports shared at
  `/report/[code]`), `posts`, `jobs`, saved spots, plans, and the `search_all` RPC.
- Area logic: the events code's `AREAS` maps ZIP codes to Downtown & Old Town, Delano & Riverside, College Hill &
  East Douglas, East, West, North and South Wichita, and Nearby towns.
- Cuisine categories: `EAT_CATEGORIES` (Mexican & Latin, BBQ, Pizza, Burgers, Asian, Breakfast, Coffee & drinks,
  Dessert, Sandwiches, Italian, Mediterranean, Indian, Chicken, Steak & seafood, American, International, Pubs &
  bar food).
- Moderation pattern: user suggestions land as `pending` for staff approval (clubs, weekly specials). Reuse it.
- Spam protection: the `newsletter-signup` function's honeypot field plus per-address rate limit. Reuse it.

### Rules for the data
- **Reuse and extend `places`. Do not create a duplicate business table.** Add directory columns to `places` (or, if
  that's unwise, directory tables keyed to `places.id`), and link `activities`/`venues` rows that are businesses.
  Explain the choice before migrating. Existing features must keep working: Explore pickers, the map, search
  (`search_all`), saved spots and plans.
- **Chains and multi-location businesses** (Meddy's has 5 Wichita locations): one listing per location, each with its
  own address and pin, grouped by a `brand` so each page shows "Other locations" and one owner can claim every location
  at once.
- **Most businesses aren't in the data yet.** `places` is restaurants only. The directory needs salons, shops, home
  services, auto, health, fitness and more. Propose a sourcing plan: OpenStreetMap shops and amenities for the metro,
  existing app tables, and staff and owner submissions. Don't pay for or scrape a provider whose terms forbid it.
  The Scottsdale lesson applies: most listings must be sourced, not waited for.
- **Clean up before launch.** Find and fix duplicates (same name and address, or same phone), rows with no address,
  closed places and out-of-area places. Fill in missing addresses for real separate locations (several Meddy's rows
  have none). Log each removal with a reason, and redirect removed listing URLs.
- **OpenStreetMap credit:** pages built from OSM data must show "© OpenStreetMap contributors" with a link, per the
  ODbL license.

Write a short plan for Phase 1 (schema, routes, components) and wait for approval before implementing.

## 2. Phases (stop for approval after each)

1. **Data and pages:** schema, categories, neighborhoods, sourcing and cleanup, every public directory page, search
   and filters, SEO, the beta gate, and directory analytics.
2. **Claims and admin:** claim form, suggest-an-edit, closed reports, add-your-business, the admin listings grid and
   all queues, duplicate finder.
3. **Owner dashboard and Featured:** owner editing, photos and logos, plan selection, manual billing, Featured
   placement and badge, quote requests, sponsor-report integration.
4. **Later (not in this build):** Stripe (section 11).

## 3. Product goals
- Every Wichita-area business gets its own crawlable page with name, category, neighborhood, address, phone, website
  and, where known, when it opened.
- Free basic listings fill the directory. Businesses can **claim** their listing; a **paid Featured plan** puts them at
  the top with a badge and a richer profile.
- **Neighborhoods** are a first-class way to browse.
- Every directory page grows the Wichita Life newsletter and links to existing guides, events and specials.
- Staff get an admin area to moderate claims, submissions, edits and Featured status.

## 4. Private beta until launch
- One setting, `directory_live` (false), controls everything.
- While false:
  - Only staff and members marked as beta testers (a profile flag) see the **Directory** entry under **Explore**. It
    is not a new tab.
  - Directory URLs open only for them. Everyone else sees "Coming soon" with a newsletter signup.
  - `seo.ts` serves directory paths as `noindex`, and they stay out of `sitemap.xml` and `llms.txt`.
  - Forms (claim, add, suggest) work for testers only.
- Launch = flip `directory_live` to true. Nothing else should need to change.

## 5. Reference: how the Scottsdale Scoop directory works (match the function, not the look)
- **Structure:** ~1,119 businesses in 53 categories. Home: search, biggest categories, grouped category sections,
  neighborhoods, newsletter signup, an "Own a business?" pitch, and an A–Z list of every category with counts.
- **Category pages:** intro with counts, search within the category, neighborhood chips with counts, a Featured block
  at the top, then listings A–Z with letter jump links. Basic rows: name, one-line description, address, phone,
  website. Featured cards are larger with a logo and Call/Website buttons. Pages end with an about blurb, nearby
  categories, related guides, an FAQ (FAQPage schema) and a newsletter signup.
- **Neighborhood pages** and **neighborhood + category pages**, published only when at least five listings match.
- **Business pages:** breadcrumb, category, Listed/Checked dates, contact block, Call / Website / Directions, social
  links, about, map link, newsletter signup, "Other [category] near [neighborhood]", related guides, and on unclaimed
  pages an "Is this your business?" box (claim, upgrade, compare plans, suggest an edit).
- **Claim, suggest-an-update and quote-request forms** go to an admin queue.
- **Plans:** Basic free. Featured $29/month or $290/year: top placement, badge, photos, hours, deals, quote requests.
  About two Featured spots per category.
- **Badge page:** Featured businesses download a "Featured in" badge and copy an HTML snippet linking to their listing.
- **Admin:** quick-edit grid, Claimed/Featured checkboxes, featured order, filters, CSV export, undo, update queue.
- **SEO:** unique titles and descriptions, canonical URLs, LocalBusiness JSON-LD, breadcrumbs, CollectionPage +
  ItemList, FAQPage, split sitemaps, Markdown copies and llms.txt, redirects for removed listings.
- **Lessons:** source listings rather than wait; clean out junk with reasons and redirects; a newsletter signup on
  every page; link guides and listings both ways; owner updates still need approval; crawlable pages grew traffic.

## 6. Brand and design
- Wichita Life look and existing components (cards, chips, buttons, tags, `Sticker`). Colors: navy `#15294A`, gold
  `#F8BE6A`, coral red `#DC5B5F`, cream `#FFF3DF` / `#FFFAF1`, blue `#3D67AF`, link red `#C24A4E`. Fonts: Poppins
  and Open Sans.
- Category art follows the guide cover themes (`app/scripts/guide-covers.cjs`): food red, activities green, events
  navy, Spotlights blue.
- Mobile-first, fast and accessible (labels, focus states, contrast). Don't copy Scottsdale Scoop's design.

## 7. Pages and routes

All directory routes live under `/directory` (keep them portable in case of a `directory.` subdomain later).

| Route | Purpose |
|---|---|
| `/directory` | Directory home |
| `/directory/businesses` | All businesses, search + category filter |
| `/directory/category/[category]` | Category page |
| `/directory/neighborhoods` | All neighborhoods |
| `/directory/neighborhood/[neighborhood]` | Neighborhood hub |
| `/directory/neighborhood/[neighborhood]/[category]` | Neighborhood + category |
| `/directory/business/[slug]` | Business listing |
| `/directory/add` | Add your business (free) |
| `/directory/get-featured` | Plans and comparison |
| `/directory/claim/[slug]` | Claim a listing |
| `/directory/manage` | Owner dashboard: the listings you own |
| `/directory/manage/[slug]` | Edit one of your listings |
| `/directory/badge/[slug]` | Featured badge download + snippet for that listing |
| `/admin/directory` | Staff admin |

### Directory home
- "Wichita Business Directory: N local businesses across M categories."
- Search (name, category, neighborhood, keyword); biggest categories with counts; grouped sections (Eat & drink,
  Things to do, Shopping, Home services, Health & wellness, Professional services); neighborhoods with counts;
  newsletter signup; an "Own a Wichita business?" block linking to Get featured and Add your business; every category
  A–Z with counts.
- **Anniversaries this month:** businesses opening N years ago this month (section 10).

### Category page
- Intro with counts, including per-neighborhood counts; search within the category; neighborhood chips with counts.
- **Featured block first:** ordered by `featured_order` with rotation; larger cards with logo, "Featured in Wichita
  Life" badge, one-line description, neighborhood tag, Call and Website buttons. If a spot is open, a tasteful "This
  spot is open" card linking to Get featured.
- Remaining listings A–Z with letter jumps. Each card: name, short description, neighborhood tag, address, phone,
  website, and "Since [year]" when known.
- Filters: neighborhood, "Locally owned" (`chain` flag), "★ Wichita Life pick" (`local_pick`).
- About blurb, nearby categories, related guides, FAQ, newsletter signup.

### Business page
- Breadcrumb: Directory › Category › Business. Name, category, neighborhood tag, Listed/Checked dates, Featured badge
  when featured.
- **Open date:** "Since 1998" or "Opened March 2019", and an anniversary note in its anniversary month ("Celebrating
  25 years this month").
- Contact: address, phone, website, email (Featured), hours with open/closed now (America/Chicago).
- Buttons: Call, Website, Directions (map pin, not a name search), Request a quote (Featured, if enabled).
- Photos, logo, deals, social links, menu/booking links (Featured).
- About. For restaurants, the Wichita Life `note` and ★ local pick tag when present.
- Links to this business's events, weekly specials, guide and Spotlight mentions; "Other locations" for brands.
- Related guides, "Other [category] in [neighborhood]", nearby neighborhoods, newsletter signup.
- Owner box (section 9), "Suggest an edit" and "Report closed".

## 8. Neighborhoods (named neighborhoods, filled in automatically)
- Table: `id, slug, name, kind (district | neighborhood | suburb), zips[], boundary (GeoJSON polygon, nullable),
  aliases[], description, sort, active`.
- **Assignment, in order:** staff override → the listing's map pin inside a neighborhood's `boundary` → city name for
  suburbs → ZIP via the existing `AREAS` mapping. ZIP alone can't separate districts that share ZIPs (Downtown and Old
  Town share 67202; Delano and Riverside 67203; College Hill, East Douglas, Clifton Square and Crown Heights share
  67208/67214/67218), so districts need boundaries. Draw simple polygons for each district and ask me to confirm them.
- Seed list (confirm with me):
  - Wichita: Downtown, Old Town, Delano, Riverside, College Hill, East Douglas, Clifton Square, Crown Heights, Midtown,
    Planeview, Bradley Fair / Northeast, and East, West, North and South Wichita for everything else.
  - Suburbs: Andover, Derby, Maize, Goddard, Bel Aire, Park City, Haysville, Valley Center, Kechi.
- Neighborhood tags on every card and page, linking to the hub. Neighborhood filter on category pages and search.
- Neighborhood and neighborhood + category pages are indexed only with **at least 5 listings** (setting
  `neighborhood_min_listings`); below that, `noindex` and link to the parent page.
- Each hub: short description, categories with counts, Featured listings there, related guides.

## 9. Claim → Featured flow (no live payments)

### Listing states (each changes on its own)
- `claim_status`: `unclaimed` | `claim_pending` | `claimed` | `claim_rejected`
- `plan`: `free` | `featured_monthly` | `featured_yearly`
- `payment_status`: `none` | `pending_manual` | `active` | `past_due` | `canceled` | `comped`
- `is_featured`: true only when claimed AND a featured plan AND payment `active` or `comped`. Staff can override with
  a reason, which is logged. Compute it (view or trigger); don't let clients set it.
- `featured_order`, `featured_since`, `featured_until`

### Owner journey
1. **Unclaimed listing:** "Is this your business?" with Claim this listing, Upgrade to Featured, Compare plans,
   Suggest an edit.
2. **Claim** (`/directory/claim/[slug]`): **requires signing in** with a Wichita Life account (the existing sign-in).
   Fields: your name, role (owner / manager or employee / authorized agency), business phone, a business email or
   website domain for verification, optional note, and "claim all [brand] locations" for multi-location businesses.
   Honeypot + rate limit. Creates a pending `listing_claims` row. "Got it. We'll review your claim for [Business]."
3. **Plan:** Free claim or Featured ($29/month or $290/year, from settings), with a Basic vs Featured comparison.
4. **Beta checkout (no payment):** Featured creates a `featured_requests` row (`pending_manual`): "Thanks! Wichita
   Life will contact you to finish setting up your Featured listing." Staff are alerted through the existing
   staff-alerts function, with the address from settings.
5. **Staff approval:** approve or reject the claim with a note; for Featured, mark paid / comped / unpaid. On approval
   the claimant's account becomes the owner (`owner_user_id`).
6. **Featured goes live automatically** once claimed + featured plan + paid/comped: top placement on home, category,
   neighborhood and neighborhood + category pages, the badge, expanded fields.
7. **Owner dashboard** (`/directory/manage`): edit description, hours, photos, logo, deals, social links, website,
   phone, booking/menu links and open date immediately; name, address and category changes go to the update queue.
   Shows plan, Featured status and the badge link.
8. **Downgrade:** when Featured ends, keep the listing and claim, remove placement and badge, and hide Featured-only
   fields without deleting them.

### Add your business (free)
Business name, category, address, city, ZIP, phone, website, description, open date (optional), your name, email,
phone. Saves as a pending submission. On approval it creates a listing or links to an existing one (duplicate check
by name + address, or phone). After submitting, offer "Claim and feature this business".

### Suggest an edit / report closed
What to fix (name, address, phone, website, hours, description, category, neighborhood, open date, permanently closed,
something else), who you are (owner, employee, customer, other), and notes. Goes to the admin queue.

## 10. Open dates and anniversaries
- Columns: `opened_on` (date), `opened_precision` (`year` | `month` | `day`), `opened_source` (`owner` | `website` |
  `staff` | `public record`).
- Display: "Since 1998" (year), "Opened March 2019" (month), the full date when known. JSON-LD `foundingDate`.
- **Anniversaries:** a business with `month` or `day` precision gets a "Celebrating N years this month" note in that
  month, and appears in "Anniversaries this month" on the directory home. Milestone years (1, 5, 10, 25, 50…) get a
  stronger badge.
- Staff get an "Upcoming anniversaries" list in the admin (next 60 days) for newsletter and social shout-outs.
- Owners can set the open date from the dashboard. A state business-filing date is not an open date: only use it as a
  `public record` year if nothing better exists.

## 11. Payments: Stripe later, stub only
- **No** live Stripe checkout, keys or webhooks.
- A `BillingProvider` interface: `createCheckoutSession(listingId, plan, claimId)`, `createPortalSession(ownerId)`,
  `handleWebhook(event)`.
- `ManualBillingProvider` for the beta: records the request as `pending_manual`; staff mark paid/comped.
- A `StripeBillingProvider` skeleton marked `// TODO: Stripe`, a webhook stub returning 501, and reserved columns:
  `stripe_customer_id`, `stripe_subscription_id`, `stripe_price_id`, `current_period_end`, `cancel_at_period_end`.
- Document how `checkout.session.completed`, `customer.subscription.updated`, `customer.subscription.deleted` and
  `invoice.payment_failed` should map onto `payment_status` and `is_featured`.

## 12. Categories
- Table: `id, slug, name, singular_name, group, description, icon, sort, featured_slot_limit (default 2), active`.
- One primary category and optional additional categories per listing.
- Seed from existing data: `places.categories`/`cuisine` → Restaurants and cuisine subcategories, Coffee Shops, Bars
  & Nightlife, Breakfast, Dessert; `activities.kinds` → Things to do; plus Shopping, Bookstores, Boutiques, Salons &
  Barbershops, Fitness, Home services, Auto, Health, Pets, Venues and so on. **Show me the list before seeding.**

## 13. Data model additions (adapt to the real schema)
- On business records: `slug`, `brand`, `directory_category_id`, `additional_category_ids`, `neighborhood_id`,
  `neighborhood_override`, `short_description`, `description`, `email`, `logo_url`, `cover_image_url`, `photos[]`,
  `hours`, `social_links`, `deals[]`, `opened_on`, `opened_precision`, `opened_source`, `claim_status`, `plan`,
  `payment_status`, `is_featured`, `featured_order`, `featured_since`, `featured_until`, `owner_user_id`,
  `seo_title`, `seo_description`, `listed_at`, `checked_at`, `directory_visible`, `closed_at`, `redirect_to_slug`,
  and the reserved Stripe columns.
- `listing_claims`, `featured_requests` (`pending_manual` | `approved` | `declined`), `listing_submissions`
  (with duplicate-of), `listing_update_requests`, `quote_requests`, `listing_media` (section 14),
  `directory_audit_log` (who changed what, including Featured toggles and overrides).
- `directory_settings`: `directory_live`, prices, featured slot limit, `neighborhood_min_listings`, staff contact
  email, quote requests on/off.
- Slugs: lowercase, hyphenated, unique; old slugs kept as redirects.
- Row-level security: public reads only visible listings and public fields; owners edit only their own listings and
  allowed fields; staff only for moderation, Featured and payment fields. Add tests to `10_rls_test.sql`.

## 14. Photos and logos
- **Storage:** a Supabase Storage bucket `directory-media`. Public can read approved files only. Signed-in owners can
  upload only to their own listings; staff can upload to any.
- **Who can add what:** free claimed listings get a logo and one cover photo; Featured listings get a logo, a cover and
  up to 8 gallery photos.
- **Files:** JPEG, PNG or WebP only (no SVG, GIF or HEIC: convert HEIC to JPEG on the phone). Up to 5 MB uploaded;
  resized on upload to at most 1600 px on the long side (logos 512×512), compressed, and **stripped of location data
  and other metadata**.
- **Shapes:** logo square, at least 256×256; cover landscape, at least 1200×630 (also used for link previews).
- **Content rules (shown at upload):** photos must be of the business itself (space, food, products, team) and owned by
  the uploader or used with permission. No stock-photo watermarks, no other businesses' logos, no ads that are mostly
  text, no prices that will go stale, nothing explicit. Every photo needs a short description for alt text.
- **Moderation:** new uploads wait in a staff queue and appear only once approved. Staff can remove any photo, with
  the reason logged. If a listing's Featured ends, gallery photos are hidden, not deleted.

## 15. SEO and distribution
- Add directory handlers to `app/netlify/edge-functions/seo.ts` in the existing pattern: real HTML body, unique
  `<title>` and meta description, canonical URL, Open Graph image (the cover photo, or a generated category card).
- JSON-LD: a LocalBusiness subtype on business pages (Restaurant, CafeOrCoffeeShop, BarOrPub, Store, HairSalon…) with
  address, phone, geo, opening hours, `foundingDate` and `sameAs` social links; BreadcrumbList everywhere;
  CollectionPage + ItemList on category and neighborhood pages; FAQPage where there are FAQs; WebSite + SearchAction
  on the directory home.
- Extend `/sitemap.xml` and `/llms.txt` with directory home, categories, neighborhoods (above the threshold),
  neighborhood + category pages (above the threshold) and businesses. Split into several sitemaps if it gets large.
- Removed or merged listings return a redirect to the replacement (or the category page).
- All of this is noindex and out of the sitemap while `directory_live` is false (section 4).
- Cross-link: guides and Spotlights link to the listings they mention; listings link back; events and specials link to
  the venue's listing.
- Newsletter signup on every directory page, through the existing `newsletter-signup` function.

## 16. Featured placement rules
- On home, category, neighborhood and search results: Featured first (by `featured_order`, rotated so the same listing
  isn't always first), then everything else A–Z (or by relevance for search). Featured placements are labeled.
- `featured_slot_limit` per category is a setting; warn staff when exceeded rather than blocking.

## 17. Analytics and sponsor reports
- Add PostHog events to `app/src/lib/analytics.ts` and `docs/ANALYTICS.md`: `directory_opened`, `directory_searched`,
  `directory_listing_viewed`, `directory_call_tapped`, `directory_website_tapped`, `directory_directions_tapped`,
  `directory_quote_requested`, `directory_claim_started`, `directory_claim_submitted`.
- **Sponsor reports:** for Featured listings (and any listing tied to a sponsor), the monthly `business_reports`
  include directory page views and Call / Website / Directions taps alongside their existing numbers.

## 18. Acceptance checklist
- Existing app features still work; no business data duplicated or lost.
- With `directory_live` false, only staff and beta testers can see or use the directory, and nothing is indexed.
- Directory home, category, neighborhood, neighborhood + category and business pages get crawlable HTML from
  `seo.ts` with correct metadata and JSON-LD.
- Search and filters (category, neighborhood, locally owned, picks) work.
- Open dates show correctly, and anniversaries appear in the right month.
- Unclaimed listings show claim/upgrade options; claiming requires sign-in and creates a pending claim.
- Choosing Featured creates a manual request with no payment.
- Staff can approve a claim, mark paid/comped and toggle Featured; the listing then shows the badge and top placement
  everywhere, and turning it off reverses that.
- Owner dashboard edits work within permissions; photos wait for approval and follow the rules in section 14.
- Add-your-business, suggest-an-edit and closed reports reach the admin queues.
- Stripe is stubbed behind the billing interface, with notes for later.
- Mobile layout looks right in Wichita Life colors.

## 19. Working style
- Ask before destructive migrations. Keep changes small and reviewable; explain each migration.
- After each phase, summarize what was built, what data was reused, and open questions (prices, slot limits,
  neighborhood boundaries, category list).
