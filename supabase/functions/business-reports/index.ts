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
// Paused Dec 4, 2026 at the owner's request (no use for them yet): the daily cron job is inactive.
// Staff can still tap "Update numbers now", and any past month can be rebuilt. To turn it back on:
//   select cron.alter_job((select jobid from cron.job where jobname = 'business-reports'), active := true);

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
];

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
        properties.giveaway_id, properties.sponsor, properties.name) AS ref,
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

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json({ error: 'Use POST' }, 405);
  if (!(await isCronRequest(req)) && !(await isStaff(req))) return json({ error: 'Forbidden' }, 403);

  const { month } = (await req.json().catch(() => ({}))) as { month?: string };
  if (month && !/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) return json({ error: 'month is like 2026-11' }, 400);
  const w = wichitaMonths();
  const months = month ? [month] : w.day <= 3 ? [w.previous, w.current] : [w.current];

  const db = adminClient();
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
  return json({ results });
});
