// The Wichita Life events calendar (What's Good) API: https://docs.whatsgood.city/developers/read-events/
// Read-only key in the X-API-Key header. All event times are local wall-clock times in the
// account's time zone (America/Chicago), without an offset.

import { cleanTitle, decodeEntities, EVENTS_HOST, type EventRow } from './listings.ts';
import { localToUtc } from './time.ts';

export const WG_API = 'https://whatsgoodapi.up.railway.app/v1';

export type WgOccurrence = { id: string; start: string; end: string | null; no_time: boolean };

export type WgEvent = {
  id: string;
  status: 'active' | 'inactive';
  name: string;
  description: string | null;
  timezone: string;
  wgOccurrences: WgOccurrence[];
  recurrence: 'daily' | 'weekly' | null;
  venue: { name: string | null; address: string | null } | null;
  custom_fields: Record<string, number[]>;
  photos: string[];
  price: string | null;
  is_free: boolean;
  /** The calendar's Featured switch: shown as sponsored in the app. */
  featured?: boolean;
  /** The event's own website. */
  web_url?: string | null;
  updated_at: string;
};

type Page<T> = { data: T[]; next_cursor: string | null; has_more: boolean };

async function get<T>(key: string, path: string): Promise<T> {
  const res = await fetch(`${WG_API}${path}`, { headers: { 'X-API-Key': key }, signal: AbortSignal.timeout(30_000) });
  if (!res.ok) throw new Error(`What's Good ${path.split('?')[0]}: HTTP ${res.status}`);
  return res.json();
}

/**
 * Every event that hasn't ended yet (the API's default list), following the cursor to the end.
 * `complete` is false if the page cap was hit, so callers don't treat a partial list as the whole calendar.
 */
export async function fetchUpcomingEvents(key: string, maxPages = 50) {
  const events: WgEvent[] = [];
  let cursor: string | null = null;
  for (let page = 0; page < maxPages; page++) {
    const q = new URLSearchParams({ limit: '200' });
    if (cursor) q.set('cursor', cursor);
    const res: Page<WgEvent> = await get(key, `/events?${q}`);
    events.push(...res.data);
    if (!res.has_more || !res.next_cursor) return { events, complete: true };
    cursor = res.next_cursor;
  }
  return { events, complete: false };
}

/** Tag option ID → name ("Live Music", "Free"…), from the account's `tags` custom field. */
export async function fetchTagNames(key: string) {
  const res: { data: { key: string; options: { id: number; name: string }[] }[] } = await get(key, '/custom-fields');
  return new Map((res.data.find((f) => f.key === 'tags')?.options ?? []).map((o) => [o.id, o.name.trim()]));
}

/** The calendar's page for an event. Its slug is the raw name, lowercased, punctuation dropped, each space an underscore. */
export function calendarUrl(id: string, name: string) {
  const slug = name.toLowerCase().replace(/[^a-z0-9 ]/g, '').replace(/ /g, '_');
  return `${EVENTS_HOST}/d/events-${id}_us_ks_wichita_${slug}`;
}

/** HTML description → plain text with paragraph breaks, or null for empty, "null" and promoted-ad text. */
export function plainDescription(html: string | null) {
  if (!html) return null;
  const text = decodeEntities(
    html
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<\/(p|div|li|h\d)>/gi, '\n')
      .replace(/<li[^>]*>/gi, '• ')
      .replace(/<[^>]+>/g, ''),
  )
    .replace(/[ \t]+/g, ' ')
    .replace(/ *\n */g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  // Descriptions ending in "Promoted" are the calendar's ad for a different event, not this one.
  if (!text || text === 'null' || /Promoted\s*$/i.test(text)) return null;
  const tidy = tidyScraped(text);
  return tidy ? wellFormed(tidy.slice(0, 1000)) : null;
}

/**
 * Text without half an emoji. Cutting text to length can split an emoji's two halves, and the database
 * refuses a whole batch of events over one broken character.
 */
export function wellFormed(text: string) {
  return text.replace(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g, '');
}

const WEEKDAY = '(?:Mon|Tues?|Wed(?:nes)?|Thu(?:rs)?|Fri|Sat(?:ur)?|Sun)(?:day)?';
const MONTH = '(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec)[a-z]*';

/**
 * Some descriptions were copied off a venue's website along with its page furniture: a day-by-day
 * schedule ("Monday, Oct. 5 — 8 a.m. … Tuesday, Oct. 6 — …"), a calendar grid ("9 10 Sun 11 Mon 12…")
 * or site boilerplate ("Create a Website Account…"). Keep the real text, or nothing.
 */
export function tidyScraped(text: string): string | null {
  let t = text.replace(/Create a Website Account[^.]*\.?|Manage notification subscriptions[^.]*\.?/gi, '').trim();
  // A list of dated sessions is a schedule, not a description; the app shows the dates itself.
  if ((t.match(new RegExp(`\\b${WEEKDAY},? ${MONTH}\\.? \\d{1,2}\\b`, 'gi')) ?? []).length >= 3) return null;
  // A calendar grid at the start: cut through its last time ("7:30 PM – 9:30 PM").
  const head = t.slice(0, 300);
  if ((head.match(new RegExp(`\\b${WEEKDAY} \\d{1,2}\\b`, 'g')) ?? []).length >= 3) {
    const times = [...head.matchAll(/\d{1,2}:\d{2}\s?(?:[AP]M)?/gi)];
    const last = times.at(-1);
    if (last) t = t.slice(last.index! + last[0].length).replace(/^[\s\-\u2013\u2014)#]+/, '');
  }
  return t.length >= 20 ? t : null;
}

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

/** Day of the week of a local "YYYY-MM-DDTHH:MM" time, as a name. */
const localWeekday = (local: string) => DAYS[new Date(`${local.slice(0, 10)}T12:00:00Z`).getUTCDay()];

const wichitaClock = new Intl.DateTimeFormat('en-US', { timeZone: 'America/Chicago', hourCycle: 'h23', hour: '2-digit', minute: '2-digit' });

/** Whether a start lands between 12:30 and 6 AM in Wichita, when nothing on the calendar really starts. */
export function oddHour(at: Date) {
  const parts = wichitaClock.formatToParts(at);
  const minutes = Number(parts.find((p) => p.type === 'hour')!.value) * 60 + Number(parts.find((p) => p.type === 'minute')!.value);
  return minutes >= 30 && minutes < 360;
}

/**
 * Reads a calendar time in its usual zone, unless that puts it between 12:30 and 6 AM in Wichita
 * (owner, Nov 30: "any event that starts 12:30am - 6am isn't realistic"). Those are filed in the wrong
 * zone: a show copied from a UTC listing and filed as Wichita time (a 7:05 PM Thunder game at 1:05 AM),
 * or a venue's usual UTC listing that was typed in Wichita time (Mort's 11 AM opening at 5 AM). The
 * other reading is then always an evening or daytime start, so it wins.
 */
function readTime(o: WgOccurrence, tz: string) {
  let zone = tz;
  if (!o.no_time && oddHour(localToUtc(o.start, zone))) {
    const other = zone === 'UTC' ? 'America/Chicago' : 'UTC';
    if (!oddHour(localToUtc(o.start, other))) zone = other;
  }
  return { o, zone, start: localToUtc(o.start, zone), end: o.end ? localToUtc(o.end, zone) : null };
}

/** A price like "$25.00", "12.00", "$0-$5" or "$$" means paid, unless it says free. */
export function looksPaid(price: string | null) {
  return !!price && !/free/i.test(price) && (/[1-9]/.test(price) || /\$\$/.test(price));
}

/**
 * Venues whose shows the calendar copies from the venue's own website, where the listing widget
 * shows UTC times. The calendar files those as Wichita times, 6 hours late (an 8 PM set at
 * 2 AM, a 3 PM set at 9 PM), so the app reads them as UTC. Matched on the event's website link.
 */
const UTC_LISTINGS = [/mortswichita\.com/i];

/** Calendar listings that aren't things to do (road closures), left out of the app. */
const NOT_EVENTS = [
  /^\s*street closures?\b/i,
  /^\s*road closures?\b/i,
  // Radio shows, not things to go to (owner, Nov 13: "remove anything KMUW related").
  /^\s*crossroads contemporary blues/i,
  /^\s*blues brunch with robb morrison/i,
  /^\s*uncle buc plays the blues/i,
];
/**
 * Listings whose title or venue is KMUW are left out. Not the description: real shows (a band at
 * Mort's) often end with a blues-society blurb that lists KMUW's radio shows.
 */
const NOT_EVENT_TEXT = /\bkmuw\b|\b89\.1\s*fm\b/i;

/**
 * Shows the calendar files under the wrong venue (Mort's, or just "Wichita, Kansas"), matched by title:
 * [title pattern, the real venue's name, its address].
 */
const VENUE_FIXES: [RegExp, string, string][] = [
  [/mortdecai/i, 'Mortdecai’s Tavern & Eatery', '330 S Greenwich Rd, Wichita, KS 67207'],
];

/** At most this many nights are listed one by one; a longer run (a month of light shows) stays one listing. */
export const MAX_NIGHTS = 8;
/** A run's nights fall within this many days, at least two of them close together. */
const MAX_SPAN_DAYS = 16;
const CLOSE_DAYS = 3;

const dayNumber = (day: string) => Date.parse(`${day}T00:00:00Z`) / 86_400_000;

/**
 * Whether these nights (Wichita dates, in order) are one run of shows (a weekend, a two-week
 * run of a play) rather than a weekly thing entered date by date (Wednesday trivia, line dancing
 * every Thursday), which stays one listing like other repeating events.
 */
export function isRun(days: string[]) {
  if (days.length < 2 || days.length > MAX_NIGHTS) return false;
  const n = days.map(dayNumber);
  const gaps = n.slice(1).map((d, i) => d - n[i]);
  return n[n.length - 1] - n[0] <= MAX_SPAN_DAYS && Math.min(...gaps) <= CLOSE_DAYS;
}

const wichitaDay = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Chicago', year: 'numeric', month: '2-digit', day: '2-digit' });

/** The calendar event a row came from: a night's row is "<id>@<YYYY-MM-DD>". */
export const calendarId = (sourceId: string) => sourceId.split('@')[0];

/**
 * App events for a calendar event, none when every date is past (ended = its end, or start if none,
 * more than 6 hours ago). A show on a few set nights (owner, Dec 9: Walker's two Matt Wilson
 * nights) gets a listing per night, keyed "<id>@<date>", with that night's first start. Repeating
 * events (daily, weekly, or weekly dates typed one by one) and long runs list only their next
 * date, keyed by the calendar's id.
 */
export function toEventRows(ev: WgEvent, tags: Map<number, string>, now = Date.now()): EventRow[] {
  if (NOT_EVENTS.some((r) => r.test(ev.name))) return [];
  if (NOT_EVENT_TEXT.test(`${ev.name} ${ev.venue?.name ?? ''}`)) return [];
  const utcListing = !!ev.web_url && UTC_LISTINGS.some((r) => r.test(ev.web_url!));
  const tz = utcListing ? 'UTC' : ev.timezone || 'America/Chicago';
  const calendarTags = [...new Set((ev.custom_fields?.tags ?? []).map((id) => tags.get(id)).filter((n): n is string => !!n))];
  // A weekly event entered as repeating every day ("Free Admission Sundays", one Field of Screams
  // listing per night) carries its day as a tag. Keep only the dates on those days.
  const days = DAYS.filter((d) => calendarTags.includes(d));
  let occurrences = ev.wgOccurrences;
  // On those listings the name often starts with the widget's time ("1a Tim Murrow"), which is
  // right even when the calendar's own time was typed wrong (1 PM for 1a), so it wins.
  const named = utcListing ? ev.name.trim().match(/^(\d{1,2})(?::(\d{2}))?\s?([ap])\.?m?\.?\s/i) : null;
  if (named) {
    const hour = (Number(named[1]) % 12) + (named[3].toLowerCase() === 'p' ? 12 : 0);
    const time = `${String(hour).padStart(2, '0')}:${named[2] ?? '00'}:00`;
    occurrences = occurrences.map((o) => ({ ...o, start: `${o.start.slice(0, 10)}T${time}`, end: null }));
  }
  if (days.length && occurrences.length > 1) {
    const onDay = occurrences.filter((o) => days.includes(localWeekday(o.start)));
    if (onDay.length) occurrences = onDay;
  }
  const upcoming = occurrences
    .map((o) => readTime(o, tz))
    .sort((a, b) => a.start.getTime() - b.start.getTime())
    .filter((x) => (x.end ?? x.start).getTime() >= now - 6 * 3_600_000);
  if (!upcoming.length) return [];

  // Each night's first start (a matinee and an evening show the same day stay one listing).
  const nights = new Map<string, (typeof upcoming)[number]>();
  for (const x of upcoming) {
    const day = wichitaDay.format(x.start);
    if (!nights.has(day)) nights.set(day, x);
  }
  const listing = { ev, calendarTags };
  if (!ev.recurrence && !days.length && isRun([...nights.keys()])) {
    return [...nights].map(([day, x]) => rowFor(listing, x, `${ev.id}@${day}`));
  }
  return [rowFor(listing, upcoming[0], ev.id)];
}

function rowFor(
  { ev, calendarTags }: { ev: WgEvent; calendarTags: string[] },
  next: ReturnType<typeof readTime>,
  sourceId: string,
): EventRow {
  // Midnight UTC is 6 PM here, a real start time, so only Wichita-time listings count it as no time.
  const midnight = next.zone !== 'UTC' && /T00:00(:00)?$/.test(next.o.start.slice(0, 19));
  const listedVenue = ev.venue?.name ? decodeEntities(ev.venue.name) : null;
  const fix = VENUE_FIXES.find(([title]) => title.test(ev.name));
  const price = ev.price?.trim() || null;
  // The calendar's "Free" tag and free flag are sometimes left on ticketed events; a real price wins.
  const free = !looksPaid(price) && (ev.is_free || calendarTags.includes('Free'));
  return {
    source: 'wichitalife_events',
    source_id: sourceId,
    title: cleanTitle(decodeEntities(ev.name)),
    description: plainDescription(ev.description),
    starts_at: next.start.toISOString(),
    ends_at: next.end?.toISOString() ?? null,
    all_day: next.o.no_time || midnight,
    // A start of exactly 12:00 AM almost always means no time was entered: the app shows "Time TBD".
    time_tbd: !next.o.no_time && midnight,
    venue: fix ? fix[1] : listedVenue,
    // The filed venue's address would send people to the wrong bar; Maps finds the real one by name.
    address: fix ? fix[2] : ev.venue?.address ? decodeEntities(ev.venue.address) : null,
    price_text: free && !price ? 'Free' : (price ?? null),
    url: calendarUrl(ev.id, ev.name),
    image_url: ev.photos?.[0] ?? null,
    calendar_tags: calendarTags,
    featured: !!ev.featured,
    website: ev.web_url && /^https?:\/\//i.test(ev.web_url) ? ev.web_url.slice(0, 500) : null,
    free,
  };
}
