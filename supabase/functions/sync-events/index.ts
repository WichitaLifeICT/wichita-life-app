// Pulls upcoming events from the Wichita Life calendar (What's Good API) into public.events.
// Each run reads the calendar's whole list of events that haven't ended, so it also notices
// events that were deleted there (the API drops them from the list) and removes them here.
// Tags, sponsorship and hidden flags you set in Supabase are kept; the calendar's own tags
// go in `calendar_tags`. The API key is in Supabase Vault (`whatsgood_api_key`).
// A show on a few set nights gets a listing per night (see toEventRows).
// Body {"dryRun": true} changes nothing and reports how the calendar differs from the app.

import { adminClient, isCronRequest, json } from '../_shared/admin.ts';
import type { EventRow } from '../_shared/listings.ts';
import { calendarId, fetchTagNames, fetchUpcomingEvents, toEventRows, wellFormed } from '../_shared/whatsgood.ts';

type Existing = {
  id: string;
  source_id: string;
  starts_at: string;
  title: string;
  tags: string[];
  is_sponsored: boolean | null;
  sponsor_id: string | null;
  hidden: boolean;
  hidden_reason: string | null;
  locked_fields: string[];
  venue: string | null;
  address: string | null;
  description: string | null;
  url: string | null;
  image_url: string | null;
};

/** Locks a new night copies from its other nights: everything but the time, which is per night. */
const SHARED_LOCKS = ['title', 'venue', 'address', 'description', 'url', 'image_url'] as const;
type SharedLock = (typeof SHARED_LOCKS)[number];
/** Hidden for one of these reasons is decided night by night by the database's own checks. */
const AUTO_HIDDEN = ['duplicate', 'venue_rule'];

Deno.serve(async (req) => {
  if (!(await isCronRequest(req))) return json({ error: 'Forbidden' }, 403);

  const { dryRun } = (await req.json().catch(() => ({}))) as { dryRun?: boolean };
  const db = adminClient();
  const { data: key, error: keyErr } = await db.rpc('whatsgood_api_key');
  if (keyErr || !key) return json({ error: keyErr?.message ?? 'whatsgood_api_key is not in Vault' }, 500);

  let list: Awaited<ReturnType<typeof fetchUpcomingEvents>>;
  let tags: Map<number, string>;
  try {
    [list, tags] = await Promise.all([fetchUpcomingEvents(key), fetchTagNames(key)]);
  } catch (e) {
    return json({ error: (e as Error).message }, 502);
  }

  const now = Date.now();
  const upcoming = list.events.filter((e) => e.status === 'active').flatMap((e) => toEventRows(e, tags, now));

  // Every row, a page at a time: a read stops at 1,000 rows, and a row missed here would be
  // inserted again and fail the whole run.
  const existing: Existing[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await db
      .from('events')
      .select(
        'id, source_id, starts_at, title, tags, is_sponsored, sponsor_id, hidden, hidden_reason, locked_fields, venue, address, description, url, image_url',
      )
      .eq('source', 'wichitalife_events')
      .order('id')
      .range(from, from + 999);
    if (error) return json({ error: error.message }, 500);
    existing.push(...((data ?? []) as Existing[]));
    if (!data || data.length < 1000) break;
  }
  const known = new Map(existing.map((r) => [r.source_id, r]));
  const live = new Set(upcoming.map((e) => e.source_id));

  // A listing whose key changed while its calendar event is still there (one listing split into
  // nights, nights merged back into one, or a night moved): reuse the row for the nearest new
  // night, so saves, plans and staff fixes stay with it. Upcoming rows only, plus a one-listing
  // row whose show started in the last 12 hours; a past night stays as it was.
  const spare = new Map<string, Existing[]>();
  for (const r of existing) {
    if (live.has(r.source_id)) continue;
    const at = Date.parse(r.starts_at);
    const single = !r.source_id.includes('@');
    if (at < now && !(single && at >= now - 12 * 3_600_000)) continue;
    const id = calendarId(r.source_id);
    spare.set(id, [...(spare.get(id) ?? []), r]);
  }
  const renames: { row: Existing; to: string }[] = [];
  for (const e of upcoming) {
    if (known.has(e.source_id)) continue;
    const pool = spare.get(calendarId(e.source_id));
    if (!pool?.length) continue;
    const at = Date.parse(e.starts_at);
    pool.sort((a, b) => Math.abs(Date.parse(a.starts_at) - at) - Math.abs(Date.parse(b.starts_at) - at));
    renames.push({ row: pool.shift()!, to: e.source_id });
  }
  const renamed = new Set(renames.map((r) => r.row.id));
  for (const { row, to } of renames) known.set(to, row);

  // What a brand-new night takes from its event's latest other row: staff tags, sponsorship, a
  // hide done by hand, and locked fixes (not the time, which is each night's own).
  const siblings = new Map<string, Existing>();
  for (const r of existing) {
    const id = calendarId(r.source_id);
    const had = siblings.get(id);
    if (!had || r.starts_at > had.starts_at) siblings.set(id, r);
  }
  // Every new row gets every one of these columns: rows inserted together share one column list,
  // and a column one row leaves out is saved as empty (not its default) on the others.
  const inherited = (e: EventRow) => {
    const s = siblings.get(calendarId(e.source_id));
    if (!s) {
      return { tags: e.free ? ['free'] : [], is_sponsored: false, sponsor_id: null, hidden: false, hidden_reason: null, locked_fields: [] };
    }
    const locks = s.locked_fields.filter((f): f is SharedLock => (SHARED_LOCKS as readonly string[]).includes(f));
    const manualHide = s.hidden && !AUTO_HIDDEN.includes(s.hidden_reason ?? '');
    return {
      tags: s.tags,
      is_sponsored: s.is_sponsored ?? false,
      sponsor_id: s.sponsor_id,
      hidden: manualHide,
      hidden_reason: manualHide ? s.hidden_reason : null,
      locked_fields: locks,
      ...Object.fromEntries(locks.map((f) => [f, s[f]])),
    };
  };

  // Upcoming rows that are no longer on the calendar (and weren't reused for a night).
  const gone = existing.filter((r) => !live.has(r.source_id) && !renamed.has(r.id) && Date.parse(r.starts_at) >= now);

  if (dryRun) {
    const moved = upcoming.filter((e) => {
      const r = known.get(e.source_id);
      return r && !renamed.has(r.id) && Date.parse(r.starts_at) >= now && Date.parse(r.starts_at) !== Date.parse(e.starts_at);
    });
    const nights = new Map<string, number>();
    for (const e of upcoming) if (e.source_id.includes('@')) nights.set(e.title, (nights.get(e.title) ?? 0) + 1);
    const added = upcoming.filter((e) => !known.has(e.source_id));
    return json({
      calendar: list.events.length,
      complete: list.complete,
      rows: existing.length,
      upcoming: upcoming.length,
      new: added.length,
      newSample: added.slice(0, 15).map((e) => [e.title, e.starts_at, e.source_id]),
      byNight: nights.size,
      byNightSample: [...nights].slice(0, 40),
      renames: renames.length,
      renameSample: renames.slice(0, 15).map((r) => [r.row.title, r.row.source_id, r.to]),
      timeChanged: moved.length,
      timeChangedSample: moved.slice(0, 8).map((e) => [e.title, known.get(e.source_id)!.starts_at, e.starts_at]),
      notOnCalendar: gone.map((r) => r.title),
    });
  }

  for (const { row, to } of renames) {
    const { error } = await db.from('events').update({ source_id: to }).eq('id', row.id);
    if (error) return json({ error: error.message }, 500);
  }

  const synced = new Date(now).toISOString();
  // Every bit of text made well formed: one broken emoji would make the database refuse the whole batch.
  const row = ({ free: _free, ...e }: EventRow) => ({
    ...(Object.fromEntries(Object.entries(e).map(([k, v]) => [k, typeof v === 'string' ? wellFormed(v) : v])) as Omit<EventRow, 'free'>),
    synced_at: synced,
  });
  const fresh = upcoming.filter((e) => !known.has(e.source_id)).map((e) => ({ ...row(e), ...inherited(e) }));
  const updates = upcoming.filter((e) => known.has(e.source_id)).map(row);

  for (let i = 0; i < fresh.length; i += 200) {
    const { error } = await db.from('events').insert(fresh.slice(i, i + 200));
    if (error) return json({ error: error.message }, 500);
  }
  for (let i = 0; i < updates.length; i += 200) {
    const { error } = await db.from('events').upsert(updates.slice(i, i + 200), { onConflict: 'source,source_id' });
    if (error) return json({ error: error.message }, 500);
  }

  // Upcoming events that are no longer on the calendar were deleted there, so remove them
  // (saves and hides of them go too). Only trust a complete list that isn't suspiciously short,
  // so an API hiccup can't empty the app.
  const upcomingBefore = existing.filter((r) => Date.parse(r.starts_at) >= now).length;
  let removed = 0;
  let skippedRemoval: string | undefined;
  if (!list.complete) skippedRemoval = 'event list was cut off';
  else if (gone.length > Math.max(25, upcomingBefore / 4)) skippedRemoval = `${gone.length} would go; too many, check by hand`;
  else if (gone.length) {
    const { error } = await db.from('events').delete().in('id', gone.map((r) => r.id));
    if (error) return json({ error: error.message }, 500);
    removed = gone.length;
  }

  return json({
    calendar: list.events.length,
    upcoming: upcoming.length,
    added: fresh.length,
    renamed: renames.length,
    updated: updates.length,
    removed,
    ...(skippedRemoval ? { skippedRemoval, wouldRemove: gone.slice(0, 10).map((r) => r.source_id) } : {}),
  });
});
