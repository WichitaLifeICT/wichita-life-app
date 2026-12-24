/** Row shapes for the tables in supabase/migrations. Keep in sync with the SQL. */

export type PostKind = 'daily' | 'deep' | 'weekend' | 'spotlight' | 'guide';

export type Post = {
  id: string;
  title: string;
  subtitle: string | null;
  slug: string;
  url: string;
  kind: PostKind;
  excerpt: string | null;
  thumbnail_url: string | null;
  featured: boolean;
  published_at: string;
};

export type EventItem = {
  id: string;
  source: string;
  title: string;
  description: string | null;
  starts_at: string;
  ends_at: string | null;
  all_day: boolean;
  /** No real time on the calendar yet; shown as "Time TBD". */
  time_tbd?: boolean;
  venue: string | null;
  address: string | null;
  price_text: string | null;
  url: string | null;
  image_url: string | null;
  tags: string[];
  /** The calendar's own tags ("Live Music", "Rock", "Date Night"…), from sync-events. */
  calendar_tags: string[];
  /** Marked sponsored by staff in the app. */
  is_sponsored: boolean;
  /** Featured on the events calendar, which also counts as sponsored. */
  featured?: boolean;
};

export type NewsItem = {
  id: string;
  source_name: string;
  title: string;
  url: string;
  published_at: string;
};

export type Job = {
  id: string;
  title: string;
  company: string;
  url: string;
  pay_text: string | null;
  location: string | null;
  job_type: string | null;
  posted_at: string;
};

export type Sponsor = {
  id: string;
  name: string;
  headline: string;
  body: string | null;
  cta_label: string | null;
  cta_url: string | null;
};

/** A staff message at the top of Today (Staff tools → Announcements), while it's live. */
export type Announcement = {
  id: string;
  headline: string;
  body: string | null;
  cta_label: string | null;
  /** https://… or an app page like /play. */
  cta_url: string | null;
};

export type Meetup = {
  id: string;
  title: string;
  description: string | null;
  starts_at: string;
  area: string;
  capacity: number;
  going: number;
  /** Hosted elsewhere: the button opens this sign-up page instead of RSVPing in the app. */
  signup_url: string | null;
  /** The Wichita Life group it's for, if any. */
  group: { name: string; slug: string } | null;
};

export type Group = {
  id: string;
  slug: string;
  name: string;
  description: string | null;
  members: number;
};

/** 'group' posts belong to a Wichita Life group's board. */
export type ThreadCategory = 'recommendations' | 'ask' | 'free_for_sale' | 'lost_found' | 'group';

export type Thread = {
  id: string;
  author_id: string;
  category: ThreadCategory;
  title: string;
  body: string;
  status: 'pending' | 'approved' | 'removed';
  created_at: string;
  author_name: string;
  /** How many comments (stored as replies). */
  replies: number;
  likes: number;
  /** This member liked it (always false signed out). */
  liked: boolean;
  /** Set for posts on a group's board. */
  group: { name: string; slug: string } | null;
};

export type Reply = {
  id: string;
  thread_id: string;
  author_id: string;
  body: string;
  created_at: string;
  author_name: string;
};

export type Giveaway = {
  id: string;
  title: string;
  prize: string;
  description: string | null;
  sponsor_name: string | null;
  ends_at: string;
  rules_url: string;
  entrants: number;
};

export type GiveawayRules = {
  id: string;
  title: string;
  prize: string;
  prize_value: number | null;
  prize_provider: string | null;
  sponsor_name: string | null;
  starts_at: string;
  ends_at: string;
};

export type Guide = {
  id: string;
  slug: string;
  title: string;
  summary: string | null;
  image_url: string | null;
  url: string;
  position: number;
  updated_at: string | null;
  /** 'site' guides open on wichitalifeict.com; 'app' guides are read in the app (/guide/[slug]). */
  source: 'site' | 'app';
  /** 'spotlight': a person, business or group and their picks (Explore → Spotlights). Missing on older servers. */
  kind?: 'guide' | 'spotlight';
};

/** One place in an app guide. */
export type GuideItem = { name: string; note?: string; address?: string; url?: string; link_label?: string };
export type GuideSection = { title: string; intro?: string; items: GuideItem[] };
/** An app guide with its content. */
export type GuideWithSections = Guide & { sections: GuideSection[] };

/** An in-stock product from the Wichita Life Shopify store (synced every 6 hours). */
/** Wichita right now, from the National Weather Service (sync-weather). */
export type Weather = { temp_f: number; conditions: string | null; icon: string; high_f: number | null; low_f: number | null };

export type ShopProduct = {
  id: number;
  handle: string;
  title: string;
  price: number;
  image_url: string | null;
  url: string;
};

export type Profile = {
  id: string;
  display_name: string;
  interests: string[];
  role: 'member' | 'moderator' | 'admin';
  /** The App Store reviewer's account and other test accounts: works normally, never counted. */
  test_account?: boolean;
  onboarded_at: string | null;
  /** Your invite code (shown to friends; joining with it counts as your referral). */
  referral_code: string;
  /** Secret code in your friend link; anyone with it can add you right away. */
  friend_code: string;
  created_at: string;
};

export type NotificationPrefs = {
  reminders: boolean;
  friends: boolean;
  /** Comments and likes on my board posts (bundled: comments hourly at most, likes daily). */
  posts: boolean;
  weekend: boolean;
  tonight: boolean;
  daily: boolean;
  /** Giveaways & deals: promotional, so opt-in only. */
  giveaways: boolean;
  breaking: boolean;
};
