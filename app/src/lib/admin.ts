/**
 * Staff tools. These use the signed-in staff member's session; the database's staff
 * rules (private.is_staff()) are what actually allow them, so members get nothing here.
 */
import type { Activity } from '@/lib/activities';
import { supabase } from '@/lib/supabase';
import type { PostKind, ThreadCategory } from '@/lib/types';
import type { Place } from '@/lib/places';
import type { WeeklySpecial } from '@/lib/weekly';
import { CLUB_FIELDS, type Club } from '@/lib/clubs';
import { dayKey } from '@/lib/format';

function db() {
  if (!supabase) throw new Error('Supabase is not connected yet.');
  return supabase;
}

function check<T>({ data, error }: { data: T | null; error: { message: string } | null }): T {
  if (error) throw new Error(error.message);
  return data as T;
}

// Community board ---------------------------------------------------------------

export type ReviewThread = {
  id: string;
  author_id: string;
  category: ThreadCategory;
  title: string;
  body: string;
  status: 'pending' | 'approved' | 'removed';
  created_at: string;
  author_name: string;
  group: { name: string } | null;
};

export type OpenReport = {
  id: string;
  reason: string;
  created_at: string;
  thread: { id: string; title: string; body: string; status: string } | null;
  reply: { id: string; body: string; status: string } | null;
};

export async function getThreadsForReview(status: 'pending' | 'approved'): Promise<ReviewThread[]> {
  const rows = check(
    await db()
      .from('threads')
      .select(
        'id, author_id, category, title, body, status, created_at, author:profiles!threads_author_id_fkey(display_name), group:groups(name)',
      )
      .eq('status', status)
      .order('created_at', { ascending: status === 'pending' })
      .limit(50),
  );
  return rows.map(({ author, group, ...t }) => {
    const a = (Array.isArray(author) ? author[0] : author) as { display_name: string } | null;
    const g = (Array.isArray(group) ? group[0] : group) as { name: string } | null;
    return { ...t, author_name: a?.display_name || 'Member', group: g ?? null } as ReviewThread;
  });
}

export async function setThreadStatus(id: string, status: 'approved' | 'removed') {
  const { data } = await db().auth.getSession();
  check(
    await db()
      .from('threads')
      .update({ status, reviewed_at: new Date().toISOString(), reviewed_by: data.session?.user.id })
      .eq('id', id),
  );
}

export async function getOpenReports(): Promise<OpenReport[]> {
  const rows = check(
    await db()
      .from('reports')
      .select('id, reason, created_at, thread:threads(id, title, body, status), reply:replies(id, body, status)')
      .eq('resolved', false)
      .is('plan_id', null)
      .order('created_at'),
  );
  return rows.map((r) => ({
    ...r,
    thread: (Array.isArray(r.thread) ? r.thread[0] : r.thread) ?? null,
    reply: (Array.isArray(r.reply) ? r.reply[0] : r.reply) ?? null,
  })) as OpenReport[];
}

/** Behind-the-scenes jobs that look broken right now (event sync, news, etc.), in plain words. */
export async function getStaffHealth(): Promise<string[]> {
  return check<string[] | null>(await db().rpc('staff_health')) ?? [];
}

// Two reports hide a post or reply until staff look ('pending'); "It's fine" puts it back.
export async function resolveReport(id: string, removeContent: boolean, report: OpenReport) {
  if (report.thread && (removeContent || report.thread.status === 'pending'))
    await setThreadStatus(report.thread.id, removeContent ? 'removed' : 'approved');
  if (report.reply && (removeContent || report.reply.status === 'pending'))
    check(
      await db()
        .from('replies')
        .update({ status: removeContent ? 'removed' : 'approved' })
        .eq('id', report.reply.id),
    );
  check(await db().from('reports').update({ resolved: true }).eq('id', id));
}

// Giveaways ---------------------------------------------------------------------

export type AdminGiveaway = {
  id: string;
  title: string;
  prize: string;
  description: string | null;
  sponsor_name: string | null;
  prize_value: number | null;
  prize_provider: string | null;
  starts_at: string;
  ends_at: string;
  rules_url: string;
  entrant_count: number;
  winner_user_id: string | null;
  /** The winner as shown in the app ("Sarah M."), once they've claimed the prize. */
  winner_label: string | null;
  /** When everyone who entered was told to check who won. */
  entrants_notified_at: string | null;
};

export type GiveawayInput = Omit<
  AdminGiveaway,
  'id' | 'entrant_count' | 'winner_user_id' | 'winner_label' | 'entrants_notified_at'
>;

/** "Sarah Miller" → "Sarah M.", for showing a winner in the app (first name, last initial). */
export function winnerLabelFrom(name: string) {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (!words.length) return '';
  const last = words.length > 1 ? words[words.length - 1] : '';
  return (last ? `${words[0]} ${last[0].toUpperCase()}.` : words[0]).slice(0, 40);
}

/**
 * Tells everyone who entered, the winner included, to check who won ("Check who won the Coffee Daze
 * giveaway"); needs the winner's name shown in the app. `sent` counts phones reached; `already` means
 * it went out before.
 */
export async function tellEntrants(giveawayId: string): Promise<{ sent: number; already?: string }> {
  const { data, error } = await db().functions.invoke('send-push', { body: { entrants: giveawayId } });
  if (error) {
    const detail = await (error as { context?: Response }).context?.json?.().catch(() => null);
    throw new Error((detail as { error?: string } | null)?.error ?? error.message);
  }
  return data as { sent: number; already?: string };
}

/** Show (or stop showing, with null) a giveaway's winner on the Play tab. */
export async function setWinnerLabel(giveawayId: string, label: string | null) {
  check(await db().from('giveaways').update({ winner_label: label }).eq('id', giveawayId));
}
export type Person = { user_id: string; display_name: string; email: string };

export async function getGiveaways(): Promise<AdminGiveaway[]> {
  return check(
    await db()
      .from('giveaways')
      .select(
        'id, title, prize, description, sponsor_name, prize_value, prize_provider, starts_at, ends_at, rules_url, entrant_count, winner_user_id, winner_label, entrants_notified_at',
      )
      .order('starts_at', { ascending: false })
      .limit(30),
  );
}

export async function saveGiveaway(input: GiveawayInput, id?: string) {
  if (id) check(await db().from('giveaways').update(input).eq('id', id));
  else check(await db().from('giveaways').insert(input));
}

export async function drawWinner(giveawayId: string): Promise<Person & { entries: number }> {
  const rows = check(await db().rpc('draw_giveaway_winner', { giveaway: giveawayId }));
  return rows[0];
}

export async function getWinner(giveawayId: string): Promise<(Person & { entries: number }) | null> {
  const rows = check(await db().rpc('giveaway_winner', { giveaway: giveawayId }));
  return rows[0] ?? null;
}

/** Everyone who entered, most entries first: total entries and where they came from. */
export type Entrant = Person & {
  entries: number;
  kinds: Record<string, number>;
  entered_at: string;
  /** Staff can enter (handy for demos) but don't count and can't win. */
  staff: boolean;
};

export async function getEntrants(giveawayId: string): Promise<Entrant[]> {
  return check<Entrant[]>(await db().rpc('giveaway_entrants', { giveaway: giveawayId }));
}

// Meetups -----------------------------------------------------------------------

export type AdminMeetup = {
  id: string;
  title: string;
  description: string | null;
  starts_at: string;
  area: string;
  capacity: number;
  status: 'draft' | 'open' | 'closed' | 'canceled';
  going_count: number;
  waitlist_count: number;
  signup_url: string | null;
  source_key: string | null;
  group_id: string | null;
  details: { venue: string; address: string | null; host_notes: string | null } | null;
};

export type MeetupInput = {
  title: string;
  description: string | null;
  starts_at: string;
  area: string;
  capacity: number;
  status: AdminMeetup['status'];
  signup_url: string | null;
  group_id: string | null;
  venue: string;
  address: string | null;
  host_notes: string | null;
};

export async function getMeetups(): Promise<AdminMeetup[]> {
  const rows = check(
    await db()
      .from('meetups')
      .select(
        'id, title, description, starts_at, area, capacity, status, going_count, waitlist_count, signup_url, source_key, group_id, details:meetup_private(venue, address, host_notes)',
      )
      .order('starts_at', { ascending: false })
      .limit(40),
  );
  return rows.map((m) => ({
    ...m,
    details: (Array.isArray(m.details) ? m.details[0] : m.details) ?? null,
  })) as AdminMeetup[];
}

/** Saves a meetup and returns its id. */
export async function saveMeetup(input: MeetupInput, id?: string) {
  const { venue, address, host_notes, ...meetup } = input;
  let meetupId = id;
  if (id) check(await db().from('meetups').update(meetup).eq('id', id));
  else meetupId = check<{ id: string }>(await db().from('meetups').insert(meetup).select('id').single()).id;
  check(await db().from('meetup_private').upsert({ meetup_id: meetupId, venue, address, host_notes }));
  return meetupId!;
}

export async function getAttendees(meetupId: string): Promise<(Person & { status: 'going' | 'waitlist' })[]> {
  return check(await db().rpc('meetup_attendees', { meetup: meetupId }));
}

// Stories -----------------------------------------------------------------------

export type AdminPost = {
  id: string;
  title: string;
  kind: PostKind;
  featured: boolean;
  hidden: boolean;
  published_at: string;
};

export async function getRecentPosts(): Promise<AdminPost[]> {
  return check(
    await db()
      .from('posts')
      .select('id, title, kind, featured, hidden, published_at')
      .order('published_at', { ascending: false })
      .limit(30),
  );
}

/** Only one story is featured at a time. */
export async function setFeatured(postId: string, featured: boolean) {
  if (featured) check(await db().from('posts').update({ featured: false }).eq('featured', true));
  check(await db().from('posts').update({ featured }).eq('id', postId));
}

/** Hidden posts don't show anywhere in the app; the newsletter sync leaves this alone. */
export async function setPostHidden(postId: string, hidden: boolean) {
  check(await db().from('posts').update({ hidden, ...(hidden ? { featured: false } : {}) }).eq('id', postId));
}

export async function setPostKind(postId: string, kind: PostKind) {
  check(await db().from('posts').update({ kind }).eq('id', postId));
}

// Push --------------------------------------------------------------------------

/** 'all': Everyone with the app (every member with any of the other four on). */
export type PushTopic = 'all' | 'daily' | 'giveaways' | 'weekend' | 'breaking';

/**
 * Sends to everyone with this topic on, or only those who picked one of these interests. `path` is the app
 * screen a tap opens (e.g. "/shop"); without it a tap just opens the app.
 */
export async function sendPush(topic: PushTopic, title: string, body: string, interests: string[] = [], path?: string) {
  const { data, error } = await db().functions.invoke('send-push', {
    body: { topic, title, body, interests, ...(path ? { data: { path } } : {}) },
  });
  if (error) {
    // The function explains refusals (like the weekly limit on deals) in its response body.
    const detail = await (error as { context?: Response }).context?.json?.().catch(() => null);
    throw new Error((detail as { error?: string } | null)?.error ?? error.message);
  }
  return data as { sent: number };
}

/** Sends a push to everyone in a Wichita Life group. */
export async function sendGroupPush(groupId: string, title: string, body: string, data?: Record<string, unknown>) {
  const { data: result, error } = await db().functions.invoke('send-push', { body: { group: groupId, title, body, data } });
  if (error) throw error;
  return result as { sent: number };
}

/** How many phones a push to a group's members would reach. */
export async function groupPushAudience(groupId: string): Promise<number> {
  return check(await db().rpc('group_push_audience', { target: groupId }));
}

/** Who joined a group, newest first. */
export async function getGroupMembers(
  groupId: string,
): Promise<{ user_id: string; display_name: string | null; email: string; joined_at: string }[]> {
  return check(await db().rpc('group_member_list', { target: groupId }));
}

/**
 * A push saved in Staff tools → Send a push: a draft to finish later, one scheduled for later, or one already
 * sent (to reuse). The send-push function sends it and records the result.
 */
export type StaffPush = {
  id: string;
  title: string;
  body: string;
  mode: 'all' | 'topic' | 'group';
  topic: Exclude<PushTopic, 'all'> | null;
  interests: string[];
  group_id: string | null;
  /** What a tap opens: 'app', 'shop', a shop product's handle, an app path ('/meet') or a link (https://…). */
  opens: string;
  /** Tapping it opens the message with a reply box; replies go to Staff tools → Feedback. */
  allow_replies: boolean;
  status: 'draft' | 'scheduled' | 'sending' | 'sent';
  send_at: string | null;
  sent_count: number | null;
  sent_at: string | null;
  /** Why the last try didn't go out (it went back to Drafts). */
  last_error: string | null;
  updated_at: string;
  /** Replies members sent (sent pushes only). */
  replies?: number;
};
export type StaffPushInput = Pick<
  StaffPush,
  'title' | 'body' | 'mode' | 'topic' | 'interests' | 'group_id' | 'opens' | 'allow_replies'
>;

const STAFF_PUSH_FIELDS =
  'id, title, body, mode, topic, interests, group_id, opens, allow_replies, status, send_at, sent_count, sent_at, last_error, updated_at';

/** Drafts (newest first), scheduled pushes (soonest first) and the last 25 sent, with how many replied. */
export async function getStaffPushes(): Promise<{ drafts: StaffPush[]; scheduled: StaffPush[]; sent: StaffPush[] }> {
  const [drafts, scheduled, sentRes] = await Promise.all([
    db().from('staff_pushes').select(STAFF_PUSH_FIELDS).eq('status', 'draft').order('updated_at', { ascending: false }),
    db().from('staff_pushes').select(STAFF_PUSH_FIELDS).in('status', ['scheduled', 'sending']).order('send_at'),
    db().from('staff_pushes').select(STAFF_PUSH_FIELDS).eq('status', 'sent').order('sent_at', { ascending: false }).limit(25),
  ]);
  const sent = check(sentRes) as StaffPush[];
  const withReplies = sent.filter((p) => p.allow_replies).map((p) => p.id);
  if (withReplies.length) {
    const rows = check(await db().from('feedback').select('staff_push_id').in('staff_push_id', withReplies)) as {
      staff_push_id: string;
    }[];
    for (const p of sent) p.replies = rows.filter((r) => r.staff_push_id === p.id).length;
  }
  return { drafts: check(drafts) as StaffPush[], scheduled: check(scheduled) as StaffPush[], sent };
}

/**
 * Saves the form as a draft, or schedules it (`sendAt`, between 8am and 9pm Wichita time). Updates the
 * push being edited if there is one (a draft or a scheduled one), and returns its id.
 */
export async function saveStaffPush(input: StaffPushInput, opts: { id?: string; sendAt?: string } = {}): Promise<string> {
  const row = {
    ...input,
    status: opts.sendAt ? ('scheduled' as const) : ('draft' as const),
    send_at: opts.sendAt ?? null,
    last_error: null,
    updated_at: new Date().toISOString(),
  };
  const res = opts.id
    ? await db().from('staff_pushes').update(row).eq('id', opts.id).in('status', ['draft', 'scheduled']).select('id').maybeSingle()
    : await db().from('staff_pushes').insert(row).select('id').single();
  const saved = check(res) as { id: string } | null;
  // The one being edited went out (or is going out) meanwhile: keep the changes as a new draft instead.
  if (!saved) return saveStaffPush(input, { sendAt: opts.sendAt });
  return saved.id;
}

/** Moves a scheduled push back to Drafts. */
export async function unscheduleStaffPush(id: string) {
  check(
    await db()
      .from('staff_pushes')
      .update({ status: 'draft', send_at: null, updated_at: new Date().toISOString() })
      .eq('id', id)
      .eq('status', 'scheduled'),
  );
}

/** Sends a saved push now. If it can't go out, it's back in Drafts with the reason. */
export async function sendStaffPushNow(id: string): Promise<{ sent: number }> {
  const { data, error } = await db().functions.invoke('send-push', { body: { staff_push: id } });
  if (error) {
    const detail = await (error as { context?: Response }).context?.json?.().catch(() => null);
    throw new Error((detail as { error?: string } | null)?.error ?? error.message);
  }
  return data as { sent: number };
}

/** Sends a saved push only to the signed-in staff member's phone, to check it first. Members get nothing. */
export async function sendStaffPushTest(id: string): Promise<{ sent: number }> {
  const { data, error } = await db().functions.invoke('send-push', { body: { test: id } });
  if (error) {
    const detail = await (error as { context?: Response }).context?.json?.().catch(() => null);
    throw new Error((detail as { error?: string } | null)?.error ?? error.message);
  }
  return data as { sent: number };
}

export async function deleteStaffPush(id: string) {
  check(await db().from('staff_pushes').delete().eq('id', id));
}

/** How many phones a push would reach. */
export async function pushAudience(topic: PushTopic, interests: string[]): Promise<number> {
  return check(await db().rpc('push_audience', { topic, interests }));
}

// Feedback -----------------------------------------------------------------------

export type FeedbackStatus = 'new' | 'read' | 'done';

export type FeedbackItem = {
  id: string;
  kind: 'idea' | 'bug' | 'love' | 'other' | 'spotlight' | 'push_reply';
  message: string;
  status: FeedbackStatus;
  staff_note: string | null;
  screen: string | null;
  platform: string | null;
  app_version: string | null;
  created_at: string;
  sender_name: string;
  reply_email: string | null;
  /** Sent by a signed-in member, so a reply can go to them in the app (with a notification). */
  can_reply: boolean;
  /** Replies sent in the app, oldest first. */
  replies: { id: string; body: string; created_at: string }[];
};

export async function getFeedback(status: FeedbackStatus | 'all'): Promise<FeedbackItem[]> {
  const items = check(await db().rpc('feedback_inbox', { want_status: status })) as Omit<FeedbackItem, 'can_reply' | 'replies'>[];
  if (!items.length) return [];
  const ids = items.map((f) => f.id);
  const members = new Set<string>();
  const replies = new Map<string, FeedbackItem['replies']>();
  for (let i = 0; i < ids.length; i += 150) {
    const batch = ids.slice(i, i + 150);
    const [owners, sent] = await Promise.all([
      db().from('feedback').select('id').in('id', batch).not('user_id', 'is', null),
      db().from('feedback_replies').select('id, feedback_id, body, created_at').in('feedback_id', batch).order('created_at'),
    ]);
    for (const f of check(owners)) members.add(f.id);
    for (const r of check(sent)) replies.set(r.feedback_id, [...(replies.get(r.feedback_id) ?? []), r]);
  }
  return items.map((f) => ({ ...f, can_reply: members.has(f.id), replies: replies.get(f.id) ?? [] }));
}

/** Reply in the app: the member gets a notification and sees it under Account → Your feedback & replies. */
export async function addFeedbackReply(feedbackId: string, body: string) {
  check(await db().from('feedback_replies').insert({ feedback_id: feedbackId, body: body.trim() }));
}

export async function setFeedbackStatus(id: string, status: FeedbackStatus) {
  check(await db().from('feedback').update({ status }).eq('id', id));
}

// Polls ---------------------------------------------------------------------------

export type AdminPollOption = { id: string; label: string; status: 'pending' | 'approved' | 'removed' };

export type AdminPoll = {
  id: string;
  question: string;
  description: string | null;
  starts_at: string;
  ends_at: string;
  published: boolean;
  allow_suggestions: boolean;
  /** Question of the day on Today (one day long) rather than a Wichita vote on Explore. */
  daily: boolean;
  vote_count: number;
  options: AdminPollOption[];
};

export type PollInput = Omit<AdminPoll, 'id' | 'vote_count' | 'options'>;

/**
 * Votes with suggestions waiting first, then the weekly votes (newest first), then questions of the day
 * from the last few days through the next two weeks. Two lists, so the daily questions scheduled weeks
 * ahead can't crowd the weekly votes (and their suggestions) off the page.
 */
export async function getAdminPolls(): Promise<AdminPoll[]> {
  const fields =
    'id, question, description, starts_at, ends_at, published, allow_suggestions, daily, vote_count, options:poll_options(id, label, status)';
  const day = 86_400_000;
  const [votes, daily] = await Promise.all([
    db().from('polls').select(fields).eq('daily', false).order('ends_at', { ascending: false }).limit(20),
    db()
      .from('polls')
      .select(fields)
      .eq('daily', true)
      .gte('ends_at', new Date(Date.now() - 3 * day).toISOString())
      .lte('starts_at', new Date(Date.now() + 14 * day).toISOString())
      .order('starts_at')
      .limit(20),
  ]);
  const all = [...check<AdminPoll[]>(votes), ...check<AdminPoll[]>(daily)];
  const waiting = (p: AdminPoll) => (p.options.some((o) => o.status === 'pending') ? 0 : 1);
  return all.sort((a, b) => waiting(a) - waiting(b));
}

/** Saves the poll and adds any new options (one per line in the form). */
export async function savePoll(input: PollInput, newOptions: string[], id?: string) {
  let pollId = id;
  if (id) check(await db().from('polls').update(input).eq('id', id));
  else pollId = check<{ id: string }>(await db().from('polls').insert(input).select('id').single()).id;
  if (newOptions.length)
    check(await db().from('poll_options').insert(newOptions.map((label) => ({ poll_id: pollId, label }))));
}

export async function setPollOptionStatus(id: string, status: AdminPollOption['status']) {
  check(await db().from('poll_options').update({ status }).eq('id', id));
}

export async function countPendingSuggestions(): Promise<number> {
  const { count, error } = await db()
    .from('poll_options')
    .select('id', { count: 'exact', head: true })
    .eq('status', 'pending');
  if (error) throw new Error(error.message);
  return count ?? 0;
}

// Groups ---------------------------------------------------------------------------

export type AdminGroup = {
  id: string;
  slug: string;
  name: string;
  description: string | null;
  member_count: number;
  pending: boolean;
};

export async function getAdminGroups(): Promise<AdminGroup[]> {
  return check(await db().from('groups').select('id, slug, name, description, member_count, pending').order('name'));
}

export async function saveGroup(
  input: { name: string; slug: string; description: string | null; pending?: boolean },
  id?: string,
) {
  if (id) check(await db().from('groups').update(input).eq('id', id));
  else check(await db().from('groups').insert(input));
}

export async function deleteGroup(id: string) {
  check(await db().from('groups').delete().eq('id', id));
}

// Sponsors -------------------------------------------------------------------------

// Announcements (the box at the top of Today) -----------------------------------------

export type AdminAnnouncement = {
  id: string;
  headline: string;
  body: string | null;
  cta_label: string | null;
  cta_url: string | null;
  starts_at: string;
  ends_at: string;
  /** Also shown at the top of the Play tab. */
  on_play: boolean;
};

export type AnnouncementInput = Omit<AdminAnnouncement, 'id'>;

export async function getAdminAnnouncements(): Promise<AdminAnnouncement[]> {
  return check(
    await db()
      .from('announcements')
      .select('id, headline, body, cta_label, cta_url, starts_at, ends_at, on_play')
      .order('ends_at', { ascending: false })
      .limit(30),
  );
}

export async function saveAnnouncement(input: AnnouncementInput, id?: string) {
  if (id) check(await db().from('announcements').update(input).eq('id', id));
  else check(await db().from('announcements').insert(input));
}

export async function deleteAnnouncement(id: string) {
  check(await db().from('announcements').delete().eq('id', id));
}

export type AdminSponsor = {
  id: string;
  name: string;
  headline: string;
  body: string | null;
  cta_label: string | null;
  cta_url: string | null;
  starts_at: string;
  ends_at: string;
};

export type SponsorInput = Omit<AdminSponsor, 'id'>;

export async function getAdminSponsors(): Promise<AdminSponsor[]> {
  return check(
    await db()
      .from('sponsors')
      .select('id, name, headline, body, cta_label, cta_url, starts_at, ends_at')
      .order('starts_at', { ascending: false })
      .limit(30),
  );
}

export async function saveSponsor(input: SponsorInput, id?: string) {
  if (id) check(await db().from('sponsors').update(input).eq('id', id));
  else check(await db().from('sponsors').insert(input));
}

export async function deleteSponsor(id: string) {
  check(await db().from('sponsors').delete().eq('id', id));
}

// Weekly specials ------------------------------------------------------------------

export type WeeklyInput = Omit<WeeklySpecial, 'id'>;

export async function getAdminWeekly(): Promise<WeeklySpecial[]> {
  return check(
    await db()
      .from('weekly_specials')
      .select('id, kind, title, venue, address, days, starts, ends, details, url, active, verified_on, pending')
      .order('venue'),
  );
}

export async function saveWeekly(input: WeeklyInput, id?: string) {
  if (id) check(await db().from('weekly_specials').update(input).eq('id', id));
  else check(await db().from('weekly_specials').insert(input));
}

export async function deleteWeekly(id: string) {
  check(await db().from('weekly_specials').delete().eq('id', id));
}

// Activities ("What should we do?") ---------------------------------------------------

export type ActivityInput = Omit<Activity, 'id'>;

export async function getAdminActivities(): Promise<Activity[]> {
  return check(
    await db().from('activities').select('id, name, kinds, blurb, address, website, months, active, sort').order('sort').order('name'),
  );
}

export async function saveActivity(input: ActivityInput, id?: string) {
  if (id) check(await db().from('activities').update(input).eq('id', id));
  else check(await db().from('activities').insert(input));
}

export async function deleteActivity(id: string) {
  check(await db().from('activities').delete().eq('id', id));
}

// Restaurants (places to eat) ---------------------------------------------------------

export async function getAdminPlaces(): Promise<Place[]> {
  const all: Place[] = [];
  // More than the API's 1,000-row page, so read in pages.
  for (let from = 0; ; from += 1000) {
    const rows = check(
      await db()
        .from('places')
        .select('id, name, kind, cuisine, categories, address, website, phone, opening_hours, chain, status, local_pick, note, source')
        // Restaurants only: the directory's shops and services (kind 'business') get their own staff screen.
        .neq('kind', 'business')
        .order('name')
        .range(from, from + 999),
    ) as Place[];
    all.push(...rows);
    if (rows.length < 1000) return all;
  }
}

export async function updatePlace(id: string, fields: Partial<Pick<Place, 'chain' | 'status' | 'local_pick' | 'note' | 'categories'>>) {
  check(await db().from('places').update(fields).eq('id', id));
}

export async function addPlace(fields: Pick<Place, 'name' | 'kind' | 'categories' | 'address' | 'website' | 'note' | 'local_pick'>) {
  check(await db().from('places').insert({ ...fields, chain: false, source: 'staff' }));
}

// Clubs ----------------------------------------------------------------------------

export async function getAdminClubs(): Promise<Club[]> {
  return check(await db().from('clubs').select(CLUB_FIELDS).order('name'));
}

export async function saveClub(input: Omit<Club, 'id' | 'last_post_on'>, id?: string) {
  if (id) check(await db().from('clubs').update(input).eq('id', id));
  else check(await db().from('clubs').insert(input));
}

export async function deleteClub(id: string) {
  check(await db().from('clubs').delete().eq('id', id));
}

export type ClubUpdate = {
  id: string;
  club_id: string;
  received_at: string;
  last_post_on: string | null;
  still_meets: boolean | null;
  schedule: string | null;
  notes: string | null;
};

/** What the club-checking bot reported that needs a person: schedule changes and "stopped meeting". */
export async function getClubUpdates(): Promise<ClubUpdate[]> {
  return check(
    await db()
      .from('club_updates')
      .select('id, club_id, received_at, last_post_on, still_meets, schedule, notes')
      .eq('status', 'pending')
      .order('received_at', { ascending: false }),
  );
}

/** Applies a report: the new schedule, and hides the club if it stopped meeting. */
export async function applyClubUpdate(u: ClubUpdate) {
  const changes: Record<string, unknown> = { verified_on: dayKey(new Date().toISOString()) };
  if (u.schedule) changes.schedule = u.schedule;
  if (u.still_meets === false) changes.active = false;
  check(await db().from('clubs').update(changes).eq('id', u.club_id));
  check(await db().from('club_updates').update({ status: 'applied' }).eq('id', u.id));
}

export async function dismissClubUpdate(id: string) {
  check(await db().from('club_updates').update({ status: 'dismissed' }).eq('id', id));
}

/** The bot's private link (staff only). */
export async function getClubUpdatesLink(): Promise<string> {
  return check(await db().rpc('club_updates_link'));
}

// Plans --------------------------------------------------------------------------

export type ReviewPlan = {
  id: string;
  title: string;
  public_status: 'pending' | 'approved' | 'rejected';
  staff_pick: boolean;
  published_at: string | null;
  updated_at: string;
  owner: { display_name: string | null } | null;
  reports: { id: string; reason: string; resolved: boolean }[];
};

/** Who's making plans: names and counts only (plans are private unless shared). */
export type PlanMaker = {
  user_id: string;
  display_name: string | null;
  plans: number;
  posted: number;
  /** "I'm in" on someone else's plan */
  joined: number;
  last_at: string | null;
  staff: boolean;
};

export async function getPlanMakers(): Promise<PlanMaker[]> {
  return check<PlanMaker[]>(await db().rpc('plan_makers'));
}

/** Members only; friendships_all also counts staff and test accounts. */
export type FriendStats = { friendships: number; pending: number; members_with_friends: number; friendships_all: number };

export async function getFriendStats(): Promise<FriendStats> {
  const rows = check<FriendStats[]>(await db().rpc('friend_stats'));
  return rows[0] ?? { friendships: 0, pending: 0, members_with_friends: 0, friendships_all: 0 };
}

/** Plans members posted (waiting, public or turned down), with their open reports. */
export async function getPostedPlans(): Promise<ReviewPlan[]> {
  const rows = check(
    await db()
      .from('plans')
      .select('id, title, public_status, staff_pick, published_at, updated_at, owner:profiles!plans_owner_id_fkey(display_name), reports(id, reason, resolved)')
      .neq('public_status', 'private')
      .order('updated_at', { ascending: false })
      .limit(200),
  );
  return rows.map((r) => ({
    ...r,
    owner: (Array.isArray(r.owner) ? r.owner[0] : r.owner) ?? null,
    reports: (r.reports ?? []).filter((x: { resolved: boolean }) => !x.resolved),
  })) as ReviewPlan[];
}

export async function reviewPlan(id: string, changes: { public_status?: 'approved' | 'rejected'; staff_pick?: boolean }) {
  check(await db().from('plans').update(changes).eq('id', id));
}

export async function resolvePlanReports(planId: string) {
  check(await db().from('reports').update({ resolved: true }).eq('plan_id', planId).eq('resolved', false));
}

/** Staff: hide an event from the app, or show it again. The calendar sync keeps it as set. */
export async function setEventHidden(id: string, hidden: boolean) {
  const { error } = await db().from('events').update({ hidden }).eq('id', id);
  if (error) throw error;
}

/**
 * Staff: correct an event's name, place or time. The changed fields are locked
 * (events.locked_fields), so the calendar sync keeps the fix instead of copying the old values back.
 */
export type MemberPlatforms = { members: number; iphone: number; android: number; web_only: number; not_seen: number };

/** Staff: members by where they use Wichita Life (staff and test accounts left out). Null until the database has it. */
export async function getMemberPlatforms(): Promise<MemberPlatforms | null> {
  const { data, error } = await db().rpc('member_platforms').maybeSingle<MemberPlatforms>();
  if (error) return null;
  return data;
}

/**
 * Staff: use this name and address for every event at a venue, now and when the calendar syncs
 * again (public.venues). `calendarName` is what the calendar calls it, kept as another name for it.
 */
export async function saveVenue(v: { name: string; address: string; calendarName?: string | null }) {
  const { data: existing, error: readErr } = await db().from('venues').select('aliases').eq('name', v.name).maybeSingle();
  if (readErr) throw readErr;
  const aliases = [...new Set([...((existing?.aliases as string[] | undefined) ?? []), ...(v.calendarName && v.calendarName !== v.name ? [v.calendarName] : [])])];
  const { error } = await db()
    .from('venues')
    .upsert(
      { name: v.name, address: v.address, aliases, source: 'staff', verified_on: dayKey(new Date().toISOString()), updated_at: new Date().toISOString() },
      { onConflict: 'name' },
    );
  if (error) throw error;
}

export async function fixEvent(
  event: { id: string; locked_fields?: string[] },
  changes: { title?: string; venue?: string | null; address?: string | null; starts_at?: string; url?: string | null },
) {
  const locked = [...new Set([...(event.locked_fields ?? []), ...Object.keys(changes)])];
  const { error } = await db().from('events').update({ ...changes, locked_fields: locked }).eq('id', event.id);
  if (error) throw error;
}
