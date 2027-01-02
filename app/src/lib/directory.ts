/**
 * The business directory: every Wichita business by category and neighborhood. It's a private beta until staff
 * switch directory_settings.live on; until then the database answers only staff and beta testers (each function
 * returns null for everyone else), so a null here means "not open to you yet".
 */
import { supabase } from '@/lib/supabase';

export type DirSettings = { live: boolean; price_monthly: number; price_yearly: number; neighborhood_min: number };
export type DirCategory = { slug: string; name: string; group: string; parent: string | null; icon: string | null; count: number };
/** `parent`: the bigger neighborhood an area sits inside (Clifton Square is in College Hill); its count includes the area. */
export type DirNeighborhood = { slug: string; name: string; kind: 'district' | 'suburb' | 'area'; count: number; parent?: string | null };
export type DirHome = { total: number; settings: DirSettings; categories: DirCategory[]; neighborhoods: DirNeighborhood[] };

/** A business as lists show it. */
export type DirCard = {
  id: string;
  slug: string;
  name: string;
  kind: string;
  category: string | null;
  neighborhood: string | null;
  address: string | null;
  phone: string | null;
  website: string | null;
  chain: boolean;
  featured: boolean;
  blurb: string | null;
  logo: string | null;
  lat: number | null;
  lng: number | null;
  /** Members' star average (one decimal) and how many reviews; null / 0 before the first. */
  rating: number | null;
  reviews: number;
  /** The price per person most reviewers picked, 1 ($) to 4 ($$$$). */
  price: number | null;
  /** On a main listing with branches (a bank): how many locations, itself included. */
  locations?: number | null;
};
export type DirList = { total: number; items: DirCard[] };

/** A business's own page. */
export type DirBusiness = DirCard & {
  description: string | null;
  email: string | null;
  opening_hours: string | null;
  claimed: boolean;
  local_pick: boolean;
  category_slug: string | null;
  neighborhood_slug: string | null;
  also: { slug: string; name: string }[];
  nearby: DirCard[];
  price_monthly: number | null;
  opened_on: string | null;
  opened_precision: 'day' | 'month' | 'year' | null;
  /** A place to eat or drink, so members can review it and add it to their To try list. */
  food: boolean;
  /** A link to the menu (places to eat). */
  menu_url?: string | null;
  /** A food truck, and where it usually parks (no fixed address). */
  truck?: boolean;
  usual_spot?: string | null;
  /** The owner of this claimed listing, or staff: can change the menu link. */
  can_edit?: boolean;
  /** How many reviewers picked a price. */
  price_votes: number;
  /** Members' most-recommended dishes, most first. */
  dishes: { dish: string; count: number }[];
  /** Newest first, with your own on top. Staff also see hidden ones. */
  review_list: Review[];
  /** A main listing's locations, itself included (null for a single location). */
  location_list?: DirLocation[] | null;
  /** On a branch's page: the main listing it belongs to. */
  parent?: { slug: string; name: string; locations: number } | null;
};

/** One location of a business with several (a bank branch). */
export type DirLocation = {
  slug: string;
  neighborhood: string | null;
  address: string | null;
  phone: string | null;
  website: string | null;
  opening_hours: string | null;
  lat: number | null;
  lng: number | null;
};

export type Review = {
  id: string;
  rating: number;
  body: string | null;
  dish: string | null;
  created_at: string;
  /** YYYY-MM-DD, when they went (if they said). */
  visited_on: string | null;
  /** They went "a while ago" (no day). */
  visited_while_ago?: boolean;
  price: number | null;
  name: string;
  mine: boolean;
  hidden: boolean;
};

/** What each price level means per person. */
export const PRICES = [
  { level: 1, sign: '$', label: 'Under $15' },
  { level: 2, sign: '$$', label: '$15–30' },
  { level: 3, sign: '$$$', label: '$30–60' },
  { level: 4, sign: '$$$$', label: '$60+' },
] as const;
export const priceSign = (n: number | null | undefined) => (n ? '$'.repeat(n) : null);

/** Today in Wichita, as YYYY-MM-DD. */
export function todayCentral(now = new Date()) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Chicago', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
}

/** The YYYY-MM-DD `n` days after (or before, if negative) a YYYY-MM-DD day. */
export function shiftDay(day: string, n: number) {
  const [y, m, d] = day.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + n, 12)).toISOString().slice(0, 10);
}

/** "Sat, Dec 27" (or "Dec 27, 2025" when it isn't this year) from YYYY-MM-DD. */
export function dayLabel(day: string, opts: { weekday?: boolean } = {}) {
  const [y, m, d] = day.split('-').map(Number);
  const date = new Date(Date.UTC(y, m - 1, d, 12));
  const thisYear = Number(todayCentral().slice(0, 4)) === y;
  return date.toLocaleDateString('en-US', {
    timeZone: 'UTC',
    weekday: opts.weekday ? 'short' : undefined,
    month: 'short',
    day: 'numeric',
    year: thisYear ? undefined : 'numeric',
  });
}

/** A pin on the directory map: every location gets one (each bank branch too). */
export type DirPin = {
  slug: string;
  name: string;
  lat: number;
  lng: number;
  icon: string | null;
  category: string | null;
  neighborhood: string | null;
  address: string | null;
  local: boolean;
  featured: boolean;
};
/** What a tap on the map asks for: a business's page, directions to it, or the bigger map. */
export type DirMapAction = { action: 'open' | 'directions' | 'pin' | 'expand'; slug?: string };

export type DirFilter = { category?: string; neighborhood?: string; query?: string; local?: boolean; limit?: number; offset?: number };

/** Directory pages show this many at a time; "Show more" loads the next. */
export const PAGE_SIZE = 40;

function db() {
  if (!supabase) throw new Error('Supabase is not connected yet.');
  return supabase;
}

/** Whether the directory is open to whoever is signed in (staff, beta testers, or everyone once live). */
export async function getDirectoryStatus(): Promise<{ open: boolean; live: boolean }> {
  const { data, error } = await db().rpc('directory_status');
  if (error) throw error;
  return (data as { open: boolean; live: boolean }) ?? { open: false, live: false };
}

export async function getDirectoryHome(): Promise<DirHome | null> {
  const { data, error } = await db().rpc('directory_home');
  if (error) throw error;
  return (data as DirHome) ?? null;
}

export async function listDirectory(f: DirFilter): Promise<DirList | null> {
  const { data, error } = await db().rpc('directory_list', {
    p_category: f.category ?? null,
    p_neighborhood: f.neighborhood ?? null,
    p_query: f.query?.trim() || null,
    p_local: !!f.local,
    p_limit: f.limit ?? PAGE_SIZE,
    p_offset: f.offset ?? 0,
  });
  if (error) throw error;
  return (data as DirList) ?? null;
}

/** Map pins for a category and/or neighborhood (and Locally owned), or one business's locations. */
export async function getDirectoryMap(f: { category?: string; neighborhood?: string; local?: boolean; business?: string }) {
  const { data, error } = await db().rpc('directory_map', {
    p_category: f.category ?? null,
    p_neighborhood: f.neighborhood ?? null,
    p_local: !!f.local,
    p_business: f.business ?? null,
  });
  if (error) throw error;
  return (data as { items: DirPin[] } | null) ?? null;
}

/** A business page, or `{ redirect }` when the slug belongs to a second copy of a place (go to the listed one). */
export async function getBusiness(slug: string): Promise<DirBusiness | { redirect: string } | null> {
  const { data, error } = await db().rpc('directory_business', { p_slug: slug });
  if (error) throw error;
  return (data as DirBusiness | { redirect: string }) ?? null;
}

/** The owner of a claimed listing (or staff) sets or clears its menu link. Returns the saved link. */
export async function setListingMenu(slug: string, menu: string): Promise<string | null> {
  const { data, error } = await db().rpc('set_listing_menu', { listing_slug: slug, menu });
  if (error) throw error;
  return (data as string | null) ?? null;
}

/** Leave or change your review of a place (one each). Stars are required; the words and the dish aren't. */
export async function saveReview(
  placeId: string,
  userId: string,
  r: { rating: number; body: string; dish: string; visited_on: string | null; visited_while_ago: boolean; price: number | null },
) {
  const { error } = await db()
    .from('place_reviews')
    .upsert(
      { place_id: placeId, user_id: userId, rating: r.rating, body: r.body, dish: r.dish, visited_on: r.visited_on,
        visited_while_ago: r.visited_while_ago,
        price: r.price,
      },
      { onConflict: 'place_id,user_id' },
    );
  if (error) throw error;
}

export async function deleteReview(id: string) {
  const { error } = await db().from('place_reviews').delete().eq('id', id);
  if (error) throw error;
}

/** Staff only: take a review off the page (or put it back). */
export async function setReviewHidden(id: string, hidden: boolean) {
  const { error } = await db().from('place_reviews').update({ hidden }).eq('id', id);
  if (error) throw error;
}

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/**
 * "Opened March 4, 2019", "Opened March 2019" or "Open since 2019", plus how many years and whether its
 * anniversary is this month (Central time). Null when we don't know.
 */
export function openedText(b: Pick<DirBusiness, 'opened_on' | 'opened_precision'>, now = new Date()) {
  if (!b.opened_on) return null;
  const [y, m, d] = b.opened_on.split('-').map(Number);
  const precision = b.opened_precision ?? 'day';
  const today = new Intl.DateTimeFormat('en-US', { timeZone: 'America/Chicago', year: 'numeric', month: 'numeric', day: 'numeric' })
    .formatToParts(now)
    .reduce<Record<string, number>>((a, p) => (p.type === 'literal' ? a : { ...a, [p.type]: Number(p.value) }), {});
  let years = today.year - y;
  if (precision !== 'year' && (today.month < m || (today.month === m && precision === 'day' && today.day < d))) years -= 1;
  const label =
    precision === 'year' ? `Open since ${y}` : precision === 'month' ? `Opened ${MONTHS[m - 1]} ${y}` : `Opened ${MONTHS[m - 1]} ${d}, ${y}`;
  return {
    label,
    years: Math.max(0, years),
    anniversary: precision !== 'year' && today.month === m && today.year > y ? today.year - y : null,
  };
}

/** The directory front page's quick filters: popular categories, and a few "eats" by neighborhood. */
export const QUICK_FILTERS: { label?: string; category?: string; neighborhood?: string }[] = [
  { category: 'restaurants' },
  { category: 'breakfast' },
  { category: 'coffee-shops' },
  { category: 'bars-breweries' },
  { category: 'bakeries-desserts' },
  { category: 'food-trucks' },
  { category: 'salons-barbershops' },
  { category: 'auto-repair' },
  { category: 'dentists' },
  { label: 'Old Town eats', category: 'restaurants', neighborhood: 'old-town' },
  { label: 'Delano eats', category: 'restaurants', neighborhood: 'delano' },
  { label: 'College Hill eats', category: 'restaurants', neighborhood: 'college-hill' },
  { label: 'Derby eats', category: 'restaurants', neighborhood: 'derby' },
];

/** How a neighborhood is described under its name. */
export const HOOD_KIND: Record<DirNeighborhood['kind'], string> = {
  district: 'Wichita district',
  suburb: 'Town near Wichita',
  area: 'Part of Wichita',
};

export const bizUrl = (slug: string) => `https://app.wichitalifeict.com/biz/${slug}`;
/** The directory's own web links, for sharing: its home, a category (optionally in a neighborhood), a neighborhood. */
export const directoryUrl = (path = '') => `https://app.wichitalifeict.com/directory${path}`;
