# Restaurants gap check: what the Wichita Life directory is missing

Checked 2027-01-02 (UTC). Research only: nothing was inserted or changed. Every SQL query was read-only and compared against `public.places` in **all** statuses (active, listed, hidden, closed).

## Counts

| Step | Count |
|---|---|
| Eagle inspection roundup articles fetched (Yahoo/AOL syndication) | 94 |
| Establishment entries parsed | 3,934 |
| Unique establishments (name + address), Jan 2025 to Dec 2026 | 1,853 |
| Left after removing non-restaurants (schools, hospitals, nursing homes, daycares, churches, c-stores, grocery, hotels, commissaries, caterers, bar services, etc.) | 1,240 (124 of them food trucks) |
| Unique normalized names in that set | 862 |
| Names that **matched** a `places` row (any status, name + address checks) | 429 |
| Names with no match | 433 |
| Restaurant-like names hand-picked from the 433 (the rest were trucks, institutional, or already ruled out) | ~154 names / 171 addresses |
| Addresses sent to our `google-place-check` edge function | 171 (of the 300 allowed) |
| **Missing spots written to restaurants_gap.json** | **150**: 81 high, 34 medium, 35 low confidence |
| Possible missing branch locations of chains/groups already listed | 158 (separate section; not in the JSON) |
| Unmatched food trucks (separate section; not Google-checked) | ~80 |

Confidence means: **high** = inspected in 2026 and Google OPERATIONAL at the same address. **medium** = Google OPERATIONAL but last inspected only in 2025, or the place moved, or Google gives a weak name match. **low** = not found on Google, Google matched a different business, seasonal, a cart, or probably not a restaurant.

## Sources

- **KDA food inspection portal (portal.kda.ks.gov): BLOCKED.** curl got a proxy 403 (`connect_rejected`) and the web fetch got ENOTFOUND. As instructed, I did not try to get around it. To use KDA as the source of truth (it is the full licensing list), that host must be allowed in the session's network settings.
- **Wichita Eagle weekly "passed / failed health inspections" roundups: WORKED**, read through their Yahoo News and AOL syndicated copies with curl. Coverage: 2025 roundups plus 2026 weeks from May 17 to Dec 27. Missing weeks: Jan to mid-May 2026 (not findable on Yahoo/AOL), Jun 7-13, Jun 28-Jul 4 and Jul 19-Sep 5 2026. A place inspected only in those gaps would not show up here. The roundups list only establishments inspected that week, so this is not a complete census.
- **Google status:** our own `google-place-check` edge function (results only, nothing saved), 171 spots in 2 calls.
- kmuw.org: ENOTFOUND. profiles.yahoo.com: 403. One AOL article: 404. I stopped there and did not try other hosts.
- Already-decided lists honoured: supabase/places/watchlist.json (closed, unsure, not_a_restaurant), plus place_watch_checks and place_google_checks.

## Missing: High confidence (81)

### Local (61)

| Name | Address | Kind | Cuisine | Local/chain | Google | Note |
|---|---|---|---|---|---|---|
| Banh Mi Bites | 2755 N. Maize Road, Suite 109, Wichita | fast_food | Vietnamese / banh mi | local | OPERATIONAL | Inspected Jun 2026 (took over the space Sesame used). Last Eagle inspection roundup: 2026-06-28. |
| Birria Estilo Zacatecas | 2119 W. 21st St., Wichita | restaurant | Mexican / birria | local | OPERATIONAL | In the former Noble House space on W 21st; inspected Sep 2026. Last Eagle inspection roundup: 2026-09-27. |
| Birria Estilo Zacatecas | 1210 W. Pawnee, Wichita | restaurant | Mexican / birria | local | OPERATIONAL | Second Birria Estilo Zacatecas location. Last Eagle inspection roundup: 2026-06-14. |
| Blazin D’s & Grill | 2021 S. Oliver, Wichita | restaurant | Wings / grill | local | OPERATIONAL | Inspected Aug 2026; Google OPERATIONAL. Last Eagle inspection roundup: 2026-08-02. |
| Bloom Coffee Co. | 108 N. Ash, Valley Center | cafe | Coffee | local | OPERATIONAL | Valley Center, in the old BUBL Works space; inspected Dec 2026. Last Eagle inspection roundup: 2026-12-20. |
| Buckets Ca Phe' | 4100 E. Harry, Suite 40, Wichita | cafe | Vietnamese coffee | local | OPERATIONAL | Google Ste 40; inspected Nov 2026. Last Eagle inspection roundup: 2026-11-08. |
| Cafe on Me | 115 S. Minneapolis, Wichita | cafe | Coffee | local | OPERATIONAL | Inspected Jun 2026; Google OPERATIONAL. Last Eagle inspection roundup: 2026-06-14. |
| Candiles Tacos & Tequila | 619 N. Rock Road, Derby | restaurant | Mexican / tacos | local | OPERATIONAL | Derby; inspected Nov 2026; Google OPERATIONAL. Last Eagle inspection roundup: 2026-11-01. |
| Casa Martinez | 204 W. Greenway, Derby | restaurant | Mexican | local | OPERATIONAL | Derby; inspected Nov 2026; Google OPERATIONAL. Last Eagle inspection roundup: 2026-11-15. |
| Cheezies Pizza | 3804 W. Maple, Suite 100, Wichita | restaurant | Pizza | local | OPERATIONAL | CheeZies Pizza West. The watchlist only had the old 1647 E MacArthur address. Last Eagle inspection roundup: 2026-10-25. |
| China Go | 3700 N. Woodlawn, Wichita | fast_food | Chinese | local | OPERATIONAL | Inspected Nov 2026; Google OPERATIONAL. Last Eagle inspection roundup: 2026-11-08. |
| China Go XP | 11661 E. 13th St., Wichita | fast_food | Chinese | local | OPERATIONAL | China GO XP, east 13th St. Last Eagle inspection roundup: 2026-11-22. |
| Chuan Harbor | 7703 E. Douglas, Wichita | restaurant | Chinese (likely Sichuan) | local | OPERATIONAL | Inspected Dec 2026; Google OPERATIONAL. Last Eagle inspection roundup: 2026-12-20. |
| CJ’s Sports Bar & Grill | 6305 E. Harry, Wichita | pub | Sports bar & grill | local | OPERATIONAL | Inspected Nov 2026; Google OPERATIONAL. Last Eagle inspection roundup: 2026-11-15. |
| Cofellow Coffee Parlor | 107 N. Main, Goddard | cafe | Coffee | local | OPERATIONAL | Goddard shop; the old 150 N Main (downtown Wichita) location is permanently closed. Last Eagle inspection roundup: 2026-07-28. |
| Dog N Shake | 1706 E. Central, Wichita | fast_food | Hot dogs / burgers / shakes | local | OPERATIONAL | Long-running local drive-in; neither store is in the directory. Last Eagle inspection roundup: 2026-12-27. |
| Dog N Shake | 1640 S. Hillside, Wichita | fast_food | Hot dogs / burgers / shakes | local | OPERATIONAL | Dog-N-Shake south (S Hillside). Last Eagle inspection roundup: 2026-12-20. |
| El Sazon Catracho | 2959 S. Hillside, Suite 500, Wichita | restaurant | Honduran | local | OPERATIONAL | Replaced Dolphin Restaurant (Google shows Dolphin closed); inspected Jun 2026. Last Eagle inspection roundup: 2026-06-28. |
| Felipe's Mexican Restaurant | 445 S. 119th St. West, Wichita | restaurant | Mexican | local | OPERATIONAL | Local chain. Only Felipe's Jr. (9718 E Harry) is in the directory; none of these 3 stores are. Last Eagle inspection roundup: 2026-11-08. |
| Felipe's Mexican Restaurant | 2241 N. Woodlawn, Wichita | restaurant | Mexican | local | OPERATIONAL | Felipe's, east (N Woodlawn). Last Eagle inspection roundup: 2026-09-27. |
| Felipe’s Mexican Restaurant | 3434 W. Central, Wichita | restaurant | Mexican | local | OPERATIONAL | Felipe's, W Central. Last Eagle inspection roundup: 2026-08-02. |
| Goldfinch | 1640 E. Waterman, Wichita | restaurant | unknown | local | OPERATIONAL | Inspected Dec 2026; Google OPERATIONAL. Last Eagle inspection roundup: 2026-12-27. |
| Guatemaltecos Restaurant | 1710 S. West St., Wichita | restaurant | Guatemalan | local | OPERATIONAL | Inspected Jul 2026; Google OPERATIONAL. Last Eagle inspection roundup: 2026-07-05. |
| H&A Laguna | 1938 W. McCormick, Wichita | restaurant | Mexican / seafood | local | OPERATIONAL | Google "Laguna"; inspected Jun 2026. Last Eagle inspection roundup: 2026-06-14. |
| Hacienda Rosa by Delifresas | 2227 N. Arkansas, Wichita | dessert | Fruit cups / desserts / Mexican snacks | local | OPERATIONAL | Inspected Oct 2026; Google OPERATIONAL. Last Eagle inspection roundup: 2026-10-18. |
| ICTea | 3300 N. Rock Road, Suite A3, Wichita | cafe | Bubble tea | local | OPERATIONAL | Inspected Dec 2026; Google OPERATIONAL. Last Eagle inspection roundup: 2026-12-26. |
| Jacky Chan Sushi | 4407 W. Maple, Wichita | restaurant | Japanese / sushi | local | OPERATIONAL | Took over the old Chico's space (Chico's is permanently closed). A second address, 7820 E Harry (Nov 2025), is unconfirmed. Last Eagle inspection roundup: 2026-11-22. |
| JJ Beard's Pub & Pizza | 3827 W. 13th St., Wichita | pub | Pub & pizza | local | OPERATIONAL | Inspected Nov 2026; Google OPERATIONAL. Last Eagle inspection roundup: 2026-11-01. |
| La Patrona Billiards & Restaurant | 1940 S. Oliver, Wichita | restaurant | Mexican / billiards | local | OPERATIONAL | Inspected Nov 2026; Google OPERATIONAL. Last Eagle inspection roundup: 2026-11-01. |
| Lava & Tonic | 1716 E. Douglas, Wichita | pub | bar (food service licensed) | local | OPERATIONAL | Inspected Jun 2026; Google OPERATIONAL. Last Eagle inspection roundup: 2026-06-14. |
| Lazy Day Cafe | 2142 N. Market, Suite 900, Wichita | cafe | Cafe | local | OPERATIONAL | Google Ste 900; inspected Nov 2026. Last Eagle inspection roundup: 2026-11-15. |
| Leaf Tea House | 1912 E. Pawnee, Wichita | cafe | Tea / boba | local | OPERATIONAL | Inspected Oct 2026; Google "Leaf Teahouse Cafe". Last Eagle inspection roundup: 2026-10-25. |
| Leaf Teahouse | 9414 W. Central, Wichita | cafe | Tea / boba | local | OPERATIONAL | Leaf Teahouse west location; inspected Dec 2026. Last Eagle inspection roundup: 2026-12-27. |
| Little Busters Sports Bar & Grill | 457 N. Baltimore, Derby | pub | Sports bar & grill | local | OPERATIONAL | Derby; inspected Nov 2026; Google OPERATIONAL. Last Eagle inspection roundup: 2026-11-01. |
| Metal Kitchen | 437 W. Madison, Derby | restaurant | unknown | local | OPERATIONAL | Google address 437 W Madison (Eagle printed E.). Last Eagle inspection roundup: 2026-11-22. |
| Michelle's Beach House | 239 W. Greenway, Derby | restaurant | Seafood / bar | local | OPERATIONAL | Derby; inspected Nov 2026; Google OPERATIONAL. Last Eagle inspection roundup: 2026-11-01. |
| Mulligan's Pub | 8343 E. 32nd St. North, Wichita | pub | Pub | local | OPERATIONAL | Inspected Oct 2026; Google OPERATIONAL. Last Eagle inspection roundup: 2026-10-04. |
| Naan Stop | 336 S. Greenwich, Suite 151, Wichita | restaurant | Indian / Pakistani | local | OPERATIONAL | Google address 336 S Greenwich Rd Ste 151 (Eagle printed 300 S Greenwich). Last Eagle inspection roundup: 2026-11-08. |
| Naan Stop | 6600 W. Central, Suite 100, Wichita | restaurant | Indian / Pakistani | local | OPERATIONAL | Naan Stop West. Last Eagle inspection roundup: 2026-10-25. |
| Night Owl Cafe | 1018 W. Maple, Wichita | restaurant | Diner | local | OPERATIONAL | Inspected Sep 2026; Google OPERATIONAL. Last Eagle inspection roundup: 2026-09-20. |
| O'Malley's Irish Pub | 2405 W. 31st St. South, Wichita | pub | Irish pub | local | OPERATIONAL | Google 2405 W 31st St S; inspected Dec 2026. Last Eagle inspection roundup: 2026-12-13. |
| Pakistan House | 6249 E. 21st St., Suite 108, Wichita | restaurant | Pakistani | local | OPERATIONAL | Inspected Oct 2026; Google OPERATIONAL. Last Eagle inspection roundup: 2026-10-11. |
| Pho 316 | 6157 E. Harry, Wichita | restaurant | Vietnamese / pho | local | OPERATIONAL | Inspected Nov 2026; Google OPERATIONAL. Last Eagle inspection roundup: 2026-11-08. |
| Phu Quy Bida Cafe | 10919 E. Harry, Suite 107, Wichita | cafe | Vietnamese cafe / billiards | local | OPERATIONAL | Inspected Sep 2026; Google OPERATIONAL. Last Eagle inspection roundup: 2026-09-27. |
| Pizza John's | 208 S. Baltimore, Derby | restaurant | Pizza | local | OPERATIONAL | Inspected Jul 2026; Google OPERATIONAL. Last Eagle inspection roundup: 2026-07-05. |
| Pour Decisions Bar & Grill | 2506 S. Oliver, Wichita | pub | Bar & grill | local | OPERATIONAL | Inspected Nov 2026; Google OPERATIONAL. Last Eagle inspection roundup: 2026-11-01. |
| Rise & Shine Donuts | 606 N. Baltimore, Derby | fast_food | Donuts | local | OPERATIONAL | Inspected Jun 2026; Google OPERATIONAL. Last Eagle inspection roundup: 2026-06-14. |
| Road Runner Mexican Fast Food | 5255 N. Maize Road, Suite 110, Maize | fast_food | Mexican fast food | local | OPERATIONAL | Local multi-location chain; none of its 3 stores is in the directory. Last Eagle inspection roundup: 2026-06-14. |
| Road Runner Mexican Fast Food | 123 S. Baltimore, Derby | fast_food | Mexican fast food | local | OPERATIONAL | Road Runner Derby store. Last Eagle inspection roundup: 2026-05-31. |
| Road Runner Mexican Fast Food | 2420 S. Oliver, Wichita | fast_food | Mexican fast food | local | OPERATIONAL | Road Runner south Wichita store. Last Eagle inspection roundup: 2026-05-31. |
| Ruben's Mexican Grill | 400 S. Emporia, Suite 100, Wichita | restaurant | Mexican | local | OPERATIONAL | Now at 400 S Emporia (older Eagle address 915 W Douglas, Apr 2025). Last Eagle inspection roundup: 2026-12-20. |
| Sabor Venezolano Lupita | 1640 E. 13th St. North, Wichita | restaurant | Venezuelan | local | OPERATIONAL | Eagle printed "N. 13th St."; Google has it at 1640 E 13th St N. Last Eagle inspection roundup: 2026-06-14. |
| Sassy Tea | 7130 W. Maple, Suite 220, Wichita | cafe | Tea / drinks | local | OPERATIONAL | Google Ste 220; inspected Nov 2026. Last Eagle inspection roundup: 2026-11-22. |
| Southrock Billiards & Sports Bar | 2020 S. Rock Road, #20, Wichita | pub | Sports bar / billiards | local | OPERATIONAL | Inspected Nov 2026; Google OPERATIONAL. Last Eagle inspection roundup: 2026-11-01. |
| Sweet 'N Saucy | 535 W. Douglas, Suite 110, Wichita | restaurant | unknown | local | OPERATIONAL | Downtown/Delano area; inspected Oct 2026; Google OPERATIONAL. Last Eagle inspection roundup: 2026-10-18. |
| Taichi Bubble Tea | 2413 N. Maize Road, Suite 101, Wichita | cafe | Bubble tea / ramen / poke | local | OPERATIONAL | Inspected Jul 2026; Google name "Taichi Bubble Tea, Ramen and Poke". Last Eagle inspection roundup: 2026-07-28. |
| The Coop Chicken Fingers | 1140 S. Rock Road, Wichita | fast_food | Chicken fingers | local | OPERATIONAL | Inspected Jul 2026; Google OPERATIONAL. Not the closed COOP coffee shop on E Douglas. Last Eagle inspection roundup: 2026-07-28. |
| The Social Sliver | 2721 E. Central, Suite 101, Wichita | restaurant | Pizza (by the slice) / bar | local | OPERATIONAL | Inspected Dec 2026; Google OPERATIONAL. Last Eagle inspection roundup: 2026-12-20. |
| Toure by Fredo | 2146 Collective Lane, Wichita | restaurant | unknown (chef-driven) | local | OPERATIONAL | inspected Nov 2026. Last Eagle inspection roundup: 2026-11-22. |
| VIVRE | 3221 N. Ridge Road, Suite 101, Wichita | restaurant | unknown | local | OPERATIONAL | Inspected May 2026; Google OPERATIONAL. Last Eagle inspection roundup: 2026-05-31. |
| Wasabi Sushi Bar West | 2404 N. Maize Road, Wichita | restaurant | Japanese / sushi | local | OPERATIONAL | Missing location of the local Wasabi group (Wasabi East and Wasabi Hinkaku are both in the directory). Last Eagle inspection roundup: 2026-11-01. |

### Chains with no listing at all in the directory (20)

| Name | Address | Kind | Cuisine | Local/chain | Google | Note |
|---|---|---|---|---|---|---|
| Chicken Salad Chick | 2600 N. Rock Road, Derby | restaurant | Chicken salad / lunch | chain | OPERATIONAL | National chain with no listing; inspected Jul 2026. Last Eagle inspection roundup: 2026-07-05. |
| Cicis Pizza | 8320 W. Central, Wichita | restaurant | Pizza buffet | chain | OPERATIONAL | National chain with no listing in the directory. Last Eagle inspection roundup: 2026-10-25. |
| Dave's Hot Chicken | 2692 N. Greenwich, Wichita | fast_food | Hot chicken | chain | OPERATIONAL | National chain with no listing; inspected Dec 2026. Last Eagle inspection roundup: 2026-12-06. |
| Firebirds Wood Fired Grill | 2824 N. Maize Road, Wichita | restaurant | American / steaks | chain | OPERATIONAL | National chain with no listing in the directory. Opened on N Maize. Last Eagle inspection roundup: 2026-11-01. |
| Firebirds Wood Fired Grill | 10096 E. 13th St., Suite 118, Wichita | restaurant | American / steaks | chain | OPERATIONAL | Second Firebirds store (east, 13th & Webb area). Last Eagle inspection roundup: 2026-06-28. |
| Godfather's Pizza | 4840 S. Broadway, Wichita | restaurant | Pizza | chain | OPERATIONAL | National chain with no listing in the directory. Last Eagle inspection roundup: 2026-10-04. |
| Hawaiian Bros Island Grill | 10291 W. 37th St. North, Wichita | fast_food | Hawaiian plate lunch | chain | OPERATIONAL | National chain with no listing; NW Wichita store. Last Eagle inspection roundup: 2026-12-20. |
| Hawaiian Bros Island Grill | 1360 N. Greenwich, Wichita | fast_food | Hawaiian plate lunch | chain | OPERATIONAL | Hawaiian Bros east store. Last Eagle inspection roundup: 2026-12-01. |
| Hook & Reel Cajun Seafood & Bar | 353 S. Rock Road, Wichita | restaurant | Cajun seafood | chain | OPERATIONAL | National chain with no listing in the directory; Google OPERATIONAL. Last Eagle inspection roundup: 2025-11-16. |
| Jimmy's Egg | 550 N. Webb, Wichita | restaurant | Breakfast / brunch | chain | OPERATIONAL | Regional breakfast chain (OK/KS), no listing at all in the directory. Last Eagle inspection roundup: 2026-10-04. |
| Jimmy's Egg | 8728 W. Central, Wichita | restaurant | Breakfast / brunch | chain | OPERATIONAL | Jimmy's Egg west location. Last Eagle inspection roundup: 2026-09-27. |
| Marco's Pizza | 3305 W. Central, Wichita | restaurant | Pizza | chain | OPERATIONAL | National chain with no listing; inspected Dec 2026. Last Eagle inspection roundup: 2026-12-20. |
| Newk's Eatery | 3905 N. Ridge Road, Suite 220, Wichita | restaurant | Southern / sandwiches | chain | OPERATIONAL | National chain with no listing; Google address Ste 220. Last Eagle inspection roundup: 2026-10-04. |
| Parlor Doughnuts | 7010 W. 21st St., Wichita | fast_food | Donuts / coffee | chain | OPERATIONAL | Franchise with no listing in the directory; inspected Oct 2026. Last Eagle inspection roundup: 2026-10-25. |
| Sharetea | 8027 E. Peachtree Lane, Wichita | cafe | Bubble tea / pho | chain | OPERATIONAL | Sharetea franchise sharing space with Pho Saigon (Google "SHARETEA WICHITA / PHO SAIGON"). Check whether Pho Saigon is already listed at this address. Last Eagle inspection roundup: 2026-07-28. |
| Sickies Garage Burgers & Brews | 2424 N. Maize Road, Wichita | restaurant | Burgers / bar | chain | OPERATIONAL | Regional chain in the old Logan's Roadhouse building (Logan's is hidden in the directory). Last Eagle inspection roundup: 2026-11-22. |
| Stoner's Pizza Joint | 645 E. Douglas, Suite 107, Wichita | restaurant | Pizza | chain | OPERATIONAL | Franchise with no listing; downtown (E Douglas). Last Eagle inspection roundup: 2026-12-13. |
| Swig | 3080 N. Maize Road, Suite 700, Wichita | cafe | Dirty soda / drinks | chain | OPERATIONAL | National drink chain. Not the same as "Sweet Swig", the food truck already in the directory. Last Eagle inspection roundup: 2026-07-05. |
| The Cheesecake Factory | 2020 N. Rock Road, Wichita | restaurant | American | chain | OPERATIONAL | Big national chain at Bradley Fair / N Rock with no listing at all in the directory. Last Eagle inspection roundup: 2026-11-22. |
| Two Hands Corn Dogs | 4510 E. 19th St., Suite 106, Wichita | fast_food | Korean corn dogs | chain | OPERATIONAL | Franchise (Two Hands), inspected Dec 2026, Google OPERATIONAL. Last Eagle inspection roundup: 2026-12-20. |

## Missing: Medium confidence (34)

### Local (30)

| Name | Address | Kind | Cuisine | Local/chain | Google | Note |
|---|---|---|---|---|---|---|
| Armando’s Mexican Grill | 117 E. Ross, Clearwater | restaurant | Mexican | local | OPERATIONAL | Last inspection Sep 2025; Google OPERATIONAL. Last Eagle inspection roundup: 2025-09-14. |
| Big Larry’s Burgers | 328 S. Meridian, Valley Center | fast_food | Burgers | local | OPERATIONAL | Last inspection Sep 2025; Google OPERATIONAL. Last Eagle inspection roundup: 2025-09-14. |
| Bobalicious at Towne East Square | 7700 E. Kellogg Drive, Wichita | cafe | Bubble tea | local | OPERATIONAL | Kiosk in Towne East Square; inspected Nov 2026; Google OPERATIONAL. Last Eagle inspection roundup: 2026-11-08. |
| Bourbon Street Bar & Grill | 3863 S. Seneca, Wichita | pub | Bar & grill | local | OPERATIONAL | Last inspection Jan 2025; Google OPERATIONAL. Last Eagle inspection roundup: 2025-01-26. |
| BUBL Works | 2620 E. 21st St. North, Wichita | cafe | Tea / espresso / matcha | local | OPERATIONAL | Eagle had it at 108 N Ash in Valley Center (Sep 2025). That space is now Bloom Coffee Co., and Google shows BUBL Works OPERATIONAL at 2620 E 21st St N. Last Eagle inspection roundup: 2025-09-14. |
| China One | 6249 E. 21st St., Suite 106, Wichita | fast_food | Chinese | local | OPERATIONAL | Google "China One (New China King)"; last inspection Nov 2025. Last Eagle inspection roundup: 2025-11-23. |
| Choun & Nob | 7700 E. Kellogg Drive, Wichita | fast_food | Unknown (Towne East) | local | NOT_FOUND | New vendor at Towne East Square, inspected Oct 2026; not on Google yet. Last Eagle inspection roundup: 2026-10-25. |
| City Bites | 3570 N. Woodlawn, Suite 500, Wichita | restaurant | Sandwiches / deli | local | OPERATIONAL | Watchlist had City Bites as unsure at an older address; this location is OPERATIONAL on Google. Last Eagle inspection roundup: 2025-05-18. |
| Cottage Crumbs | 8643 W. Central, Wichita | dessert | Bakery | local | OPERATIONAL | Last inspection May 2025; Google OPERATIONAL. Last Eagle inspection roundup: 2025-05-04. |
| Deano's on Pier 37 | 7337 W. 37th St. North, Wichita | pub | Bar & grill | local | OPERATIONAL | Last inspection Jun 2025; Google OPERATIONAL. Last Eagle inspection roundup: 2025-06-01. |
| Delicias de El Salvador | 1523 S. Seneca, Wichita | restaurant | Salvadoran | local | OPERATIONAL | Last inspection Jun 2025; Google OPERATIONAL. Last Eagle inspection roundup: 2025-06-29. |
| Dudley's Irish Pub | 8550 W. 21st St., Suite 500, Wichita | pub | Irish pub | local | OPERATIONAL | Google name "Dudley's"; last inspection Jun 2025; Google OPERATIONAL. Last Eagle inspection roundup: 2025-06-01. |
| Dusti’s Place | 7006 W. MacArthur, Wichita | restaurant | American / diner | local | OPERATIONAL | Last inspection Mar 2025; Google OPERATIONAL. Last Eagle inspection roundup: 2025-03-09. |
| Gilley's Kitchen / Gilley's Barbecue | 1500 E. 77th St. North, Park City | restaurant | BBQ / American | local | OPERATIONAL | Kitchen inside Gilley's Gambling Hall (Park City); Google "Gilley's Barbecue" at the same address. Last Eagle inspection roundup: 2026-12-20. |
| Golden Circle Sports Bar & Restaurant at Gilley's Gambling Hall | 1500 E. 77th St. North, Park City | pub | Sports bar & restaurant | local | OPERATIONAL | Inside Gilley's Gambling Hall (historical horse racing venue), Park City. Last Eagle inspection roundup: 2026-11-01. |
| Il Forno Perfetto | 926 W. Harry, Wichita | restaurant | Italian / pizza | local | OPERATIONAL | Last inspection Jun 2025; Google OPERATIONAL. Cool Beans Coffee and Beyond Baking were also inspected at 926 W Harry (shared space?). Last Eagle inspection roundup: 2025-06-29. |
| Main Street Coffee | 109 W. Main, Valley Center | cafe | Coffee | local | OPERATIONAL | Last inspection Mar 2025; Google OPERATIONAL. Last Eagle inspection roundup: 2025-03-09. |
| Midtown Bake Shop | 911 W. Riverside, Wichita | dessert | Bakery | local | OPERATIONAL | Eagle address 103 E 21st St looks like a shared kitchen (several small vendors are licensed there); Google shows the storefront at 911 W Riverside. Last Eagle inspection roundup: 2026-06-28. |
| Pho Cao | 9203 W. Central, Wichita | restaurant | Vietnamese / pho | local | OPERATIONAL | Last inspection Mar 2025; Google OPERATIONAL. Last Eagle inspection roundup: 2025-03-31. |
| Pho Kim | 1675 S. Rock Road, Suite 109, Wichita | restaurant | Vietnamese / pho | local | OPERATIONAL | Last inspection Mar 2025; Google OPERATIONAL. Last Eagle inspection roundup: 2025-03-31. |
| Sesame Mediterranean Kitchen | 1906 N. Rock Road, Suite 100, Derby | restaurant | Mediterranean | local | OPERATIONAL | Eagle had it at 2755 N Maize Ste 109 (Mar 2025), which is now Banh Mi Bites. Google shows Sesame OPERATIONAL at 1906 N Rock Rd Ste 100, Derby. Last Eagle inspection roundup: 2025-03-22. |
| Side Pockets Restaurant & Sports Bar | 614 S. Tyler Road, Wichita | pub | Sports bar & restaurant | local | OPERATIONAL | Last inspection May 2025; Google OPERATIONAL. Last Eagle inspection roundup: 2025-05-11. |
| Tacos Y Mas | 552 S. Oliver, Wichita | fast_food | Mexican / tacos | local | OPERATIONAL | Last inspection Jun 2025; Google OPERATIONAL. Last Eagle inspection roundup: 2025-06-01. |
| TapNPaddles | 4956 E. 35th St. North, Wichita | pub | Bar & grill / pickleball | local | OPERATIONAL | Pickleball bar with food; last inspection Feb 2025; Google OPERATIONAL. Last Eagle inspection roundup: 2025-02-23. |
| Taqueria La Autentica | 1929 S. Seneca, Wichita | fast_food | Mexican / tacos | local | OPERATIONAL | Last inspection Jul 2025; Google OPERATIONAL. Last Eagle inspection roundup: 2025-07-06. |
| The 3 Amigos | 2317 N. Arkansas, Wichita | restaurant | Mexican | local | OPERATIONAL | Last inspection May 2025; Google OPERATIONAL as "3 Amigos". Last Eagle inspection roundup: 2025-05-11. |
| The Cornerstone of Clearwater | 800 E. Ross, Clearwater | restaurant | American | local | OPERATIONAL | Last inspection Sep 2025; Google OPERATIONAL. Last Eagle inspection roundup: 2025-09-14. |
| The Hornet’s Nest Daylight Donuts | 556 N. Meridian, Valley Center | fast_food | Donuts | local | OPERATIONAL | Daylight Donuts franchise shop in Valley Center; last inspection Feb 2025; Google OPERATIONAL. Last Eagle inspection roundup: 2025-02-23. |
| The Rusted Bean Coffee Company | 19971 W. Kellogg Drive, Goddard | cafe | Coffee | local | OPERATIONAL | Last inspection Dec 2025; Google OPERATIONAL. Last Eagle inspection roundup: 2025-12-14. |
| Walt's Great American Sports Bar & Grill | 7732 E. Central, Suite 110, Wichita | pub | Sports bar & grill | local | OPERATIONAL | Google lists it as "Walt's East Wichita" at the same address (weak name match). Check whether an existing Walt's row covers it. Last Eagle inspection roundup: 2026-12-01. |

### Chains with no listing at all in the directory (4)

| Name | Address | Kind | Cuisine | Local/chain | Google | Note |
|---|---|---|---|---|---|---|
| Another Broken Egg Cafe | 4862 E. 35th St. North, Wichita | restaurant | Breakfast / brunch | chain | OPERATIONAL | National brunch chain at Bradley Fair area; last inspection Jan 2025, Google OPERATIONAL. Last Eagle inspection roundup: 2025-01-26. |
| Kung Fu Tea | 1625 S. Rock Road, Suite 129, Wichita | cafe | Bubble tea | chain | OPERATIONAL | National bubble tea chain; last inspection Mar 2025; Google OPERATIONAL. Last Eagle inspection roundup: 2025-03-22. |
| Toastique | 9747 E. 21st St., Suite 115, Wichita | cafe | Toast / smoothies / coffee | chain | OPERATIONAL | National franchise; last inspection Jan 2025, Google OPERATIONAL. Last Eagle inspection roundup: 2025-01-19. |
| Tropical Smoothie Cafe | 2768 N. Maize Road, Wichita | cafe | Smoothies | chain | OPERATIONAL | National chain with no listing. Eagle inspected 2768 N Maize (May 2026); Google confirms a store at 217 S Ridge Rd Ste 130. Confirm which store(s) are open. Last Eagle inspection roundup: 2026-05-31. |

## Missing: Low confidence (check before adding) (35)

### Local (32)

| Name | Address | Kind | Cuisine | Local/chain | Google | Note |
|---|---|---|---|---|---|---|
| A Gushto Papa | 100 N. Broadway, Wichita | fast_food | Cart | local | OPERATIONAL | Downtown cart (Google has no street address); better treated like a food truck. Last Eagle inspection roundup: 2026-06-14. |
| Beyond Baking | 926 W. Harry, Wichita | dessert | Bakery | local | NOT_FOUND | Licensed at 926 W Harry; not found on Google. Last Eagle inspection roundup: 2026-11-22. |
| Booth Creek Wagyu & Seafood | 9747 E. 21st St., Wichita | business | Butcher / seafood market | local | OPERATIONAL | Meat and seafood shop. Include only if it serves prepared food. Last Eagle inspection roundup: 2026-12-01. |
| Brain Freeze | 604 E. Ross, Clearwater | dessert | Ice cream / shaved ice | local | NOT_FOUND | Inspected May 2026; not found on Google. Last Eagle inspection roundup: 2026-05-31. |
| Breezy's Snow Shack | 323 S. Meridian, Valley Center | dessert | Shaved ice (seasonal) | local | OPERATIONAL | Seasonal stand. Google has it at 323 S Meridian in Valley Center (Eagle printed 716 E Dover Dr). Last Eagle inspection roundup: 2026-06-14. |
| Butterhouse Bakeshop | 141 E. Kay, Derby | dessert | Bakery | local | NOT_FOUND | Inspected Oct 2026 at a Derby strip (the old Thai Riffic address); not found on Google yet. Last Eagle inspection roundup: 2026-10-04. |
| Cool Beans Coffee Co. | 926 W. Harry, Wichita | cafe | Coffee | local | NOT_FOUND | Licensed at 926 W Harry (the Il Forno Perfetto address); not found on Google. Last Eagle inspection roundup: 2026-11-22. |
| CRH Coffee | 1912 N. Mosley, Wichita | cafe | Coffee | local | OPERATIONAL | Google shows Prairie Fire Coffee Roaster at this address, not CRH Coffee. Last Eagle inspection roundup: 2025-05-11. |
| Ernie Mack's BBQ | 1520 S. Oliver, Wichita | restaurant | BBQ | local | OPERATIONAL | Inspected Dec 2026; Google returned a different BBQ spot. Last Eagle inspection roundup: 2026-12-13. |
| Fired Up Bar & Grill | 1110 W. Harry, Wichita | pub | Bar & grill | local | NOT_FOUND | Inspected Dec 2026; not found on Google (possibly new). Last Eagle inspection roundup: 2026-12-13. |
| Grace With Greens | 1601 S. Edwards, Wichita | restaurant | Unknown / greens | local | NOT_FOUND | Inspected Dec 2026; not found on Google. Last Eagle inspection roundup: 2026-12-01. |
| ICT Chicken | 4857 E. Harry, Wichita | fast_food | Fried chicken | local | OPERATIONAL | Inspected Mar 2025; Google returned a different business (Chicken Chicken on E 13th), so this one is unconfirmed. Last Eagle inspection roundup: 2025-03-31. |
| Izzy's Soiree | 125 N. First St., Colwich | restaurant | unknown | local | NOT_FOUND | Inspected May 2026; not found on Google. Last Eagle inspection roundup: 2026-05-31. |
| Komugi Japanese Bakery | 751 S. George Washington Blvd., Wichita | dessert | Japanese bakery | local | OPERATIONAL | Google returned a Massachusetts business; the Wichita shop is unconfirmed. Last Eagle inspection roundup: 2025-09-14. |
| LCP Donuts | 133 N. Main, Haysville | fast_food | Donuts | local | OPERATIONAL | The directory already has SK Donuts at this exact address (Google still calls it SK Donuts of Haysville), so this is probably a rename of an existing row. Last Eagle inspection roundup: 2026-06-14. |
| Lukon's Corner | 7707 E. Harry, Wichita | restaurant | unknown | local | NOT_FOUND | Inspected Oct 2026 (also 946 S Rock Rd, Jun 2025); not found on Google. Last Eagle inspection roundup: 2026-10-11. |
| Mediterenia | 4618 E. Central, Suite 10, Wichita | restaurant | Mediterranean | local | NOT_FOUND | Inspected Mar 2025; not found on Google. Last Eagle inspection roundup: 2025-03-09. |
| Monalicious Yum | 103 E. 21st St., Wichita | restaurant | unknown | local | NOT_FOUND | Licensed at 103 E 21st St (shared kitchen); not found on Google. Last Eagle inspection roundup: 2026-10-18. |
| Panderia La Casa De Mi Abuela | 1510 W. 21st St., Wichita | dessert | Mexican bakery (panaderia) | local | NOT_FOUND | Inspected Jun 2025; not found on Google. Last Eagle inspection roundup: 2025-06-08. |
| Pig N Pickle at Gilley's Gambling Hall | 1500 E. 77th St. North, Park City | restaurant | BBQ | local | OPERATIONAL | Third food counter at Gilley's; Google only confirms the venue's BBQ counter, so this may be the same as the Gilley's Kitchen entry. Last Eagle inspection roundup: 2026-11-01. |
| Porfias Gorditas | 511 N. West St., Wichita | fast_food | Mexican / gorditas | local | CLOSED_PERMANENTLY | Google returned a different, closed spot; unconfirmed. Last Eagle inspection roundup: 2026-07-05. |
| Reeski Kitchen | 103 E. 21st St., Wichita | restaurant | unknown | local | OPERATIONAL | Licensed at the 103 E 21st St shared kitchen; Google returned a different business. Last Eagle inspection roundup: 2026-12-01. |
| Silver Pearl | 9125 W. 82nd St. North, Valley Center | restaurant | unknown | local | NOT_FOUND | Inspected Sep 2025; not found on Google. Possibly an event venue. Last Eagle inspection roundup: 2025-09-14. |
| Silverback Sweets | 201 S. Bordeulac, Wichita | dessert | Sweets | local | OPERATIONAL | Google returned a different business. Last Eagle inspection roundup: 2026-09-20. |
| Simple Life Sweets | 124 S. Meridian, Valley Center | dessert | Sweets / bakery | local | NOT_FOUND | Inspected May 2025; not found on Google. Last Eagle inspection roundup: 2025-05-18. |
| Tacos Alex | 711 W. 25th St. North, Wichita | fast_food | Mexican / tacos | local | NOT_FOUND | Inspected Mar 2025; not found on Google. Last Eagle inspection roundup: 2025-03-16. |
| Tacos El Sabor Real | 2248 S. Ida, Wichita | fast_food | Mexican / tacos | local | OPERATIONAL | Google returned a New Mexico business; the Wichita spot is unconfirmed. Last Eagle inspection roundup: 2026-11-15. |
| The Bunnery | 1025 W. 29th St. North, Wichita | dessert | Bakery | local | NOT_FOUND | Same address as Delano Bakery (in the directory, active). Inspected Dec 2026 under this name, so possibly a rename or a second brand; not on Google. Last Eagle inspection roundup: 2026-12-27. |
| The North Shore Shave Ice | 1240 N. Greenwich, Wichita | dessert | Shaved ice | local | OPERATIONAL | Stand at Chicken N Pickle, which is listed as a business; may be seasonal. Last Eagle inspection roundup: 2026-08-02. |
| Twisted Pepper Co. | 520 S. Holland, Suite 412, Wichita | restaurant | Unknown / specialty foods | local | OPERATIONAL | Google OPERATIONAL, but in a suite building and may be a packaged-food maker rather than a restaurant. Last Eagle inspection roundup: 2025-12-14. |
| Wander Bowls | 2035 N. Rock Road, Suite 113, Wichita | restaurant | Bowls | local | NOT_FOUND | Inspected Aug 2026; not found on Google. Last Eagle inspection roundup: 2026-08-02. |
| Zen Bento | 10330 W. Central, Suite 150, Wichita | restaurant | Japanese bento | local | OPERATIONAL | Google returned a Boise business; the Wichita spot is unconfirmed. Last Eagle inspection roundup: 2026-07-05. |

### Chains with no listing at all in the directory (3)

| Name | Address | Kind | Cuisine | Local/chain | Google | Note |
|---|---|---|---|---|---|---|
| Graze Craze | 2233 N. Ridge Road, Wichita | dessert | Charcuterie boards (to-go) | chain | OPERATIONAL | Franchise that sells boxes and boards to go, not really a restaurant. Last Eagle inspection roundup: 2026-11-15. |
| Jimmy's Egg | 12938 E. 21st St., Suite 140, Wichita | restaurant | Breakfast / brunch | chain | OPERATIONAL | Inspected Jul 2026 at this address, but Google matched the Webb store instead; this location is unconfirmed. (The 3801 N Ridge store is permanently closed.) Last Eagle inspection roundup: 2026-07-05. |
| Jimmy’s Egg | 317 N. Rock Road, Derby | restaurant | Breakfast / brunch | chain | OPERATIONAL | Inspected Mar 2025 in Derby; Google matched the El Dorado store, so the Derby store is unconfirmed. Last Eagle inspection roundup: 2025-03-31. |

## Possible missing branch locations (chain or group already in the directory)

For these, the chain or local group already has a row in `places`, but no row has the street number the Eagle printed. **Caveat:** many chain branch rows in `places` have coordinates but no address, so some of these are probably already covered. Check them by coordinates before adding. Machine-readable list: /tmp/claude-0/s/420668770035/scratchpad/eagle/branches.json. The DB codes show the existing rows' status and kind (first letter a=active, h=hidden, l=listed; then re=restaurant, fa=fast_food, ca=cafe, de=dessert, bu=business).

| Eagle name | Address | City | Last inspected | Existing rows |
|---|---|---|---|---|
| 7 Brew Coffee | 110 N. Rock Road | Wichita | 2025-03-09 | aca,hca |
| 7 Brew Coffee | 11465 E. 21st St. | Wichita | 2026-05-31 | aca,hca |
| 7 Brew Coffee | 3031 E. Central | Wichita | 2026-11-15 | aca,hca |
| Abuelo's Mexican Restaurant | 452 S. Ridge Road | Wichita | 2026-12-06 | are |
| Abuelo's Mexican Food Embassy | 1413 N. Waterfront Parkway | Wichita | 2025-07-13 | are |
| Andy’s Frozen Custard | 2330 N. Rock Road | Derby | 2026-07-28 | hde |
| Applebee's Grill & Bar | 3025 N. Rock Road | Wichita | 2025-01-26 | hre |
| Applebee’s Neighborhood Grill & Bar | 3025 N. Rock Road | Wichita | 2025-02-23 | hre |
| Applebee's Neighborhood Grill & Bar | 320 S. Ridge Road | Wichita | 2025-05-04 | hre |
| Applebee's Neighborhood Grill & Bar | 996 E. Connolly Court | Park City | 2025-11-23 | hre |
| Arby’s | 429 S. West St. | Wichita | 2026-11-15 | hfa |
| Arby's | 640 N. Rock Road | Derby | 2025-07-20 | hfa |
| Bella Luna Cafe | 2132 N. Rock Road, Suite 107 | Wichita | 2025-06-08 | are,hre |
| The Big Biscuit | 1906 N. Rock Road | Derby | 2026-12-01 | are |
| The Big Biscuit | 2330 N. Maize Road, Suite 1500 | Wichita | 2025-12-14 | are |
| The Big Biscuit | 7777 E. 21st St., Suite 110 | Wichita | 2026-12-20 | are |
| Bionic Burger | 3257 E. Harry | Wichita | 2026-11-08 | afa,hfa |
| Bonefish Grill | 10250 E. 13th St. | Wichita | 2026-10-18 | hre |
| Braum's Ice Cream & Dairy Store | 18671 W. Kellogg Drive | Goddard | 2026-09-27 | hfa |
| Buffalo Wild Wings | 2413 N. Maize Road | Wichita | 2026-11-22 | hre |
| Buffalo Wild Wings | 3236 N. Rock Road | Wichita | 2025-06-01 | hre |
| Burger King | 1506 N. Nelson Drive | Derby | 2025-03-09 | hfa |
| Burger King | 1909 E. Pawnee | Wichita | 2026-12-20 | hfa |
| Burger King | 20300 W. Kellogg Drive | Goddard | 2026-10-11 | hfa |
| Burger King | 2309 S. Seneca | Wichita | 2025-06-29 | hfa |
| Cheddar's Scratch Kitchen | 535 S. Ridge Road Circle | Wichita | 2025-03-16 | hre |
| Chick-fil-A | 1818 N. Rock Road | Derby | 2025-07-20 | hfa |
| Chili's Grill & Bar | 7887 E. Central | Wichita | 2025-04-12 | hre |
| Chipotle Mexican Grill | 13333 W. Maple | Wichita | 2026-12-20 | hfa |
| Chipotle Mexican Grill | 2439 S. Seneca | Wichita | 2026-12-01 | hfa |
| Chipotle Mexican Grill | 2608 N. Greenwich Court | Wichita | 2026-11-22 | hfa |
| Cold Stone Creamery | 2441 N. Maize Road, Suite 216 | Wichita | 2025-02-23 | hde |
| Cold Stone Creamery | 7325 W. Taft | Wichita | 2025-05-04 | hde |
| Cracker Barrel Old Country Store | 995 E. 61st St. North | Park City | 2025-02-23 | are,hre |
| Crispy Donuts | 4601 E. 13th St. | Wichita | 2026-12-13 | afa |
| Dairy Queen Grill & Chill | 18503 W. Kellogg Drive | Goddard | 2025-11-23 | hfa |
| Dairy Queen Grill & Chill | 314 N. Baltimore | Derby | 2025-09-14 | hfa |
| Dairy Queen Grill & Chill | 3248 N. Rock Road | Wichita | 2025-03-16 | hfa |
| Dairy Queen Grill & Chill | 5335 E. Central | Wichita | 2025-02-02 | hfa |
| Dairy Queen Grill & Chill | 7777 W. Maple | Wichita | 2026-12-13 | hfa |
| Dairy Queen/Orange Julius Treat Center at Towne East Square | 7700 E. Kellogg Drive | Wichita | 2026-12-01 | hfa |
| Domino’s Pizza | 4734 S. Broadway | Wichita | 2025-12-14 | hfa |
| Dunkin' | 11411 E. Kellogg Drive | Wichita | 2026-11-22 | hfa |
| Dunkin' | 333 S. West St. | Wichita | 2026-12-01 | hfa |
| Dutch Bros Coffee | 2619 N. Rock Road | Derby | 2026-12-06 | hca |
| Dutch Bros Coffee | 4823 S. Washington | Wichita | 2026-12-01 | hca |
| Dutch Bros Coffee | 605 S. West St. | Wichita | 2026-11-22 | hca |
| Firehouse Subs | 2755 N. Maize Road, Suite 111 | Wichita | 2026-12-06 | hfa |
| Firehouse Subs | 446 S. Ridge Road, Suite 200 | Wichita | 2026-09-27 | hfa |
| Firehouse Subs | 8007 E. Kellogg Drive | Wichita | 2025-01-19 | hfa |
| Freddy's Frozen Custard & Steakburgers | 2100 N. Rock Road, Suite 1000 | Derby | 2026-10-11 | afa |
| Freddy's Frozen Custard & Steakburgers | 310 N. Rock Road | Wichita | 2026-12-01 | afa |
| Freddy's Frozen Custard & Steakburgers | 5515 N. Air Cap Drive, Suite 101 | Park City | 2026-12-27 | afa |
| Funky Monkeys Shaved Ice | 7018 E. Kellogg, Unit E | Wichita | 2025-07-06 | afa |
| Fuzzy's Taco Shop | 4521 E. 21st St. | Wichita | 2026-10-11 | afa,hfa,hre |
| Golden Corral Buffet & Grill | 616 S. Ridge Road | Wichita | 2026-12-12 | hre |
| Goodcents | 1212 S. Tyler Road | Wichita | 2026-09-20 | afa |
| Hog Wild Pit Bar-B-Q | 3519 E. Central, Suite 109 | Wichita | 2025-03-31 | afa,are |
| Huddle House | 1735 W. 21st St. | Wichita | 2026-06-14 | hre |
| IHOP | 1906 N. Rock Road | Derby | 2025-06-01 | hre |
| IHOP | 3151 N. Rock Road | Wichita | 2026-07-28 | hre |
| IHOP | 3204 N. Maize Road | Wichita | 2026-10-18 | hre |
| Jason's Deli | 1821 N. Rock Road | Wichita | 2026-06-28 | hre |
| Jason's Deli | 7447 W. 21st St., Suite 141 | Wichita | 2026-12-06 | hre |
| Jersey Mike's Subs | 217 S. Ridge Road, Suite 100 | Wichita | 2026-09-27 | hfa |
| Jersey Mike's Subs | 2564 N. Greenwich, Suite 550 | Wichita | 2025-05-11 | hfa |
| Jimmy John’s | 7325 W. Taft, Suite 108 | Wichita | 2025-09-14 | hfa |
| Knolla’s Pizza | 4041 N. Maize Road | Maize | 2026-07-28 | are,lbu |
| Knolla’s Pizza Cafe | 618 S. Tyler Road | Wichita | 2026-11-15 | are,lbu |
| Little Caesars | 3570 N. Woodlawn | Wichita | 2026-07-05 | hfa |
| Little Caesars Pizza | 1444 N. Maize Road, Suite 100 | Wichita | 2026-12-20 | hfa |
| Little Caesars Pizza | 2046 W. 21st St. | Wichita | 2026-10-04 | hfa |
| Little Caesars Pizza | 4100 E. Harry, Unit 30 | Wichita | 2026-09-27 | hfa |
| Long John Silver's | 547 S. Rock Road | Wichita | 2025-06-08 | hfa |
| McAlister's Deli | 2425 N. Rock Road | Derby | 2025-07-13 | hre |
| McDonald’s | 20019 W. Kellogg Drive | Goddard | 2026-08-02 | hfa |
| McDonald’s | 3825 N. Maize Road | Maize | 2025-02-23 | hfa |
| McDonald's | 610 N. Rock Road | Derby | 2026-11-01 | hfa |
| McDonald’s | 917 N. Baltimore | Derby | 2026-11-15 | hfa |
| Meddys | 120 S. Washington | Wichita | 2025-06-01 | afa,are |
| Meddys | 2300 N. Greenwich, Suite 100 | Wichita | 2026-11-01 | afa,are |
| Meddys | 560 S. Ridge Road | Wichita | 2025-03-16 | afa,are |
| Mokas Coffee & Eatery | 1344 N. Veranda Drive | Wichita | 2026-12-27 | aca |
| Old Chicago Pizza & Taproom | 2240 N. Tyler Road, Suite 100 | Wichita | 2025-12-14 | hre |
| Olive Garden Italian Restaurant | 1718 N. Rock Road | Derby | 2026-12-20 | are,hre |
| Olive Garden Italian Restaurant | 323 N. Rock Road | Wichita | 2026-11-22 | are,hre |
| On The Border Mexican Grill & Cantina | 1930 N. Rock Road | Wichita | 2025-12-14 | hre |
| Outback Steakhouse | 233 S. Ridge Road | Wichita | 2026-12-20 | hre |
| Panda Express | 2672 N. Greenwich Court | Wichita | 2025-06-29 | hfa |
| Panera Bread | 1500 N. Rock Road | Derby | 2025-07-06 | hfa,hre |
| Panera Bread | 2901 N. Maize Road | Wichita | 2025-03-31 | hfa,hre |
| Papa Johns Pizza | 220 W. Douglas, Suite 7272 | Wichita | 2026-12-12 | hfa,hre |
| Papa Johns Pizza | 8620 W. McCormick | Wichita | 2025-11-16 | hfa,hre |
| Pizza Hut | 101 N. Rock Road | Derby | 2026-12-06 | hfa,hre,lbu |
| Pizza Hut | 1725 E. 61st St. North | Park City | 2026-05-31 | hfa,hre,lbu |
| Pizza Hut | 20125 W. Kellogg Drive | Goddard | 2025-12-14 | hfa,hre,lbu |
| Pizza Hut | 2452 S. Seneca | Wichita | 2026-11-15 | hfa,hre,lbu |
| Pizza Hut | 3725 E. Harry | Wichita | 2026-12-01 | hfa,hre,lbu |
| Pizza Hut | 550 N. West St. | Wichita | 2026-05-31 | hfa,hre,lbu |
| Pizza Hut | 737 N. Maize Road, Suite 100 | Wichita | 2026-06-28 | hfa,hre,lbu |
| Pizza Hut | 8139 E. Central | Wichita | 2025-10-19 | hfa,hre,lbu |
| Popeyes Louisiana Kitchen | 2053 N. Amidon | Wichita | 2026-12-01 | hfa |
| Popeyes Louisiana Kitchen | 3166 N. Maize Road | Wichita | 2025-05-18 | hfa |
| Popeyes Louisiana Kitchen (listed under Chix Central LLC) | 4232 W. Central | Wichita | 2025-03-31 | hfa |
| Qdoba Mexican Eats | 583 S. West St., Suite A | Wichita | 2025-02-02 | hfa |
| Raising Cane's | 111 S. Rock Road | Wichita | 2026-12-20 | hfa |
| Red Robin | 7355 W. Taft | Wichita | 2025-10-19 | hre |
| Red Robin Gourmet Burgers & Brews | 7355 W. Taft | Wichita | 2026-11-15 | hre |
| Scooter's Coffee | 126 E. Fifth St. | Valley Center | 2026-10-18 | aca,hca,lbu |
| Scooter's Coffee | 1468 S. Maize Road | Wichita | 2026-09-27 | aca,hca,lbu |
| Scooter's Coffee | 20201 W. Kellogg Drive | Goddard | 2025-02-02 | aca,hca,lbu |
| Scooter’s Coffee | 259 S. West St. | Wichita | 2025-02-23 | aca,hca,lbu |
| Scooter's Coffee | 3920 N. Maize Road | Maize | 2025-06-08 | aca,hca,lbu |
| Scooter's Coffee | 4828 E. 35th St. North | Wichita | 2026-10-25 | aca,hca,lbu |
| Slim Chickens | 2313 N. Greenwich | Wichita | 2025-03-01 | hfa |
| Smoothie King | 2698 N. Greenwich | Wichita | 2026-07-28 | hfa,lbu |
| Smoothie King | 8000 W. Central, Suite 500 | Wichita | 2026-12-13 | hfa,lbu |
| Sonic Drive-In | 107 N. Rock Road | Derby | 2025-05-11 | afa,hfa |
| Sonic Drive-In | 200 S. Meridian | Valley Center | 2026-12-06 | afa,hfa |
| Sonic Drive-In | 20000 W. U.S. 54 | Goddard | 2026-11-15 | afa,hfa |
| Sonic Drive-In | 2939 E. 21st St. | Wichita | 2025-05-04 | afa,hfa |
| Sonic Drive-In | 6122 N. Broadway | Park City | 2025-05-11 | afa,hfa |
| Spangles | 1138 W. Pawnee | Wichita | 2026-07-28 | afa |
| Spangles | 1240 S. Rock Road | Wichita | 2026-08-02 | afa |
| Spangles | 1601 N. Rock Road | Derby | 2026-07-28 | afa |
| Spangles | 1818 E. Pawnee | Wichita | 2026-07-28 | afa |
| Spangles | 3433 N. Rock Road | Wichita | 2026-07-28 | afa |
| Spangles | 3505 E. Harry | Wichita | 2026-07-28 | afa |
| Spangles | 410 E. 47th St. South | Wichita | 2026-07-28 | afa |
| Spangles | 415 S. West St. | Wichita | 2026-07-28 | afa |
| Spangles | 6411 E. Central | Wichita | 2026-07-28 | afa |
| Starbucks | 10222 E. 13th St. | Wichita | 2026-07-28 | hca |
| Starbucks | 18731 W. Kellogg Drive | Goddard | 2025-02-16 | hca |
| Starbucks | 3111 E. Central | Wichita | 2025-05-04 | hca |
| Starbucks Coffee Company | 3111 E. Central | Wichita | 2026-12-20 | hca |
| Subway | 11411 E. Kellogg Drive | Wichita | 2025-05-18 | hfa |
| Subway | 201 S. Meridian | Valley Center | 2025-05-04 | hfa |
| Subway | 3233 N. Rock Road | Wichita | 2025-01-26 | hfa |
| Subway | 3301 E. Harry | Wichita | 2026-09-27 | hfa |
| Subway | 410 N. Hillside | Wichita | 2026-11-15 | hfa |
| Subway | 4110 W. Central | Wichita | 2026-08-02 | hfa |
| Subway | 4900 E. Pawnee, Suite 102 | Wichita | 2025-07-13 | hfa |
| Subway | 6100 E. 21st St., Suite 120 | Wichita | 2025-09-10 | hfa |
| Subway | 700 N. Baltimore | Derby | 2025-01-19 | hfa |
| Taco Bell | 1659 S. Webb | Wichita | 2025-06-08 | hfa |
| Taco Bell | 205 E. Lewis | Wichita | 2026-12-27 | hfa |
| Taco Bell | 3216 E. Harry | Wichita | 2026-08-02 | hfa |
| Taco Bell | 957 N. Buckner | Derby | 2026-10-11 | hfa |
| Taco Shop | 1010 E. Harry | Wichita | 2026-09-27 | afa,hfa,hre |
| Taco Shop | 601 N. West St. | Wichita | 2025-02-02 | afa,hfa,hre |
| Taco Tico | 125 N. Baltimore | Derby | 2026-06-14 | afa |
| Wendy’s | 1131 N. Rock Road | Derby | 2025-11-16 | hfa |
| Wingstop | 2307 N. Rock Road, Suite 1500 | Derby | 2026-09-27 | hfa |
| Wingstop | 2537 N. Maize Road | Wichita | 2026-10-04 | hfa |
| Wingstop | 2548 S. Seneca, Suite A | Wichita | 2026-12-13 | hfa |
| Wingstop | 3000 N. Rock Road, Suite 300 | Wichita | 2026-10-18 | hfa |
| Wingstop | 7325 W. Taft, Suite 106 | Wichita | 2026-07-28 | hfa |
| Wingstop | 7809 E. Harry | Wichita | 2025-07-06 | hfa |

Also missing as branch locations: **Aztecas Mexican Grill #3** (200 E Ross, Clearwater, Google OPERATIONAL, inspected Dec 2026) and **Aztecas Mexican Grill, Park City** (1540 E 61st St N, Google OPERATIONAL, last inspected Mar 2025). Only the Haysville store is in the directory. **Wasabi Sushi Bar West** is in the high-confidence table above.

## Food trucks and carts in the Eagle roundups with no match in `places` (not Google-checked)

These were left out of the JSON because trucks are stored differently (see FOOD_TRUCKS.md) and the addresses in the roundups are license/base addresses, often homes, not serving locations. The list below is names and last inspection roundup date only.

Taco Beto (2026-12), Good Dog Hot Dogs (2026-12), Tacos Irapuato (2026-12), Crested Crane Cafe (2026-12), Ice Cream Torres (2026-12), La Munequita LLC (2026-12), Konkeh Artisan Alfajor Pastries (2026-12), Banh Tieu Be Thao (2026-11), Johnnie's Kitchen (2026-11), Stirrup Trouble (2026-11), Face Stuffers Food Wagon/Bradfords Eatery (2026-11), Lucky Panda (Asian Street Food) (2026-11), No Ragrets Vegan Scratch Kitchen (2026-11), Tacos Frontera (2026-11), Williams Creations (2026-11), Lil Garvey's BBQ (2026-11), Solana (2026-11), Tacos Teocaltiche (2026-11), Tacos y Burritos La Guera (2026-11), DZ Ice Cream & Frozen Treats (2026-10), Travelin' Tom's Coffee of S Central Wichita (2026-10), Charley's Philly Steak Food Trailer at Towne East Square (2026-10), The Chunky Poodle Cookie Company (2026-10), El Rincon de Dylan (2026-10), Bravo's Bistro (2026-10), Pour Decisions Coffee (2026-10), Snowbiz Shaved Ice (2026-10), Cuban Mike's (2026-10), Perico Loco (2026-10), Chubbs & Spudds (2026-09), Happy Medium Coffee (2026-09), Muse Cafe (2026-09), Cappuccino Connections (2026-09), Connie's Funnel Cakes (2026-09), Mariscos Culichi (2026-09), Filipino Carinderia (2026-08), Let Him Cook! (2026-08), Sno Yo! #3 (2026-08), This Is It! Soul N’ Southern! (2026-08), Coffee Bag (2026-07), Sabor D Oro (2026-07), The Upper Deck (2026-07), Delicias de Verano y Mas... Ferny (2026-06), Mr. Bs Daylight Donuts (2026-06), Carnival Classics (2026-06), Mrs. Cole's Tropical Sno Dealership (2026-06), Planet Mofongo (2026-06), Slingin Birds (2026-06), L.G.M.L. - Life Gave Me Lemons (2026-05), Bucking Knockout (2026-05), Kandy's Koffee Mobile Coffee Shop (2026-05), Sarai's Ice Cream & More Treats (2026-05), Countryboy Taste (2025-12), Hot Rod Chicken (2025-11), La Jarochita Mexican Food (2025-11), Flavor Bomb ICT (2025-11), Frutas El Chikles (2025-11), Bign’s Kitchen (2025-10), My Madea’s Soul Food (2025-10), No Coast Shave Ice (2025-10), Original Big Lemon (2025-07), Black Sheep Kettle Corn (2025-06), Tacos Chepe (2025-06), Tamales Marycano (2025-06), Kandy's Koffee (2025-06), Sally Sue's New York Deli (2025-06), Batter 'Em Up (2025-05), Chucherias Y Mas (2025-05), SE Carryout (2025-05), La Morelense #2 (2025-05), Tacos Pina (2025-05), Chaooo Beef Jerky #2 (2025-05), Marineros Tacos y Mas (2025-05), Smash Bros (2025-04), Chef Roberto’s (2025-03), Tamales California (2025-03), Tacos Rey (2025-02), Buffalo Brew Coffee Company (2025-02), Aguas Frescas Laguna LLC (2025-01).

## Already in the directory but filed as kind=business (not missing; maybe re-kind them)

River City Brewing, Reverie Roasters, Rain Bistro & Lounge, Rusty Nail, Local Roasters, Frost, Chicken N Pickle, Emerson Biggin's (808 E Douglas), The Hive Sports Bar, HTeaO, Juarez Bakery, Bocatto Eatery and Pasta. Entertainment venues with food, such as Arcade, Paranormal, All Star Sports and Chuck E. Cheese, are also business rows. That is probably right for them.

## Checked and excluded (not reported as missing)

- **Permanently closed per Google:** Jimmy's Egg 3801 N Ridge, Cofellow Coffee 150 N Main (Wichita), El Ricardo's, Pig In Pig Out BBQ, The COOP Coffee (2812 E Douglas), The Mango Tree, bb.q Chicken (Towne East), Boba Zone, Chico's (4407 W Maple, now Jacky Chan Sushi), CJ's Last Stop, Thai Riffic Derby, Tom's Lotus Garden, Tianluo Bistro, Miya Izakaya, Margarita's Cantina, Krua Thai, Dolphin Restaurant, Amore Italian.
- **Temporarily closed:** The Purple Spoon (Valley Center), Bierocks Babe (moved to 104 N Baltimore, Derby; temporarily closed).
- **Already present under another spelling or status:** HuHot (hidden), La Hacienda Tacos & Tequila (5905 W Kellogg, active), YaYa's Euro Bistro (active), Lotte ("Lottē"), Le's Kitchen (= Pho Le's Kitchen), Doc Green's, Chick'N Max, Freezin Moo, Blalock, Gorditas Express, Mariscos El Tucanazo, Cafe Mexico/Villar's, SK Donuts (same address as "LCP Donuts"), Delano Bakery (same address as "The Bunnery").
- **Left unsure on purpose earlier (watchlist/README):** Pokemoto, Smallcakes, Peachwave, Oh K-Dog, Paris Banh Mi, Chicken Chicken, Fried Rice, The Eatery, Mexican Burritos, Tacos Mexican Fast Food. Also Sam's Southern Eatery (closed), W.O.W Cakes (not_a_restaurant), Elderslie Farm (seasonal, unsure).
- **Outside coverage:** Cheney, Mulvane, Garden Plain, Andale, Bentley, Mount Hope.

