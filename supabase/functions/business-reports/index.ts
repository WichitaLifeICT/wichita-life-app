// Builds the monthly business reports (public.business_reports): PostHog's counts of how often each
// event, deal, restaurant, activity, giveaway and sponsored post was seen and tapped, joined in the
// database with saves, plan adds and giveaway entries (public.build_business_reports).
//
// Runs every morning (this month so far, plus last month during the first three days), or when staff
// tap "Update numbers" in Staff tools > Business reports. Body: { "month": "2026-11" } for one month.
//
// The PostHog numbers need POSTHOG_PERSONAL_API_KEY (a personal API key with Query: read) in the
// function's secrets. Without it the reports still build, with the database numbers only.
//
// Paused Dec 4, 2026 at the owner's request (no use for them yet). Back on Jan 1, 2027 for owner stats, but
// the daily run does nothing until at least one directory listing is claimed (staff taps always run).
//
// Owner stats (Jan 1, 2027): reports also count directory page views, calls, website, directions, shares and
// reviews, and list the events held there. On the 2nd of each month the owner of each claimed listing can get
// an email with last month's report link; that stays off until staff switch on
// directory_settings.owner_report_emails. Staff can send themselves a preview: { "owner_emails": "preview" }.

import { adminClient, cors, isCronRequest, json } from '../_shared/admin.ts';

const POSTHOG_PROJECT = 674597;
// Staff and test phones (the "Internal / test users" cohort), same as the dashboard leaves out.
const TEST_COHORT = 648874;
const EVENTS = [
  'event_impression',
  'event_clicked',
  'event_link_opened',
  'event_directions',
  'event_shared',
  'event_calendar_added',
  'special_impression',
  'weekly_opened',
  'eat_picked',
  'eat_opened',
  'activity_picked',
  'activity_opened',
  'giveaway_viewed',
  'sponsor_impression',
  'sponsor_clicked',
  'guide_link_opened',
  'directory_business_viewed',
  'directory_business_action',
  'directory_shared',
];
const STAFF_INBOX = 'update@wichitalifeict.com';
const FROM = 'Wichita Life <reports@notify.wichitalifeict.com>';

async function isStaff(req: Request) {
  const token = req.headers.get('Authorization')?.replace(/^Bearer\s+/i, '');
  if (!token) return false;
  const db = adminClient();
  const { data: user } = await db.auth.getUser(token);
  if (!user.user) return false;
  const { data } = await db.from('profiles').select('role').eq('id', user.user.id).maybeSingle();
  return data?.role === 'admin' || data?.role === 'moderator';
}

/** "2026-12" for today in Wichita, and the month before. */
function wichitaMonths(now = new Date()) {
  const [y, m, d] = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Chicago', year: 'numeric', month: '2-digit', day: '2-digit' })
    .format(now)
    .split('-')
    .map(Number);
  const key = (yy: number, mm: number) => `${yy}-${String(mm).padStart(2, '0')}`;
  return { current: key(y, m), previous: m === 1 ? key(y - 1, 12) : key(y, m - 1), day: d };
}

const nextMonth = (month: string) => {
  const [y, m] = month.split('-').map(Number);
  return m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, '0')}`;
};

type Row = { ev: string; ref: string; action: string | null; n: number; people: number };

/** One row per (event, thing it was about, action) for the month, Wichita time; null without a key. */
async function appStats(month: string): Promise<Row[] | null> {
  const key = Deno.env.get('POSTHOG_PERSONAL_API_KEY');
  if (!key) return null;
  const query = `
    SELECT
      event AS ev,
      coalesce(properties.event_id, properties.special_id, properties.place_id, properties.activity_id,
        properties.giveaway_id, properties.sponsor, properties.name, properties.slug,
        replaceRegexpOne(properties.page, '^biz:', '')) AS ref,
      properties.action AS action,
      count() AS n,
      uniq(person_id) AS people
    FROM events
    WHERE timestamp >= toDateTime('${month}-01 00:00:00', 'America/Chicago')
      AND timestamp < toDateTime('${nextMonth(month)}-01 00:00:00', 'America/Chicago')
      AND event IN (${EVENTS.map((e) => `'${e}'`).join(', ')})
      AND NOT (person_id IN COHORT ${TEST_COHORT})
    GROUP BY ev, ref, action
    HAVING ref IS NOT NULL
    LIMIT 50000`;
  const res = await fetch(`https://us.posthog.com/api/projects/${POSTHOG_PROJECT}/query/`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ query: { kind: 'HogQLQuery', query }, name: 'business-reports' }),
    signal: AbortSignal.timeout(60_000),
  });
  if (!res.ok) throw new Error(`PostHog: HTTP ${res.status} ${(await res.text()).slice(0, 200)}`);
  const body = (await res.json()) as { results: [string, string, string | null, number, number][] };
  return body.results.map(([ev, ref, action, n, people]) => ({ ev, ref, action, n, people }));
}

type Recipient = { place_id: string; business: string; slug: string; email: string; contact_name: string | null; share_code: string; metrics: Record<string, number> };

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const monthName = (month: string) =>
  new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', month: 'long', year: 'numeric' }).format(new Date(`${month}-15T12:00:00Z`));

/** The owner email: last month's headline numbers and the link to the full report. */
function ownerEmail(r: Recipient, month: string) {
  const m = r.metrics;
  const n = (x: number | undefined) => (x ?? 0).toLocaleString('en-US');
  const lines = [
    m.page_views ? `${n(m.page_views)} visits to your directory page` : null,
    m.views ? `${n(m.views)} times your listings were seen in the app` : null,
    m.calls ? `${n(m.calls)} calls` : null,
    m.website ? `${n(m.website)} taps to your website or links` : null,
    m.directions ? `${n(m.directions)} taps for directions` : null,
    m.shares ? `${n(m.shares)} shares` : null,
    m.saves ? `${n(m.saves)} saves` : null,
    m.reviews ? `${n(m.reviews)} new reviews` : null,
    m.events_listed ? `${n(m.events_listed)} events at your place on the Wichita Life calendar` : null,
  ].filter((l): l is string => !!l);
  const link = `https://app.wichitalifeict.com/report/${r.share_code}`;
  const hi = r.contact_name ? `Hi ${r.contact_name.split(' ')[0]},` : 'Hi,';
  const intro = `Here's how ${r.business} did on Wichita Life in ${monthName(month)}.`;
  const outro = 'Want to reach more people, or something on your listing needs fixing? Just reply to this email.';
  const subject = `${r.business}: your Wichita Life numbers for ${monthName(month)}`;
  const text = [hi, '', intro, '', ...lines.map((l) => `- ${l}`), '', `Full report: ${link}`, '', outro, '', 'Wichita Life'].join('\n');
  const html =
    `<div style="font-family:sans-serif;font-size:15px;line-height:1.5;color:#1D2433">` +
    `<p>${esc(hi)}</p><p>${esc(intro)}</p>` +
    (lines.length ? `<ul>${lines.map((l) => `<li>${esc(l)}</li>`).join('')}</ul>` : '') +
    `<p style="margin:16px 0"><a href="${link}" style="background:#15294A;color:#fff;padding:10px 16px;border-radius:8px;text-decoration:none">See the full report</a></p>` +
    `<p>${esc(outro)}</p><p>Wichita Life</p></div>`;
  return { subject, text, html };
}

async function sendOwnerEmail(to: string, r: Recipient, month: string) {
  const key = Deno.env.get('RESEND_API_KEY');
  if (!key) throw new Error('No RESEND_API_KEY');
  const e = ownerEmail(r, month);
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from: FROM, to: [to], reply_to: STAFF_INBOX, subject: e.subject, html: e.html, text: e.text }),
    signal: AbortSignal.timeout(20_000),
  });
  if (!res.ok) throw new Error(`Resend: HTTP ${res.status} ${(await res.text()).slice(0, 200)}`);
}

/**
 * Last month's report link to each claimed listing's owner (directory_settings.owner_report_emails must be on;
 * owner_report_recipients leaves out anyone already sent this month). Preview: one sample to the staff inbox.
 */
async function ownerEmails(db: ReturnType<typeof adminClient>, month: string, preview: boolean) {
  if (preview) {
    const { data } = await db.from('business_reports').select('business, share_code, metrics').eq('month', `${month}-01`).order('updated_at', { ascending: false }).limit(50);
    const sample = (data ?? []).sort((a, b) => (b.metrics?.page_views ?? 0) + (b.metrics?.views ?? 0) - ((a.metrics?.page_views ?? 0) + (a.metrics?.views ?? 0)))[0];
    if (!sample) return { preview: 'no report for that month yet' };
    await sendOwnerEmail(STAFF_INBOX, { place_id: '', slug: '', email: STAFF_INBOX, contact_name: null, business: sample.business, share_code: sample.share_code, metrics: sample.metrics }, month);
    return { preview: `sent a sample (${sample.business}) to ${STAFF_INBOX}` };
  }
  const { data, error } = await db.rpc('owner_report_recipients', { report_month: `${month}-01` });
  if (error) throw new Error(error.message);
  let sent = 0;
  const failed: string[] = [];
  for (const r of (data ?? []) as Recipient[]) {
    try {
      // Claim it first, so two runs at once can't both send.
      const { error: claimErr } = await db.from('owner_report_sends').insert({ place_id: r.place_id, month: `${month}-01`, email: r.email });
      if (claimErr) continue;
      await sendOwnerEmail(r.email, r, month);
      sent++;
    } catch (e) {
      await db.from('owner_report_sends').delete().eq('place_id', r.place_id).eq('month', `${month}-01`);
      failed.push(`${r.business}: ${String(e)}`);
    }
  }
  return { sent, failed };
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json({ error: 'Use POST' }, 405);
  const cron = await isCronRequest(req);
  if (!cron && !(await isStaff(req))) return json({ error: 'Forbidden' }, 403);

  const { month, owner_emails } = (await req.json().catch(() => ({}))) as { month?: string; owner_emails?: 'preview' };
  if (month && !/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) return json({ error: 'month is like 2026-11' }, 400);
  const w = wichitaMonths();
  const db = adminClient();

  if (owner_emails === 'preview') {
    if (cron) return json({ error: 'Preview is for staff' }, 403);
    return json(await ownerEmails(db, month ?? w.previous, true));
  }

  // The daily run waits until someone has claimed a listing (the reports are for owners now).
  if (cron && !month) {
    const { count } = await db.from('places').select('id', { count: 'exact', head: true }).eq('claim_status', 'claimed');
    if (!count) return json({ skipped: 'no claimed listings yet' });
  }

  const months = month ? [month] : w.day <= 3 ? [w.previous, w.current] : [w.current];

  const results = [];
  for (const m of months) {
    let stats: Row[] | null = null;
    let note: string | undefined;
    try {
      stats = await appStats(m);
      if (!stats) note = 'No PostHog key yet: database numbers only.';
    } catch (e) {
      // Still build with the database numbers; a report that already has app numbers keeps them.
      note = String(e);
    }
    const { data, error } = await db.rpc('build_business_reports', { report_month: `${m}-01`, app_stats: stats });
    if (error) return json({ error: error.message, month: m }, 500);
    results.push({ month: m, reports: data, app_rows: stats?.length ?? 0, ...(note ? { note } : {}) });
  }
  // On the 2nd, once last month's numbers are final, owners get their report (only while switched on).
  let owners: unknown;
  if (cron && !month && w.day === 2) {
    try {
      owners = await ownerEmails(db, w.previous, false);
    } catch (e) {
      owners = { error: String(e) };
    }
  }
  return json({ results, ...(owners ? { owners } : {}) });
});
