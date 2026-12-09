import { dayKey, isThisWeekend } from '@/lib/format';
import type { EventItem } from '@/lib/types';

/**
 * Event categories. `tags` are ours (staff can edit them); `calendar_tags` come from the
 * Wichita Life calendar. Either one counts.
 */
type Tagged = { tags?: string[] | null; calendar_tags?: string[] | null };

const has = (e: Tagged, ours: string, ...calendar: string[]) =>
  !!e.tags?.includes(ours) || calendar.some((t) => e.calendar_tags?.includes(t));

export const isLiveMusic = (e: Tagged) => has(e, 'music', 'Live Music');
export const isFree = (e: EventItem) => has(e, 'free', 'Free') || /^free$/i.test(e.price_text ?? '');
export const isFamily = (e: Tagged) => has(e, 'family', 'Family Friendly');
export const isFoodDrink = (e: Tagged) =>
  has(e, 'food', 'Food', 'Eat', 'Dinner', 'Brunch', 'Lunch', 'Drinks', 'Craft Beer', 'Wine Lovers', 'Whiskey Lovers');

/** How each onboarding interest (lib/interests.ts) shows up in event tags. */
const INTEREST_MATCH: Record<string, (e: Tagged) => boolean> = {
  music: isLiveMusic,
  food: isFoodDrink,
  family: isFamily,
  arts: (e) => has(e, 'arts', 'Performing Arts', 'Museum', 'Local Artisans', 'Crafty', 'Workshop'),
  outdoors: (e) => has(e, 'outdoors', 'Outdoor', 'Nature', 'Walking', 'Scenic Views'),
  sports: (e) => has(e, 'sports', 'Sport', 'Watching Sports'),
  nightlife: (e) => has(e, 'nightlife', 'Late Night', 'Dancing', 'Comedy', 'Date Night', 'Dj', 'Karaoke', 'Dive Bar'),
  festivals: (e) => has(e, 'festivals', 'Festival', 'Market', 'Seasonal'),
  games: (e) => has(e, 'games', 'Games', 'Trivia'),
  meetups: (e) => has(e, 'meetups', 'Make Friends', 'Local Groups'),
};

/** Most specific first: a trivia night at a brewery is ♟️, not 🍔. */
const EVENT_ICONS: [string, string][] = [
  ['games', '♟️'],
  ['arts', '🎨'],
  ['music', '🎵'],
  ['sports', '🏀'],
  ['festivals', '🎪'],
  ['food', '🍔'],
  ['nightlife', '🍸'],
  ['outdoors', '🌳'],
  ['family', '👨‍👩‍👧'],
];

/** An icon for what kind of event this is, from its tags (📅 when nothing fits). */
export const eventIcon = (e: Tagged) => EVENT_ICONS.find(([id]) => INTEREST_MATCH[id](e))?.[1] ?? '📅';

/** The member's interests this event fits, in the order they're listed in lib/interests.ts. */
export const interestsOf = (e: EventItem, interests: string[]) =>
  interests.filter((i) => INTEREST_MATCH[i]?.(e));

const isLocalFavorite = (e: EventItem) => has(e, 'local_favorite', 'Local Favorite', 'Tourist Favorite');
const wichitaHour = new Intl.DateTimeFormat('en-US', { timeZone: 'America/Chicago', hour: '2-digit', hour12: false });

/**
 * How good a pick an event is for these interests. Fitting more of them counts most; local
 * favorites, evenings and this weekend (things people make plans for) get a nudge; listings that
 * run all day for weeks (a museum exhibit) and far-off dates rank lower. 0 means it doesn't fit.
 */
export function pickScore(e: EventItem, interests: string[], now = Date.now()) {
  const fits = interestsOf(e, interests).length;
  if (!fits) return 0;
  let score = fits * 2;
  if (isLocalFavorite(e)) score += 1;
  if (e.featured) score += 0.5;
  const timed = !e.all_day && !e.time_tbd;
  if (timed && parseInt(wichitaHour.format(new Date(e.starts_at)), 10) >= 17) score += 0.5;
  if (isThisWeekend(e.starts_at)) score += 0.5;
  if (e.all_day) score -= 1;
  score -= Math.max(0, (Date.parse(e.starts_at) - now) / 86_400_000) * 0.15;
  return Math.max(score, 0.01);
}

/**
 * Events that fit the member's interests, best picks first, mixed so one interest can't fill the
 * row (at most 3 each unless nothing else fits) and a repeating listing shows once.
 * Returns [] when they haven't picked any interests that map to events.
 */
export function pickedFor(events: EventItem[], interests: string[], limit = 8, now = Date.now()) {
  const ranked = events
    .map((e) => ({ e, score: pickScore(e, interests, now), first: interestsOf(e, interests)[0] }))
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score || a.e.starts_at.localeCompare(b.e.starts_at));
  const picked: EventItem[] = [];
  const later: EventItem[] = [];
  const perInterest = new Map<string, number>();
  const titles = new Set<string>();
  for (const x of ranked) {
    const title = x.e.title.trim().toLowerCase();
    if (titles.has(title)) continue;
    titles.add(title);
    const n = perInterest.get(x.first) ?? 0;
    if (n >= 3) later.push(x.e);
    else if (picked.length < limit) {
      perInterest.set(x.first, n + 1);
      picked.push(x.e);
    }
  }
  return [...picked, ...later].slice(0, limit);
}

/** Events that fit any of the member's interests (the Events tab's "For you" chip). */
export const fitsInterests = (e: EventItem, interests: string[]) => interestsOf(e, interests).length > 0;

// Calendar tags that are music genres, in the order chips appear. Display names on the right.
const GENRES: [tag: string, label: string][] = [
  ['Rock', 'Rock'],
  ['Jazz', 'Jazz'],
  ['Blues', 'Blues'],
  ['Soul', 'Soul'],
  ['Funk', 'Funk'],
  ['Country', 'Country'],
  ['Folk', 'Folk'],
  ['Singer-songwriter', 'Singer-songwriter'],
  ['Pop', 'Pop'],
  ['Alt - Indie', 'Indie'],
  ['Punk', 'Punk'],
  ['Metal', 'Metal'],
  ['Latin', 'Latin'],
  ['Rap', 'Hip-hop'],
  ['Hip Hop', 'Hip-hop'],
  ['Electronic', 'Electronic'],
  ['Dj', 'DJ'],
  ['Classical', 'Classical'],
];
const GENRE_LABEL = new Map(GENRES);

/** Display names of this show's genres ("Rock", "DJ"…). */
export const genresOf = (e: EventItem) => [
  ...new Set((e.calendar_tags ?? []).flatMap((t) => (GENRE_LABEL.has(t) ? [GENRE_LABEL.get(t)!] : []))),
];

/** Genre chips worth offering: ones on at least two of these shows, in a fixed order. */
export function genreChips(events: EventItem[]) {
  const counts = new Map<string, number>();
  for (const e of events) for (const g of genresOf(e)) counts.set(g, (counts.get(g) ?? 0) + 1);
  return [...new Set(GENRES.map(([, label]) => label))].filter((g) => (counts.get(g) ?? 0) >= 2);
}

/** Started or starting later today in Wichita, and not long over. */
export function isTonight(e: EventItem, now: Date) {
  if (dayKey(e.starts_at) !== dayKey(now.toISOString())) return false;
  const end = e.ends_at ? Date.parse(e.ends_at) : Date.parse(e.starts_at) + 3 * 3_600_000;
  return end >= now.getTime();
}

export { isThisWeekend };

// ---------------------------------------------------------------------------
// Duplicates. The calendar sometimes lists one event several times (same venue,
// same start, same or near-same title). Show one, keeping the most complete copy.
// ---------------------------------------------------------------------------

const STOP = new Set(['the', 'a', 'an', 'and', 'or', 'of', 'at', 'in', 'on', 'with', 'for', 'to', 'live', 'presents', 's']);

const words = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9 ]+/g, ' ')
    .split(/\s+/)
    .filter((w) => w && !STOP.has(w));

/** "Century II Performing Arts & Convention Center" and "Century II" are the same place. */
const venueKey = (venue: string | null) => words((venue ?? '').split(/,| - | – /)[0]).slice(0, 3).join(' ');

function sameTitle(a: string, b: string) {
  const x = words(a).join(' ');
  const y = words(b).join(' ');
  if (!x || !y) return false;
  if (x === y || x.includes(y) || y.includes(x)) return true;
  const xs = new Set(x.split(' '));
  const ys = new Set(y.split(' '));
  const shared = [...xs].filter((w) => ys.has(w)).length;
  const overlap = shared / Math.min(xs.size, ys.size);
  // "Dink or Treat: Kids Open Play" and "Dink or Treat: Adult Pickleball Tournament" stay separate.
  return overlap >= 0.6 || (shared >= 3 && overlap >= 0.5);
}

// Titles like "Everclear · November 6 · The Cotillion · Wichita, KS" or "11:30p Thorn Hays" read worse.
const messyTitle = (t: string) => / · /.test(t) || /^\d{1,2}(:\d\d)?\s?[ap]m?\b/i.test(t);

/** Sponsored: featured on the events calendar, or marked sponsored by staff in the app. */
export const isSponsored = (e: Pick<EventItem, 'is_sponsored' | 'featured'>) => e.is_sponsored || !!e.featured;

const completeness = (e: EventItem) =>
  (isSponsored(e) ? 100 : 0) +
  (messyTitle(e.title) ? 0 : 5) +
  (e.description ? 4 : 0) +
  (e.image_url ? 2 : 0) +
  (e.calendar_tags?.length ?? 0) * 0.1;

export function dedupeEvents(events: EventItem[]): EventItem[] {
  const groups = new Map<string, EventItem[][]>();
  for (const e of events) {
    const venue = venueKey(e.venue);
    // Without a venue there's nothing reliable to match on.
    const key = venue ? `${e.starts_at.slice(0, 16)}|${venue}` : `id|${e.id}`;
    const clusters = groups.get(key) ?? [];
    const match = clusters.find((c) => c.some((other) => sameTitle(other.title, e.title)));
    if (match) match.push(e);
    else clusters.push([e]);
    groups.set(key, clusters);
  }
  const keep = new Map<string, EventItem>();
  for (const clusters of groups.values()) {
    for (const c of clusters) {
      const best = [...c].sort((a, b) => completeness(b) - completeness(a))[0];
      const tags = [...new Set(c.flatMap((e) => e.tags))];
      const calendarTags = [...new Set(c.flatMap((e) => e.calendar_tags ?? []))];
      keep.set(best.id, { ...best, tags, calendar_tags: calendarTags });
    }
  }
  // Keep the original (start-time) order.
  return events.filter((e) => keep.has(e.id)).map((e) => keep.get(e.id)!);
}
