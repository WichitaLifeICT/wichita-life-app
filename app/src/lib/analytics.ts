import * as Linking from 'expo-linking';
import PostHog from 'posthog-react-native';
import { useCallback, useEffect } from 'react';
import { Platform } from 'react-native';

import { env, isPosthogConfigured } from '@/lib/env';

/**
 * One shared client; null until EXPO_PUBLIC_POSTHOG_KEY is set, so tracking is a no-op in dev.
 * Crashes and unhandled errors go to PostHog → Error tracking. Screens that crash while drawing
 * are reported by the error boundary in app/_layout.tsx.
 */
export const posthog = isPosthogConfigured
  ? new PostHog(env.posthogKey, {
      host: env.posthogHost,
      errorTracking: { autocapture: { uncaughtExceptions: true, unhandledRejections: true } },
    })
  : null;

/**
 * Every product event the app sends, with its properties. Adding an event here is
 * the only way to send one, so the PostHog dashboard stays tidy. See docs/ANALYTICS.md.
 */
/** Where in the app an event was seen or tapped. */
export type EventPlace = 'today' | 'for_you' | 'music_tonight' | 'events' | 'saved' | 'search' | 'plan' | 'push';

export type AnalyticsEvents = {
  onboarding_step_viewed: { step: 'welcome' | 'interests' | 'notifications' };
  onboarding_completed: {
    interests: string[];
    notifications: boolean;
    skipped: boolean;
    deals: boolean;
    /** Left the "Also send me the newsletter" box ticked. */
    newsletter: boolean;
  };
  notification_permission_result: {
    granted: boolean;
    // phone_settings: turned on in the phone's Settings (counted when they come back to the app).
    source: 'onboarding' | 'giveaway' | 'settings' | 'save_event' | 'friends' | 'android_catch_up' | 'phone_settings';
  };
  /** Turned on Giveaways & deals (opt-in promotional pushes). Onboarding opt-ins show as onboarding_completed deals = true. */
  deals_opted_in: { source: 'giveaway' };
  /** `job` and `campaign` come from the server (see push_sent, which it records for every member it reaches). */
  push_opened: { kind: string; job?: string; campaign?: string; target?: string };
  /** Opened the Picked for you screen a recommendation push opens: `shown` of the `sent` events are still on. */
  picks_viewed: { for: string; shown: number; sent: number };
  /** Changed a switch on Account → Notifications. */
  notification_pref_changed: { pref: string; on: boolean };
  appearance_changed: { appearance: 'auto' | 'light' | 'dark' };
  /** Tapped a sign-in button. `reason` is what asked them to sign in (e.g. "Sign in to enter the giveaway"). */
  sign_in_started: { method: SignInMethod; reason?: string };
  sign_in_code_sent: { resend: boolean };
  sign_in_failed: { method: SignInMethod; step: string; error: string };
  /** A session started on this phone or browser (any method, including email links and Google on the web). */
  sign_in_completed: { method: string; new_account: boolean };
  /** Saw the giveaway (the Play tab, or its card on Today). Once per giveaway per visit. */
  giveaway_viewed: { giveaway_id: string; from: 'play' | 'today' };
  /** Opened app.wichitalifeict.com/get (the store link to share), before being sent to the right store. */
  app_link_opened: { from: string; device: 'ios' | 'android' | 'desktop' };
  /**
   * Tapped a store button: the /get page, the website's "Get the free app" bar (from: web_bar on a computer,
   * web_bar_phone on a phone), the card after entering a giveaway on the website (giveaway_web) or Account (account_web).
   */
  app_store_tapped: { from: string; store: 'app_store' | 'google_play' | 'get_page' };
  /** Closed the website's "Get the free app" bar; it stays hidden for 30 days. */
  app_bar_closed: { phone?: boolean };
  /** Tapped a button that opens the phone's notification settings for Wichita Life (after saying no before). */
  notification_settings_opened: { from: 'account' | 'giveaway' | 'friends' | 'inbox' };
  /** Opened the Notifications screen (🔔 in the header, or Account). */
  inbox_opened: { unread: number };
  /** Tapped a notification on the Notifications screen. */
  inbox_opened_item: { job: string };
  /** from: 'spotlight' when opened from Explore → Spotlights. */
  guide_opened: { slug: string; from?: 'spotlight' };
  /** Tapped a place's link inside an app guide (for telling businesses how many people we sent). */
  guide_link_opened: { slug: string; name: string };
  /** Tapped "What did we miss?" on a guide (or "Know one?" on an empty section of it). */
  guide_suggest_opened: { slug: string; section?: string };
  game_opened: { game: string; from: 'today' | 'play' | 'link' };
  /** Shared a "Try to beat my score!" mini golf challenge from the result card (in the app). */
  golf_challenge_shared: { hole: number; strokes: number };
  /** Shared a "Try to beat my score!" pinball challenge from the game-over card (in the app). */
  pinball_challenge_shared: { score: number };
  /** Shared a game from its top bar (an invite to play, not a score challenge). */
  game_shared: { game: string };
  story_opened: { post_id: string; kind: string; from: 'today' | 'explore' | 'push' };
  news_opened: { source: string; url: string };
  /** An event card was at least half on screen (once per event and place per app visit). */
  event_impression: { event_id: string; title: string; from: EventPlace };
  /** Someone tapped an event to open it. (Before Nov 13 this was event_viewed.) */
  event_clicked: { event_id: string; title: string; from: EventPlace };
  event_saved: { event_id: string; saved: boolean };
  event_shared: { event_id: string };
  /** Opened the question of the day popup from its tile on Today. */
  daily_question_opened: { answered: boolean };
  /** Folded or opened a section on Today (music, picked, weekend, feed). */
  today_section_folded: { section: string; folded: boolean };
  /** Tapped an Invite button (`from`: the screen, e.g. today, play, header:events). */
  invite_shared: { from: string; signed_in: boolean };
  /** Tapped “Say hi on the board” in the popup after joining a group. */
  group_welcome_post: { group_id: string };
  /** Opened an event a friend sent them, from the “From your friends” card on Today. */
  friend_event_opened: { from: string };
  /** Sent an event to friends in the app (`friends` = how many got it). */
  event_sent_to_friends: { event_id: string; friends: number; note: boolean };
  event_calendar_added: { event_id: string };
  event_directions: { event_id: string };
  event_link_opened: { event_id: string; url: string };
  events_filtered: { filter: string };
  /** Opened a big annual race's site from Events > Sports > Races. */
  race_opened: { race: string };
  pick_dismissed: { event_id: string; action: 'hide' | 'interest'; interest?: string };
  interests_set: { interests: string[]; from: 'today' };
  search_used: { query: string; results: number };
  search_opened: { kind: string };
  /** `place_id` is the restaurant it came up with (since Dec 4); none when nothing matched. */
  eat_picked: { category: string; local_only: boolean; again: boolean; place_id?: string };
  activity_picked: { kind: string; again: boolean; activity_id?: string };
  /** A happy hour, trivia night or other weekly special's card was half on screen (once per visit). */
  special_impression: { special_id: string; kind: string };
  activity_opened: { activity_id: string; action: 'directions' | 'website' };
  /** The rotating card at the top of Today. */
  today_carousel: { slide: 'directory' | 'eat' | 'do' | 'deals'; action: 'open' | 'pick' | 'more' | 'claim' | 'swipe' };
  eat_opened: { place_id: string; action: 'directions' | 'website' | 'call' };
  /** Saved (or un-saved) a restaurant or thing to do to try later (list to_try), or any other business (saved). */
  spot_saved: {
    kind: 'place' | 'activity';
    id: string;
    name: string;
    saved: boolean;
    from: 'eat_picker' | 'activity_picker' | 'saved_list' | 'business_page';
    list?: 'to_try' | 'saved';
  };
  weekly_suggested: { kind: string };
  plan_created: { from: 'plans' | 'add_to_plan' };
  plan_item_added: { kind: string; new_plan: boolean };
  plan_shared: { items: number };
  plan_calendar_added: { mine: boolean; items: number };
  calendar_subscribed: { how: 'subscribe' | 'link' };
  plan_posted: { items: number };
  plan_joined: { joining: boolean };
  plan_sent_to_friends: { friends: number };
  friend_link_shared: { how: 'link' | 'qr' };
  friend_added: { how: 'link' | 'request' };
  plan_copied: { from: 'public' | 'link' };
  plan_reported: { plan_id: string };
  plan_viewed_shared: { mine: boolean; items: number };
  weekly_opened: { special_id: string; kind: string; action: 'directions' | 'link' | 'share' };
  event_submit_opened: { from: 'events' };
  job_opened: { url: string };
  sponsor_clicked: { sponsor: string; placement: 'feed' };
  /** The sponsored post in the feed was half on screen (once per sponsor per visit). */
  sponsor_impression: { sponsor: string; placement: 'feed' };
  /** Tapped the button on a staff announcement at the top of Today. */
  announcement_clicked: { announcement_id: string; headline: string };
  /** Closed a staff announcement (it stays hidden on that phone or browser). */
  announcement_dismissed: { announcement_id: string };
  /** Opened the Wichita Life Shopify store. */
  /** from: push (a staff push set to open the shop) or link (an app.wichitalifeict.com/shop link). */
  shop_opened: { from: 'explore' | 'account' | 'push' | 'link'; product?: string };
  giveaway_entered: { giveaway_id: string };
  giveaway_bonus_started: { giveaway_id: string; kind: 'share' | 'newsletter' | 'save_event' | 'poll_vote' };
  meetup_rsvp: { meetup_id: string; status: 'going' | 'waitlist' | 'canceled' };
  group_joined: { group_id: string; joined: boolean };
  group_opened: { slug: string };
  meetup_signup_opened: { meetup_id: string };
  club_opened: { club_id: string; category: string };
  club_suggested: { type: 'club' | 'group'; category?: string };
  thread_opened: { thread_id: string };
  thread_submitted: { category: string };
  reply_posted: { thread_id: string };
  thread_liked: { thread_id: string; liked: boolean; group: string | null; from: 'board' | 'post' };
  thread_comment_tapped: { thread_id: string; group: string | null };
  lights_card_tapped: { from: 'today'; spots: number };
  /** Share at the top of the map (the website map sends the same event, with how: copied on computers). */
  map_shared: { tab: string; how: 'sheet' | 'copied' };
  content_reported: { kind: 'thread' | 'reply' };
  feedback_sent: { kind: string };
  /** Replied to a Wichita Life notification that takes replies (the reply goes to staff only). */
  push_replied: { push: string };
  spotlight_nominate_opened: { from: string };
  /** self: nominated themselves; picks: shared the nominee's favorite spots. */
  spotlight_nominated: { signed_in: boolean; self?: boolean; picks?: boolean };
  poll_voted: { poll_id: string; changed: boolean; daily?: boolean };
  poll_suggested: { poll_id: string };
  /** list: 'new' to the newsletter list, 'rejoined' after unsubscribing, or 'already' subscribed (no change). */
  newsletter_signup: { source: 'explore' | 'giveaway' | 'onboarding' | 'today'; list?: 'new' | 'rejoined' | 'already' };
  /** The newsletter invite on Today came into view (members not on the list; once per launch). */
  newsletter_invite_seen: { days_since_join: number };
  /** Not now on the newsletter invite. */
  newsletter_invite_dismissed: { days_since_join: number };
  sign_in_prompt_tapped: { from: string };
  /** Saw "Sign up to enter this week's giveaway" on a phone's first open while signed out (once per phone). */
  signup_intro_viewed: { giveaway: boolean };
  /** The business directory (private beta until launch). from: where the tap came from (search, a category, a business…). */
  directory_opened: Record<string, never>;
  directory_opened_from: { from: 'explore' | 'explore_restaurants' | 'explore_search' | 'explore_category' | 'today' };
  directory_search: { query: string; results: number };
  directory_quick_filter: { label: string };
  directory_filter: { from: string; category?: string; neighborhood?: string; local?: boolean; map?: boolean };
  directory_category_opened: { slug: string; hood: string | null };
  directory_neighborhood_opened: { slug: string };
  directory_map_opened: { category: string | null; neighborhood: string | null; business: string | null; pins: number };
  directory_map_action: { slug: string; action: string; from: string };
  /** The local musicians list (Live music tab). */
  musicians_opened: { from: string };
  musicians_filter: { genre: string | null; query: boolean };
  musician_link_opened: { slug: string; kind: string };
  musician_show_opened: { slug: string; event_id: string };
  musician_submit_opened: { from: string };
  directory_business_opened: { slug: string; from: string; featured: boolean };
  directory_business_viewed: { slug: string; featured: boolean; claimed: boolean };
  /** Directions, call or website on a business page (for telling businesses how many people we sent). */
  directory_business_action: { slug: string; action: string };
  /** "Get featured" / "Claim it" on the bar at the bottom of directory pages. */
  /** Shared a directory page with the Share button (page: home, category:<slug>, neighborhood:<slug>, biz:<slug>). */
  directory_shared: { page: string };
  directory_get_featured: { from: string };
  directory_claim_sent: { kind: 'claim' | 'add'; role: string; from: string };
  directory_claim_found: { slug: string };
  directory_add_started: Record<string, never>;
  /** Posted or changed a review of a place to eat or drink (no text sent here). */
  /** The "Been to ___ yet?" card on Today for a To try restaurant (shown, tapped Rate it, or Not yet), days since it was added. */
  review_nudge: { action: 'shown' | 'rate' | 'later'; slug: string; days: number };
  review_saved: { slug: string; rating: number; dish: boolean; words: boolean; edit: boolean; dated: boolean; while_ago: boolean; price: boolean };
  /** Opened Your spots (To try list and review history). */
  my_spots_opened: { from: string };
  my_spots_tab: { tab: 'to_try' | 'saved' | 'been' };
  my_spots_map: { tab: 'to_try' | 'saved' | 'been' };
  review_deleted: { slug: string };
};

export type SignInMethod = 'apple' | 'google' | 'email' | 'password';

export type AnalyticsEvent = keyof AnalyticsEvents;

/** Typed wrapper around PostHog for code outside components. Safe to call when PostHog isn't configured. */
export function track<E extends AnalyticsEvent>(event: E, props: AnalyticsEvents[E]) {
  posthog?.capture(event, props as Record<string, string | number | boolean | string[]>);
}

/** Typed wrapper around PostHog. Safe to call when PostHog isn't configured. */
export function useTrack() {
  return useCallback(<E extends AnalyticsEvent>(event: E, props: AnalyticsEvents[E]) => track(event, props), []);
}

/**
 * Opening the app or site once with ?team=1 marks that phone or browser as staff, so it's left out
 * of PostHog's numbers even when nobody is signed in (Internal / Test users cohort). Harmless if a
 * member finds it: it only hides their own visits from our charts.
 */
export function useTeamDeviceFlag() {
  const url = Linking.useLinkingURL();
  useEffect(() => {
    const href = Platform.OS === 'web' && typeof window !== 'undefined' ? window.location.href : url;
    if (href && Linking.parse(href).queryParams?.team === '1') {
      posthog?.capture('$set', { $set: { $internal_or_test_user: true } });
    }
  }, [url]);
}
