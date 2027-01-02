# Roadmap

## 1. Setup
- [x] GitHub repo, Expo app, database tables and security rules, starter content
- [x] CI: typecheck, lint, database security tests, server function checks
- [x] Supabase project created, migration pushed, starter content loaded
- [x] PostHog project created, key added to `app/.env`
- [x] Apple Developer account ($99/year). A business enrollment needs a D-U-N-S number, which can take days to weeks.
- [x] Google Play developer account ($25 one time)

## 2. Read-only app (this build)
- [x] Today: hero story, giveaway card, this weekend, news + Wichita Life feed, sponsor slot, jobs
- [x] Events: filters, grouped by day, event details, link to events.wichitalifeict.com
- [x] Live Music view (Events tab), tonight's shows on Today, genre chips from the calendar's tags
- [x] Meet: meetups, groups and community board
- [x] RSVPs with waitlist, joining groups, posting for review, report and block
- [x] Play (was Win): current giveaway with countdown and rules, plus Wichita Life Games (Wheatle, Crossroads, Troll Patrol) from games.wichitalifeict.com
- [x] Explore (was Read): all posts by type, newsletter subscribe link, local guides from wichitalifeict.com/guides (daily sync)
- [x] `sync-beehiiv` and `sync-news` server jobs
- [x] Events sync from events.wichitalifeict.com (What's Good calendar pages, every 3 hours)
- [x] Jobs sync from jobs.wichitalifeict.com (Kardow RSS feed, daily; app shows the 15 newest)
- [x] Local news: KSN, KWCH, KAKE, KMUW, Wichita Eagle, Wichita Business Journal (`news_sources` table)
- [x] First TestFlight / internal test build to the dinner club

## 3. Accounts, notifications, giveaways
- [x] Send feedback (with Staff tools inbox) and PostHog in-app polls
- [x] Welcome screens for new members: interests and a notification prompt
- [x] Staff tools for groups and sponsors; meetup reminders the evening before (with saved-event reminders)
- [x] Crash reporting to PostHog error tracking; dashboard guide in docs/ANALYTICS.md
- [x] Spotlights: Explore tab with a Nominate someone form; new spotlight stories show there (old ones hidden)
- [x] Members suggest weekly specials; staff approve in Staff tools
- [x] Giveaway bonus: +1 entry for voting in Wichita votes (once per giveaway)
- [x] Notifications by interest: personalized Thursday push, staff pushes by interest, ✕ not interested on picks
- [x] Search across events, restaurants, weekly specials, stories, guides and jobs
- [x] Where should I eat? (random local restaurant on Explore; list from OpenStreetMap, curated in Staff tools → Restaurants)
- [x] Today's top card rotates (Jan 1, 2027): directory, Where should I eat?, What should we do? and today's deals, all the same size, pickers work on the card
- [x] Google cross-check (Jan 1, 2027): every listing checked with the google-place-check function (key in the GOOGLE_PLACES_API_KEY secret); 41 closed listings hidden; monthly recheck of the watch list and listings
- [x] Fill restaurant gaps (Jan 1, 2027): 165 watch-list spots Google shows open were added (321 to 486 food spots); the rest stay on supabase/places/watchlist.json
- [x] Weekly specials (happy hours, trivia, karaoke) on Events → Weekly, with a Today card and Staff tools page
- [ ] Sync weekly specials from the events calendar once it supports recurring events
- [x] Personalized Today: "Picked for you" from members' interests
- [x] Sign-in emails sent through Resend (notify.wichitalifeict.com)
- [x] Wichita votes ("best coffee") on Explore and Today, member suggestions, Staff tools → Votes
- [x] Submit an event button (opens the calendar's Add Event form)
- [x] Sign in with email (link or 6-digit code) and Google
- [x] Sign in with Apple (needs the Apple Developer account)
- [x] Account page: name, saved events, notification settings, sign out, delete account
- [x] Onboarding: interests and the notification prompt
- [x] Save events
- [x] Reminder push the evening before a saved event (push-jobs)
- [x] Enter giveaways; saved-event bonus added by the database
- [x] Newsletter bonus (one-tap subscribe through beehiiv) and invite-a-friend bonus (+3 per friend, up to 15)
- [x] Newsletter signup from the app, through the beehiiv API on the server
- [x] Daily 7am push and the Thursday weekend guide (push-jobs)
- [x] Staff tools at /admin: board review and reports, giveaways and winner draws, meetups and attendees, featured stories, pushes

## 4. Meet
- [x] RSVP and waitlist (the database rules already handle capacity)
- [x] Join groups; each group has a page with its meetups and its own board
- [x] Group meetups notify the group's members; staff can push to a group and see who joined
- [x] Board: post, reply, report, block. A member's first post is reviewed; after that they post right away. Two reports send a post back for review
- [x] Moderation queue in the admin site
- [x] Clubs around town, checked monthly by a bot (Grok); inactive ones drop off
- [x] Notify a post's author when someone replies or likes it
- [ ] Notify group members of new group posts, if they want it
- [ ] Member-hosted meetups: trusted members propose a meetup for their group, staff approve

## 5. Launch
- [x] Privacy policy, terms, community guidelines
- [x] Official giveaway rules ("no purchase necessary", eligibility, how winners are drawn)
- [x] Delete-account option in the app (Apple requires it)
- [ ] Store listings, screenshots, App Store review
- [ ] Announce in the newsletter, with a launch giveaway that requires notifications to be on

## 6. Plans (itineraries)
- [x] "Add to plan" on events, weekly specials (trivia, happy hours…), places to eat and meetups
- [x] Members keep several plans at once ("This weekend", "Mom's visit", "Date night"), each with a name and optional dates; items sort by day and time, and weekly specials land on their next date
- [x] Share a plan as a link (app.wichitalifeict.com/plan/…) that anyone can view, in the app or on the web; the owner can turn sharing off
- [x] Post a plan publicly ("Plans around Wichita"): staff approve, staff picks first, anyone can copy one, report
- [x] Shared plan links carry the sharer's invite code; the web view invites friends to join
- [x] "I'm in" on shared and public plans; the owner gets a push, and everyone in gets the reminder
- [ ] Later: let friends add to a shared plan
- [x] Remind members the evening before a plan starts
- [x] "Add plan to calendar": one tap puts every item (times, addresses) in the phone calendar; also for friends who tap I'm in
- [x] Calendar subscription: a private per-member feed of plans and saved events that phone and Google calendars keep in sync

## 7. Stickier
- [x] Friends: add from a friend link or QR code (instant) or from an I'm in list (request); Friends on Meet and Account
- [x] Friends see plans you show to friends; send a plan to chosen friends; "Ana and Ben saved this" on events
- [x] Question of the day streaks (🔥 days in a row; every 7th day in a row is +1 giveaway entry)
- [x] Friday 4pm "Tonight in Wichita" push with three picks by interests
- [x] Fewer, better pushes (Nov 9; everyone moved to the new defaults): personal ones first (reminders, friends and plans); Tuesday 5pm "Coming up this week" only for members with something saved or planned; Thursday 8am "Your weekend" leads with their own plans, then picks; Friday "Tonight" only for members with nothing planned; "Today in Wichita" is opt-in (8am); "Giveaways & deals" is opt-in (Apple rule for promotions), one a week; nothing member-triggered between 9pm and 8am (held until 8am)
- [x] No double sends: scheduled pushes and the staff digest claim their day before sending (a re-run skips); member-triggered pushes (plan joins, friends, plan sends) skip repeats within a day; staff "Send a push" locks while sending
- [x] Separate switches in Account: reminders, friends and plans, your weekend, Tonight, Today in Wichita, giveaways & deals, big local news
- [ ] More notification choices: pick the time for the morning push and reminders (or none); limit pushes to your interests; your own quiet hours; a "pause all for a week" switch; a switch for group posts
- [ ] Follow a venue or artist: one push when they add a show
- [ ] Rating prompt at a happy moment (3rd saved event or a finished plan), once the app is live
- [ ] App Store In-App Events for giveaways and big local events
- [ ] Home-screen widget: Tonight in Wichita / your next plan (new build)
- [ ] Streak freeze (one a week)
- [ ] Wheatle and Troll Patrol leaderboards, including among friends
- [ ] Weekly recap in the app ("3 events saved, 5-day streak, Ana joined your plan")
- [x] Android app links (assetlinks.json) after the first Play upload (app side ships in 1.0.1)
- [ ] Android push notifications: Firebase project + google-services.json in the app, FCM key on Expo, then a new Android build (until then Android members get no pushes)
- [ ] Member card with monthly perks (Insider)
- [ ] Wichita passport: check in at local spots, badges, leaderboard
- [ ] Final Friday plan every month (art crawl stops, food, after-parties) as a built-in monthly reason to open the app
- [x] Monthly sponsor and business reports from PostHog; claimed listings see their own numbers (owner emails built, switched off until Landon turns them on)
- [ ] Partners: Visit Wichita, Downtown Wichita, Wichita State (orientation, dorms, international students), local TV
- [ ] Spanish: the app's own text in Spanish (follows the phone's language, with a switch in Account), Spanish store listing, Spanish pushes; listings stay in their original language at first, then auto-translate event and story summaries with a "translated" note

## 8. Nonprofits and volunteering (added Jan 1, 2027)
- [ ] Nonprofits section: local nonprofits by cause (animals, hunger, kids, arts, health, housing, veterans…), each with its own page: what they do, how to help, a donate link, and their upcoming events
- [ ] Volunteer opportunities: one-time and ongoing shifts (day, time, place, age limits, sign-up link), filtered by cause, day and "good for groups / families / kids"; on the calendar and the map
- [ ] Nonprofits claim their page for free (like businesses) and post their own volunteer shifts and events (approval first)
- [ ] Give back picks: a slot in the weekly push and newsletter; seasonal giving guides (toy drives, food drives, adopt-a-family, MLK Day of Service)
- [ ] Your volunteering in Your spots: shifts you signed up for, with reminders, and the hours you've given (optional)

## Later
- **Top 5 restaurants (idea, Jan 1, 2027).** Members pick and order their own top 5 Wichita restaurants, shown on Your spots and shareable as a card; later, a community Top 5 from everyone's picks.
- **Featured pricing hidden (Dec 30, 2026).** Claiming a listing is free for now; the $29/month Featured price no longer shows anywhere in the app. Prices stay in `directory_settings` for when paid Featured launches.
- Your spots: a month calendar on Been there, with the days you went filled in; tap a day to see that day's reviews (built Dec 30, 2026, then parked to keep the page simple; `app/src/components/month-calendar.tsx` is still used by the review form's "Pick a day")
- Perks and a member card, ticket sales for your own events, scavenger hunts, a daily trivia game, premium "Insider" tier
- **Post events straight to the app (to consider, Jan 2, 2027).** Let businesses and members submit events in the app itself (with the same review before they go live), instead of sending them to the What's Good calendar first and syncing from there. Fewer steps, fewer copies of one event, and submitters could fix their own listings.
