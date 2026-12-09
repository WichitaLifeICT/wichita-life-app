import type { SupabaseClient } from 'npm:@supabase/supabase-js@2';

import { capture } from './posthog.ts';

export const TOPICS = ['daily', 'giveaways', 'weekend', 'breaking'] as const;
export type Topic = (typeof TOPICS)[number];

/** One notification; `path` opens that screen in the app when tapped (e.g. "/event/<id>"). */
export type PushMessage = { title: string; body: string; data?: Record<string, unknown> };

/**
 * What a send is, for the notifications dashboard: `job` names the kind of push (reminders, weekend, promo…).
 * `campaign` is the title of a one-to-many push (a staff send or the daily), so each one can be compared;
 * personal pushes leave it out because their titles carry friends' names.
 */
export type SendLabel = { job: string; campaign?: string };

type ExpoTicket = { status: 'ok' | 'error'; details?: { error?: string } };
type Outgoing = PushMessage & { to: string; user: string };

/**
 * Member IDs per lookup. The IDs go in the request's address, and one with 500 of them (about 18,000
 * characters) is too long to send: the Dec 3 weekend push failed that way. 150 keeps it near 6,000.
 */
export const ID_BATCH = 150;

/** Push tokens for these members, looked up in batches to keep the query string short. */
async function tokensFor(db: SupabaseClient, userIds: string[]) {
  const rows: { user_id: string; token: string }[] = [];
  for (let i = 0; i < userIds.length; i += ID_BATCH) {
    const { data, error } = await db.from('push_tokens').select('user_id, token').in('user_id', userIds.slice(i, i + ID_BATCH));
    if (error) throw new Error(error.message);
    rows.push(...(data ?? []));
  }
  return rows;
}

/**
 * Sends through Expo's push service and removes tokens for apps that were uninstalled. Each member reached
 * is recorded in PostHog as `push_sent` (once per member, however many phones), so opens can be compared
 * with sends. The job and campaign ride along in the push so the app's `push_opened` carries them too.
 */
async function deliver(db: SupabaseClient, messages: Outgoing[], label: SendLabel) {
  let sent = 0;
  const dead: string[] = [];
  const reached = new Map<string, string>();
  const extra = { job: label.job, ...(label.campaign ? { campaign: label.campaign } : {}) };
  // Expo accepts up to 100 messages per request.
  for (let i = 0; i < messages.length; i += 100) {
    const batch = messages.slice(i, i + 100);
    const res = await fetch('https://exp.host/--/api/v2/push/send', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(batch.map(({ user: _user, ...m }) => ({ ...m, data: { ...m.data, ...extra }, sound: 'default' }))),
    });
    if (!res.ok) throw new Error(`Expo push ${res.status}`);
    const { data: tickets } = (await res.json()) as { data: ExpoTicket[] };
    tickets.forEach((t, j) => {
      if (t.status === 'ok') {
        sent++;
        reached.set(batch[j].user, String(batch[j].data?.topic ?? 'unknown'));
      } else if (t.details?.error === 'DeviceNotRegistered') dead.push(batch[j].to);
    });
  }
  if (dead.length) await db.from('push_tokens').delete().in('token', dead);
  await capture(
    [...reached].map(([user, kind]) => ({ event: 'push_sent', distinct_id: user, properties: { kind, ...extra } })),
  );
  return { sent, removed: dead.length };
}

/**
 * Keeps each message on the member's Notifications screen in the app (the 🔔), so one they swiped away, or
 * one that never reached a phone (notifications off, website only), can still be read there. `notice` is
 * the same for everyone in one send and rides in the push, so tapping it marks it read. Never throws: the
 * push itself matters more.
 */
async function saveToInbox(db: SupabaseClient, notice: string, entries: [string, PushMessage][], job: string) {
  const rows = entries.map(([user_id, m]) => ({
    user_id,
    notice,
    job,
    title: m.title.slice(0, 200),
    body: (m.body ?? '').slice(0, 1000),
    data: { ...(m.data ?? {}), notice },
  }));
  for (let i = 0; i < rows.length; i += 500) {
    try {
      const { error } = await db.from('inbox').insert(rows.slice(i, i + 500));
      if (error) console.error(`inbox: ${error.message}`);
    } catch (e) {
      console.error(`inbox: ${(e as Error).message}`);
    }
  }
}

// The database API returns at most 1,000 rows per request, so member lists are read a page at a time.
const PAGE = 500;

/** Members who picked any of these interests (on the welcome screens or Account page). */
async function membersInterestedIn(db: SupabaseClient, interests: string[]) {
  const ids = new Set<string>();
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await db
      .from('profiles')
      .select('id')
      .overlaps('interests', interests)
      .order('id')
      .range(from, from + PAGE - 1);
    if (error) throw new Error(error.message);
    for (const p of data ?? []) ids.add(p.id as string);
    if ((data ?? []).length < PAGE) return ids;
  }
}

/** Members with this topic on; 'all' is anyone with any topic on. */
async function membersWithTopic(db: SupabaseClient, topic: Topic | 'all') {
  const ids: string[] = [];
  for (let from = 0; ; from += PAGE) {
    const query = db.from('notification_prefs').select('user_id');
    const { data, error } = await (topic === 'all' ? query.or(TOPICS.map((t) => `${t}.eq.true`).join(',')) : query.eq(topic, true))
      .order('user_id')
      .range(from, from + PAGE - 1);
    if (error) throw new Error(error.message);
    ids.push(...(data ?? []).map((p) => p.user_id as string));
    if ((data ?? []).length < PAGE) return ids;
  }
}

/**
 * Sends one message to everyone who turned this topic on, optionally only those with one of these interests.
 * 'all' (Staff tools: Everyone with the app) is everyone with any topic on, so someone who turned them all
 * off still hears nothing.
 */
export async function sendToTopic(
  db: SupabaseClient,
  topic: Topic | 'all',
  message: PushMessage,
  interests: string[] = [],
  label: SendLabel = { job: topic, campaign: message.title },
) {
  let ids = await membersWithTopic(db, topic);
  if (interests.length) {
    const interested = await membersInterestedIn(db, interests);
    ids = ids.filter((id) => interested.has(id));
  }
  const notice = crypto.randomUUID();
  const msg: PushMessage = { ...message, data: { topic, ...message.data, notice } };
  const tokens = await tokensFor(db, ids);
  const result = await deliver(db, tokens.map((t) => ({ ...msg, to: t.token, user: t.user_id })), label);
  await saveToInbox(db, notice, ids.map((id) => [id, msg]), label.job);
  return result;
}

/** Sends one message to everyone in a Wichita Life group (joining a group is the opt-in). */
export async function sendToGroup(db: SupabaseClient, groupId: string, message: PushMessage) {
  const { data, error } = await db.from('group_members').select('user_id').eq('group_id', groupId);
  if (error) throw new Error(error.message);
  const ids = (data ?? []).map((m) => m.user_id as string);
  const notice = crypto.randomUUID();
  const msg: PushMessage = { ...message, data: { topic: 'group', group_id: groupId, ...message.data, notice } };
  const tokens = await tokensFor(db, ids);
  const result = await deliver(db, tokens.map((t) => ({ ...msg, to: t.token, user: t.user_id })), {
    job: 'group',
    campaign: message.title,
  });
  await saveToInbox(db, notice, ids.map((id) => [id, msg]), 'group');
  return result;
}

/** Sends each member their own message (e.g. reminders for their saved events). */
export async function sendToMembers(db: SupabaseClient, messages: Map<string, PushMessage>, label: SendLabel) {
  const notice = crypto.randomUUID();
  const withNotice = new Map(
    [...messages].map(([id, m]) => [id, { ...m, data: { ...m.data, notice } }] as [string, PushMessage]),
  );
  const tokens = await tokensFor(db, [...withNotice.keys()]);
  const result = await deliver(
    db,
    tokens.map((t) => ({ ...withNotice.get(t.user_id)!, to: t.token, user: t.user_id })),
    label,
  );
  await saveToInbox(db, notice, [...withNotice], label.job);
  return result;
}
