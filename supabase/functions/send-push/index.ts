// Sends a push notification to everyone who opted in to a topic.
// Called by staff (from Staff tools, with their Supabase session) or by a scheduled job.
// Body: { "topic": "daily" | "giveaways" | "weekend" | "breaking" | "all", "title": "...", "body": "...", "data": { "path": "/win" },
//         "interests": ["music", "food"] }  (optional: only members who picked one of these interests)
// Or { "group": "<group id>", "title", "body", "data" } to send to a Wichita Life group's members (no topic).
// Or { "entrants": "<giveaway id>" } to tell everyone who entered that giveaway to check who won (once per draw).
// "giveaways" is Giveaways & deals: members opt in, and it can go out once a week.
// "all" is Everyone with the app: every member with any topic on (staff only, each phone once).
// Or { "reply": "<feedback reply id>" }, from the database when staff reply to feedback in the app
// (private.notify, held overnight): tells the member who sent that feedback.
// Or { "staff_push": "<staff_pushes id>" } (staff): sends a push saved in Staff tools → Send a push, now.
// Or { "scheduled": true } (the minute job, only when one is due): sends the scheduled pushes whose time came.
// Or { "test": "<staff_pushes id>" } (staff): sends that push, exactly as members would get it, only to the
// phone of the staff member who asked, to check it first. It stays a draft (or scheduled).

import { adminClient, cors, isCronRequest, json } from '../_shared/admin.ts';
import { sendToGroup, sendToMembers, sendToTopic, TOPICS, type Topic } from '../_shared/push.ts';

type Db = ReturnType<typeof adminClient>;

/** The signed-in staff member making this request, or null. */
async function staffId(req: Request) {
  const token = req.headers.get('Authorization')?.replace(/^Bearer\s+/i, '');
  if (!token) return null;
  const db = adminClient();
  const { data: user } = await db.auth.getUser(token);
  if (!user.user) return null;
  const { data } = await db.from('profiles').select('role').eq('id', user.user.id).maybeSingle();
  return data?.role === 'admin' || data?.role === 'moderator' ? user.user.id : null;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json({ error: 'Use POST' }, 405);
  const cron = await isCronRequest(req);
  const me = cron ? null : await staffId(req);
  if (!cron && !me) return json({ error: 'Forbidden' }, 403);

  const { topic, title, body, data, interests, group, entrants, reply, staff_push, scheduled, test } = (await req.json()) as {
    topic?: Topic | 'all';
    group?: string;
    entrants?: string;
    reply?: string;
    staff_push?: string;
    scheduled?: boolean;
    test?: string;
    title: string;
    body: string;
    data?: Record<string, unknown>;
    interests?: string[];
  };
  const db = adminClient();
  if (test) {
    if (!me) return json({ error: 'Forbidden' }, 403);
    const result = await sendTestPush(db, test, me);
    return json(result, 'error' in result ? 400 : 200);
  }
  if (staff_push) {
    const result = await sendStaffPush(db, staff_push, false);
    return json(result, 'error' in result ? 400 : 200);
  }
  if (scheduled) {
    if (!cron) return json({ error: 'Forbidden' }, 403);
    return json(await sendDuePushes(db));
  }
  if (entrants) {
    const result = await tellEntrants(db, entrants);
    return json(result, 'error' in result ? 400 : 200);
  }
  if (reply) {
    const result = await tellReply(db, reply);
    return json(result, 'error' in result ? 400 : 200);
  }
  if (!title || !body) return json({ error: 'title and body are required' }, 400);
  // Giveaways & deals is promotional (opt-in only): at most one a week, Monday to Sunday.
  const once = topic === 'giveaways' && !group ? `promo:${wichitaMonday()}` : null;
  if (once) {
    const { data: claimed, error } = await db.rpc('claim_send', { k: once });
    if (error) return json({ error: error.message }, 500);
    if (!claimed)
      return json({ error: 'A Giveaways & deals push already went out this week. The next one can go Monday.' }, 409);
  }
  try {
    if (group) return json(await sendToGroup(db, group, { title, body, data }));
    if (!topic || (topic !== 'all' && !TOPICS.includes(topic))) return json({ error: 'topic or group is required' }, 400);
    // Staff sends are labeled "staff_<topic>" with their title, so each one shows separately on the dashboard.
    return json(
      await sendToTopic(db, topic, { title, body, data }, Array.isArray(interests) ? interests : [], {
        job: `staff_${topic}`,
        campaign: title,
      }),
    );
  } catch (e) {
    if (once) await db.rpc('release_send', { k: once });
    return json({ error: (e as Error).message }, 502);
  }
});

/**
 * Tells everyone who entered a giveaway, the winner included, to check who won ("Check who won the
 * Coffee Daze giveaway"); the Play tab shows the winner's name, and the winner sees "You won!". The
 * same message goes to everyone, so nobody is told they won by mistake. It's the result of something
 * they entered, so it doesn't need Giveaways & deals turned on. Needs the winner's name shown first.
 */
async function tellEntrants(
  db: ReturnType<typeof adminClient>,
  giveawayId: string,
): Promise<{ error: string } | { sent: number; already?: string }> {
  const { data: g, error } = await db
    .from('giveaways')
    .select('prize, winner_user_id, winner_label, entrants_notified_at')
    .eq('id', giveawayId)
    .maybeSingle();
  if (error) return { error: error.message };
  if (!g?.winner_user_id) return { error: 'Draw a winner first.' };
  if (!g.winner_label) return { error: 'Show the winner’s name in the app first, so everyone hears who won.' };
  if (g.entrants_notified_at) return { sent: 0, already: g.entrants_notified_at as string };
  const now = new Date().toISOString();
  const { data: rows, error: entriesError } = await db
    .from('giveaway_entries')
    .select('user_id')
    .eq('giveaway_id', giveawayId);
  if (entriesError) return { error: entriesError.message };
  // "$20 Coffee Daze gift card" -> "Coffee Daze"; other prizes are used as written.
  const name = (g.prize as string).replace(/^\$\s?\d[\d,.]*\s+/, '').replace(/\s+gift (card|certificate)s?$/i, '').trim() || g.prize;
  const message = {
    title: `🏆 Check who won the ${name} giveaway`,
    body: 'Tap to see if it was you!',
    data: { topic: 'giveaway_results', path: '/play' },
  };
  const people = [...new Set((rows ?? []).map((r) => r.user_id as string))];
  try {
    const { sent } = await sendToMembers(db, new Map(people.map((id) => [id, message])), {
      job: 'giveaway_results',
      campaign: message.title,
    });
    if (sent > 0) await db.from('giveaways').update({ entrants_notified_at: now }).eq('id', giveawayId);
    return { sent };
  } catch (e) {
    return { error: (e as Error).message };
  }
}

/**
 * "Wichita Life replied to your feedback", with the start of the reply; tapping it opens Your feedback, where
 * the whole reply is. It's an answer to something they sent, so it doesn't depend on a notification topic.
 */
async function tellReply(db: ReturnType<typeof adminClient>, replyId: string): Promise<{ error: string } | { sent: number }> {
  const { data: r, error } = await db
    .from('feedback_replies')
    .select('body, feedback:feedback!inner(user_id)')
    .eq('id', replyId)
    .maybeSingle();
  if (error) return { error: error.message };
  const feedback = (Array.isArray(r?.feedback) ? r.feedback[0] : r?.feedback) as { user_id: string | null } | undefined;
  if (!r || !feedback?.user_id) return { error: 'No member to tell.' };
  const text = (r.body as string).replace(/\s+/g, ' ').trim();
  const message = {
    title: 'Wichita Life replied to your feedback',
    body: text.length > 150 ? `${text.slice(0, 147)}…` : text,
    data: { topic: 'feedback', path: '/my-feedback' },
  };
  try {
    return await sendToMembers(db, new Map([[feedback.user_id, message]]), { job: 'feedback_reply' });
  } catch (e) {
    return { error: (e as Error).message };
  }
}

const STAFF_PUSH_FIELDS = 'id, title, body, mode, topic, interests, group_id, opens, allow_replies';
type StaffPush = {
  id: string;
  title: string;
  body: string;
  mode: 'all' | 'topic' | 'group';
  topic: Topic | null;
  interests: string[] | null;
  group_id: string | null;
  opens: string | null;
  allow_replies: boolean;
};

/**
 * Where tapping a staff push goes: an app screen (`path`) or a web page (`url`, opened in the app's
 * browser). Links to the app's own website open that screen in the app. A group push with nothing
 * picked opens the group.
 */
function tapTarget(opens: string | null, groupSlug?: string): { path?: string; url?: string } {
  const o = (opens ?? '').trim();
  if (!o || o === 'app') return groupSlug ? { path: `/group/${groupSlug}` } : {};
  if (o === 'shop') return { path: '/shop?from=push' };
  if (o.startsWith('/')) return { path: o };
  if (/^https?:\/\//i.test(o)) {
    const own = /^https?:\/\/app\.wichitalifeict\.com(\/[^#]*)?(#.*)?$/i.exec(o);
    if (own) return own[1] && own[1] !== '/' ? { path: own[1] } : {};
    return { url: o };
  }
  // Anything else is a shop product's handle.
  return { path: `/shop?product=${encodeURIComponent(o)}&from=push` };
}

/**
 * Sends one push saved in Staff tools. It's claimed first (status 'sending'), so it goes out once however
 * often this runs; `due` (the minute job) only takes scheduled ones whose time came. If it can't go out,
 * it goes back to Drafts with the reason, for staff to fix and send again.
 */
async function sendStaffPush(db: Db, id: string, due: boolean): Promise<{ error: string } | { sent: number }> {
  const now = new Date().toISOString();
  let claim = db.from('staff_pushes').update({ status: 'sending', updated_at: now }).eq('id', id);
  claim = due ? claim.eq('status', 'scheduled').lte('send_at', now) : claim.in('status', ['draft', 'scheduled']);
  const { data: row, error } = await claim.select(STAFF_PUSH_FIELDS).maybeSingle();
  if (error) return { error: error.message };
  const p = row as StaffPush | null;
  if (!p) return { error: 'That push already went out, or is going out now.' };

  const fail = async (message: string) => {
    await db
      .from('staff_pushes')
      .update({ status: 'draft', last_error: message.slice(0, 500), updated_at: new Date().toISOString() })
      .eq('id', id);
    return { error: message };
  };
  const built = await buildMessage(db, p);
  if ('error' in built) return fail(built.error);
  const { message } = built;

  // Giveaways & deals is promotional (opt-in only): at most one a week, Monday to Sunday.
  const once = p.mode === 'topic' && p.topic === 'giveaways' ? `promo:${wichitaMonday()}` : null;
  if (once) {
    const { data: claimed, error: claimError } = await db.rpc('claim_send', { k: once });
    if (claimError) return fail(claimError.message);
    if (!claimed) return fail('A Giveaways & deals push already went out this week. The next one can go Monday.');
  }
  try {
    const target = p.mode === 'all' ? 'all' : (p.topic as Topic);
    const { sent } =
      p.mode === 'group'
        ? await sendToGroup(db, p.group_id as string, message)
        : await sendToTopic(db, target, message, p.mode === 'topic' ? (p.interests ?? []) : [], {
            job: `staff_${target}`,
            campaign: message.title,
          });
    await db
      .from('staff_pushes')
      .update({ status: 'sent', sent_count: sent, sent_at: new Date().toISOString(), last_error: null, updated_at: new Date().toISOString() })
      .eq('id', id);
    return { sent };
  } catch (e) {
    if (once) await db.rpc('release_send', { k: once });
    return fail((e as Error).message);
  }
}

/** The push a saved staff push makes: its words, where a tap goes, and the reply box if replies are on. */
async function buildMessage(
  db: Db,
  p: StaffPush,
): Promise<{ error: string } | { message: { title: string; body: string; data: Record<string, unknown> } }> {
  if (!p.title.trim() || !p.body.trim()) return { error: 'Add a title and a message first.' };
  let groupSlug: string | undefined;
  if (p.mode === 'group') {
    if (!p.group_id) return { error: 'Pick a group first.' };
    const { data: g } = await db.from('groups').select('slug').eq('id', p.group_id).maybeSingle();
    if (!g) return { error: 'That group is gone. Pick another.' };
    groupSlug = g.slug as string;
  } else if (p.mode === 'topic' && (!p.topic || !TOPICS.includes(p.topic))) {
    return { error: 'Pick a topic first.' };
  }
  // `staff_push` lets the app show the message (and a reply box, when replies are on) for this push.
  const data: Record<string, unknown> = { ...tapTarget(p.opens, groupSlug), staff_push: p.id };
  if (p.allow_replies) data.reply_to = p.id;
  return { message: { title: p.title.trim(), body: p.body.trim(), data } };
}

/**
 * Send a test to my phone: the push exactly as members would get it, to the staff member who asked only.
 * Nothing about the push changes (it stays a draft or scheduled), and the weekly deals limit isn't used.
 */
async function sendTestPush(db: Db, id: string, me: string): Promise<{ error: string } | { sent: number }> {
  const { data: row, error } = await db.from('staff_pushes').select(STAFF_PUSH_FIELDS).eq('id', id).maybeSingle();
  if (error) return { error: error.message };
  if (!row) return { error: 'Save the push first.' };
  const built = await buildMessage(db, row as StaffPush);
  if ('error' in built) return built;
  try {
    const { sent } = await sendToMembers(db, new Map([[me, built.message]]), { job: 'staff_test' });
    return { sent };
  } catch (e) {
    return { error: (e as Error).message };
  }
}

/** The minute job: sends every scheduled push whose time has come, oldest first. */
async function sendDuePushes(db: Db) {
  const { data, error } = await db
    .from('staff_pushes')
    .select('id')
    .eq('status', 'scheduled')
    .lte('send_at', new Date().toISOString())
    .order('send_at')
    .limit(10);
  if (error) return { error: error.message };
  const results: Record<string, unknown> = {};
  for (const row of data ?? []) results[row.id as string] = await sendStaffPush(db, row.id as string, true);
  return { results };
}

/** This week's Monday in Wichita, as YYYY-MM-DD. */
function wichitaMonday(now = new Date()) {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat('en-US', { timeZone: 'America/Chicago', year: 'numeric', month: '2-digit', day: '2-digit', weekday: 'short' })
      .formatToParts(now)
      .map((x) => [x.type, x.value]),
  );
  const back = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].indexOf(p.weekday);
  return new Date(Date.UTC(+p.year, +p.month - 1, +p.day - back)).toISOString().slice(0, 10);
}
