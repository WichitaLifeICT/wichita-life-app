import { dedupeEvents } from '@/lib/events';
import { dayKey, startOfWichitaDay } from '@/lib/format';
import { supabase } from '@/lib/supabase';
import type { Announcement, EventItem, Giveaway, GiveawayRules, Group, Guide, GuideWithSections, Job, Meetup, NewsItem, Post, Reply, ShopProduct, Sponsor, Thread, Weather } from '@/lib/types';

/** Thrown when the app runs without Supabase settings, so screens can explain what's missing. */
export class NotConfiguredError extends Error {
  constructor() {
    super('Supabase is not connected yet.');
  }
}

function db() {
  if (!supabase) throw new NotConfiguredError();
  return supabase;
}

export async function getPosts(limit = 30): Promise<Post[]> {
  const { data, error } = await db()
    .from('posts')
    .select('*')
    // Staff can see hidden posts (in Stories), so filter them here too.
    .eq('hidden', false)
    .order('published_at', { ascending: false })
    .limit(limit);
  if (error) throw error;
  return data;
}

export async function getGuides(): Promise<Guide[]> {
  const { data, error } = await db()
    .from('guides')
    .select('id, slug, title, summary, image_url, url, position, updated_at, source, kind')
    // The app's own guides only; the website's guides stay on wichitalifeict.com.
    .eq('source', 'app')
    .eq('active', true)
    .eq('archived', false)
    // Spotlights have their own spot under Explore → Spotlights.
    .neq('kind', 'spotlight')
    .order('position');
  if (error) throw error;
  return data as Guide[];
}

/** Spotlights: Wichitans, businesses and groups with their favorite places, newest first. */
export async function getSpotlights(): Promise<Guide[]> {
  const { data, error } = await db()
    .from('guides')
    .select('id, slug, title, summary, image_url, url, position, updated_at, source, kind')
    .eq('source', 'app')
    .eq('kind', 'spotlight')
    .eq('active', true)
    .eq('archived', false)
    .order('published_at', { ascending: false });
  if (error) throw error;
  return data as Guide[];
}

/** An app guide with its sections, or null if there's no such guide (or it isn't an app guide). */
export async function getGuide(slug: string): Promise<GuideWithSections | null> {
  const { data, error } = await db()
    .from('guides')
    .select('id, slug, title, summary, image_url, url, position, updated_at, source, kind, sections')
    .eq('slug', slug)
    .eq('source', 'app')
    .eq('active', true)
    .maybeSingle();
  if (error) throw error;
  return data ? ({ ...data, sections: data.sections ?? [] } as GuideWithSections) : null;
}

/**
 * How many of an app guide's spots have a pin (public.guide_map), so the guide shows its map at the top
 * only when there's something to map.
 */
export async function getGuideMapCount(slug: string): Promise<number> {
  const { data, error } = await db().rpc('guide_map', { p_slug: slug });
  if (error) throw error;
  return ((data as { items?: unknown[] } | null)?.items ?? []).length;
}

/** In-stock products from the Wichita Life shop, in the store's order (sold-out ones never come back). */
/** A newsletter story with its full text for the reading screen (html is null until it's synced). */
export async function getStory(id: string): Promise<{ id: string; title: string; url: string; html: string | null } | null> {
  const [post, content] = await Promise.all([
    db().from('posts').select('id, title, url').eq('id', id).eq('hidden', false).maybeSingle(),
    db().from('post_content').select('html').eq('post_id', id).maybeSingle(),
  ]);
  if (post.error) throw post.error;
  if (!post.data) return null;
  return { ...post.data, html: content.data?.html ?? null };
}

/** The weather next to the Today greeting, or null when it hasn't updated in 2 hours (it's hidden then). */
export async function getWeather(): Promise<Weather | null> {
  const { data, error } = await db()
    .from('weather')
    .select('temp_f, conditions, icon, high_f, low_f, synced_at')
    .eq('id', 1)
    .maybeSingle();
  if (error) throw error;
  if (!data || Date.now() - Date.parse(data.synced_at) > 2 * 3_600_000) return null;
  const { synced_at: _synced, ...weather } = data;
  return weather;
}

export async function getShopProducts(): Promise<ShopProduct[]> {
  const { data, error } = await db()
    .from('shop_products')
    .select('id, handle, title, price, image_url, url')
    .order('position')
    .limit(12);
  if (error) throw error;
  return data.map((p) => ({ ...p, price: Number(p.price) }));
}

export async function getUpcomingEvents(limit = 100): Promise<EventItem[]> {
  const startOfToday = startOfWichitaDay();
  const { data, error } = await db()
    .from('events')
    .select('*')
    .eq('hidden', false)
    .gte('starts_at', startOfToday.toISOString())
    .order('starts_at')
    .limit(limit);
  if (error) throw error;
  return dedupeEvents(data);
}

/**
 * Upcoming events matching a search (title or venue), for adding to a plan. With plan dates
 * (Wichita "YYYY-MM-DD"), only events on those days; with no search, everything on those days.
 */
/**
 * Events to add to a plan.
 * - No search: a few from each day of the plan, timed ones first, so a weekend plan shows Friday,
 *   Saturday and Sunday (it used to fill up with Friday's first dozen).
 * - A search: any upcoming event that matches, the ones during the plan first.
 */
export async function searchEvents(query: string, startsOn: string | null, endsOn: string | null): Promise<EventItem[]> {
  const q = query.trim().replace(/[%_,()*]/g, ' ').trim();
  if (q.length < 2 && !startsOn) return [];
  const today = startOfWichitaDay();
  const lastDay = endsOn ?? startsOn;
  const inPlan = (e: EventItem) => !!startsOn && dayKey(e.starts_at) >= startsOn && dayKey(e.starts_at) <= lastDay!;

  if (q.length >= 2) {
    const { data, error } = await db()
      .from('events')
      .select('*')
      .eq('hidden', false)
      .gte('starts_at', today.toISOString())
      .lt('starts_at', new Date(today.getTime() + 90 * 86_400_000).toISOString())
      .or(`title.ilike.%${q}%,venue.ilike.%${q}%`)
      .order('starts_at')
      .limit(80);
    if (error) throw error;
    const found = dedupeEvents(data);
    return [...found.filter(inPlan), ...found.filter((e) => !inPlan(e))].slice(0, 20);
  }

  const from = new Date(Math.max(today.getTime(), Date.parse(`${startsOn}T00:00:00Z`)));
  // A day of slack at the end; the exact Wichita days are checked by inPlan.
  const { data, error } = await db()
    .from('events')
    .select('*')
    .eq('hidden', false)
    .gte('starts_at', from.toISOString())
    .lt('starts_at', new Date(Date.parse(`${lastDay}T00:00:00Z`) + 2 * 86_400_000).toISOString())
    .order('starts_at')
    .limit(500);
  if (error) throw error;
  const byDay = new Map<string, EventItem[]>();
  for (const e of dedupeEvents(data).filter(inPlan)) byDay.set(dayKey(e.starts_at), [...(byDay.get(dayKey(e.starts_at)) ?? []), e]);
  const perDay = Math.max(4, Math.floor(30 / Math.max(1, byDay.size)));
  return [...byDay.keys()].sort().flatMap((day) => {
    const list = byDay.get(day)!;
    // Timed events first (in time order), then all-day and time-TBD ones.
    return [...list.filter((e) => !e.all_day && !e.time_tbd), ...list.filter((e) => e.all_day || e.time_tbd)].slice(0, perDay);
  });
}

export async function getEvent(id: string): Promise<EventItem | null> {
  const { data, error } = await db().from('events').select('*').eq('id', id).maybeSingle();
  if (error) throw error;
  return data;
}

/** These events, in the order given, minus any no longer listed or already over. */
export async function getEventsByIds(ids: string[]): Promise<EventItem[]> {
  if (!ids.length) return [];
  const { data, error } = await db().from('events').select('*').in('id', ids).eq('hidden', false);
  if (error) throw error;
  const now = Date.now();
  const over = (e: EventItem) => (e.ends_at ? Date.parse(e.ends_at) : Date.parse(e.starts_at) + 3 * 3_600_000) < now;
  const byId = new Map(data.filter((e) => !over(e)).map((e) => [e.id, e]));
  return ids.flatMap((id) => byId.get(id) ?? []);
}

// Staff accounts can also read hidden and filtered rows (for Staff tools), so the
// public lists below filter them out explicitly rather than relying on access rules.
/** Feeds sometimes send HTML entities in titles ("&#039;"). */
const decodeTitle = (s: string) =>
  s
    .replace(/&#0*39;|&#x0*27;|&apos;|&rsquo;/gi, '’')
    .replace(/&quot;|&ldquo;|&rdquo;/gi, '"')
    .replace(/&amp;/gi, '&')
    .replace(/&nbsp;/gi, ' ');

export async function getNews(limit = 10): Promise<NewsItem[]> {
  const { data, error } = await db()
    .from('news_items')
    .select('id, source_name, title, url, published_at')
    .eq('hidden', false)
    .eq('filtered', false)
    .order('published_at', { ascending: false })
    .limit(limit * 2);
  if (error) throw error;
  // Outlets often post the same story twice under different links; show it once.
  const seen = new Set<string>();
  return data
    .map((n) => ({ ...n, title: decodeTitle(n.title) }))
    .filter((n) => {
      const key = n.title.toLowerCase().replace(/[^a-z0-9]/g, '');
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .slice(0, limit);
}

export async function getJobs(limit = 5): Promise<Job[]> {
  const { data, error } = await db()
    .from('jobs')
    .select('id, title, company, url, pay_text, location, job_type, posted_at')
    .eq('active', true)
    .order('posted_at', { ascending: false })
    .limit(limit);
  if (error) throw error;
  return data;
}

export async function getActiveSponsor(): Promise<Sponsor | null> {
  const { data, error } = await db()
    // live_sponsors: within its dates, and gone 12 hours after the last of its own events.
    .from('live_sponsors')
    .select('id, name, headline, body, cta_label, cta_url')
    // If two overlap, the one that started most recently wins.
    .order('starts_at', { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) throw error;
  return data;
}

/** The staff announcement for the top of Today, if one is live (the newest one if two overlap). */
/**
 * How many holiday light spots are on the map today (Central time), for the Christmas lights card on
 * Today. 0 outside the season, so the card goes away on its own.
 */
export async function getHolidayLightsCount(): Promise<number> {
  const today = dayKey(new Date().toISOString());
  const { count, error } = await db()
    .from('holiday_lights')
    .select('id', { count: 'exact', head: true })
    .eq('active', true)
    .lte('show_from', today)
    .gte('show_until', today);
  if (error) throw error;
  return count ?? 0;
}

/** The live staff announcement for Today, or for the top of Play (only ones marked for Play). */
export async function getActiveAnnouncement(place: 'today' | 'play' = 'today'): Promise<Announcement | null> {
  const now = new Date().toISOString();
  let q = db()
    .from('announcements')
    .select('id, headline, body, cta_label, cta_url')
    // Staff can read scheduled and ended ones too, so ask for the live ones by date.
    .lte('starts_at', now)
    .gt('ends_at', now);
  if (place === 'play') q = q.eq('on_play', true);
  const { data, error } = await q.order('starts_at', { ascending: false }).limit(1).maybeSingle();
  if (error) throw error;
  return data;
}

const MEETUP_FIELDS = 'id, title, description, starts_at, area, capacity, going_count, signup_url, group:groups(name, slug)';

type MeetupRow = Omit<Meetup, 'going' | 'group'> & { going_count: number; group: unknown };
const toMeetup = ({ going_count, group, ...m }: MeetupRow): Meetup => ({
  ...m,
  going: going_count,
  group: ((Array.isArray(group) ? group[0] : group) as Meetup['group']) ?? null,
});

/** Upcoming open meetups, optionally only one group's. */
export async function getUpcomingMeetups(groupId?: string): Promise<Meetup[]> {
  let q = db().from('meetups').select(MEETUP_FIELDS).eq('status', 'open').gte('starts_at', new Date().toISOString());
  if (groupId) q = q.eq('group_id', groupId);
  const { data, error } = await q.order('starts_at');
  if (error) throw error;
  return (data as MeetupRow[]).map(toMeetup);
}

export async function getGroups(): Promise<Group[]> {
  const { data, error } = await db()
    .from('groups')
    .select('id, slug, name, description, member_count')
    .eq('pending', false)
    .order('name');
  if (error) throw error;
  return data.map(({ member_count, ...g }) => ({ ...g, members: member_count }));
}

export async function getGroup(slug: string): Promise<Group | null> {
  const { data, error } = await db()
    .from('groups')
    .select('id, slug, name, description, member_count')
    .eq('slug', slug)
    .eq('pending', false)
    .maybeSingle();
  if (error) throw error;
  return data && { id: data.id, slug: data.slug, name: data.name, description: data.description, members: data.member_count };
}

// my_like: only this member's own like comes back (thread_likes shows each member just their own).
const THREAD_FIELDS =
  'id, author_id, category, title, body, status, created_at, reply_count, like_count, my_like:thread_likes(user_id), author:profiles!threads_author_id_fkey(display_name), group:groups(name, slug)';

const one = <T>(v: T | T[] | null) => (Array.isArray(v) ? v[0] : v) ?? null;

function toThread({ author, reply_count, like_count, my_like, group, ...t }: Record<string, unknown>): Thread {
  const a = one(author as { display_name: string } | null);
  return {
    ...(t as Omit<Thread, 'author_name' | 'replies' | 'likes' | 'liked' | 'group'>),
    author_name: a?.display_name || 'Member',
    replies: reply_count as number,
    likes: (like_count as number) ?? 0,
    liked: Array.isArray(my_like) && my_like.length > 0,
    group: one(group as Thread['group']),
  };
}

/** Board posts, newest first: the whole board, or one group's board. */
export async function getThreads(limit = 30, groupId?: string): Promise<Thread[]> {
  let q = db().from('threads').select(THREAD_FIELDS);
  if (groupId) q = q.eq('group_id', groupId);
  const { data, error } = await q.order('created_at', { ascending: false }).limit(limit);
  if (error) throw error;
  return data.map(toThread);
}

export async function getThread(id: string): Promise<Thread | null> {
  const { data, error } = await db().from('threads').select(THREAD_FIELDS).eq('id', id).maybeSingle();
  if (error) throw error;
  return data ? toThread(data) : null;
}

/** Replies on a post, oldest first. Only signed-in members can see names. */
export async function getReplies(threadId: string): Promise<Reply[]> {
  const { data, error } = await db()
    .from('replies')
    .select('id, thread_id, author_id, body, created_at, author:profiles(display_name)')
    .eq('thread_id', threadId)
    .eq('status', 'approved')
    .order('created_at');
  if (error) throw error;
  return data.map(({ author, ...r }) => {
    const a = (Array.isArray(author) ? author[0] : author) as { display_name: string } | null;
    return { ...r, author_name: a?.display_name || 'Member' };
  });
}

/** One giveaway's details for its official rules: the one asked for, or the open one. */
export async function getGiveawayRules(id?: string): Promise<GiveawayRules | null> {
  let q = db()
    .from('giveaways')
    .select('id, title, prize, prize_value, prize_provider, sponsor_name, starts_at, ends_at')
    .order('ends_at', { ascending: false })
    .limit(1);
  q = id ? q.eq('id', id) : q.lte('starts_at', new Date().toISOString());
  const { data, error } = await q.maybeSingle();
  if (error) throw error;
  return data;
}

/** A giveaway this member just won (ended in the last 10 days: 3 to draw, 7 to claim), so the Play tab can tell them how to claim it. */
export async function getMyWin(userId: string): Promise<{ prize: string } | null> {
  const { data, error } = await db()
    .from('giveaways')
    .select('prize')
    .eq('winner_user_id', userId)
    .gte('ends_at', new Date(Date.now() - 10 * 86_400_000).toISOString())
    .order('ends_at', { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) throw error;
  return data;
}

/**
 * The most recent giveaway winner staff chose to show ("Sarah M."), with the prize they won, for 3 days
 * after it was announced (the "check who won" notification; if that never went out, after the giveaway
 * ended). After that, nothing: the Play tab announces the winner up top only while it's news.
 */
export const WINNER_SHOWN_DAYS = 3;
export async function getLastWinner(): Promise<{ winner: string; prize: string } | null> {
  const { data, error } = await db()
    .from('giveaways')
    .select('prize, winner_label, ends_at, entrants_notified_at')
    .not('winner_label', 'is', null)
    .lt('ends_at', new Date().toISOString())
    .order('ends_at', { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) throw error;
  if (!data?.winner_label) return null;
  const announced = Date.parse(data.entrants_notified_at ?? data.ends_at);
  if (announced < Date.now() - WINNER_SHOWN_DAYS * 86_400_000) return null;
  return { winner: data.winner_label, prize: data.prize };
}

export async function getActiveGiveaway(): Promise<Giveaway | null> {
  const now = new Date().toISOString();
  const { data, error } = await db()
    .from('giveaways')
    .select('id, title, prize, description, sponsor_name, ends_at, rules_url, entrant_count')
    .lte('starts_at', now)
    .gte('ends_at', now)
    .order('ends_at')
    .limit(1)
    .maybeSingle();
  if (error) throw error;
  if (!data) return null;
  const { entrant_count, ...g } = data;
  return { ...g, entrants: entrant_count };
}
