// Checks places against Google (Places API, New) to catch ones that have closed: for each listing it
// searches Google by name and address near our pin, keeps the best match, and records Google's business
// status (OPERATIONAL, CLOSED_TEMPORARILY, CLOSED_PERMANENTLY) in public.place_google_checks.
// Nothing is hidden automatically: staff (or Claude) review the closed ones and hide them.
//
// Needs the GOOGLE_PLACES_API_KEY function secret (a Google Cloud key restricted to Places API (New)).
// Staff or cron only. Body:
//   { "offset": 0, "limit": 100 }       a page of active/listed places, ordered by id (next_offset in the reply)
//   { "place_ids": ["..."] }            just these places
//   { "spots": [{ "key", "name", "address", "lat", "lng" }] }  places not in the app yet; results are returned,
//                                       nothing is saved
//   { "watchlist": { "offset": 0 } }    the restaurant watch list (supabase/places/watchlist.json on GitHub main),
//                                       unsure and closed spots; results saved in public.place_watch_checks
//   { "add_watch": ["overture id"] }    adds these watch-list spots to the app (add_watchlist_place skips any the
//                                       app already has); only for spots Google showed open
// Only Google's place ID and the status are stored (Google's terms allow keeping place IDs).

import { adminClient, cors, isCronRequest, json } from '../_shared/admin.ts';

const WICHITA = { latitude: 37.6872, longitude: -97.3301 };
const FIELDS = 'places.id,places.displayName,places.formattedAddress,places.businessStatus,places.location,places.googleMapsUri';

type Spot = { key: string; name: string; address: string | null; lat: number | null; lng: number | null };
type GPlace = {
  id: string;
  displayName?: { text: string };
  formattedAddress?: string;
  businessStatus?: string;
  location?: { latitude: number; longitude: number };
  googleMapsUri?: string;
};
type Result = {
  key: string;
  name: string;
  address: string | null;
  match: 'matched' | 'weak' | 'not_found' | 'error';
  business_status: string | null;
  google_place_id: string | null;
  google_name: string | null;
  google_address: string | null;
  distance_m: number | null;
  maps_uri: string | null;
  error?: string;
};

async function isStaff(req: Request) {
  const token = req.headers.get('Authorization')?.replace(/^Bearer\s+/i, '');
  if (!token) return false;
  const db = adminClient();
  const { data: user } = await db.auth.getUser(token);
  if (!user.user) return false;
  const { data } = await db.from('profiles').select('role').eq('id', user.user.id).maybeSingle();
  return data?.role === 'admin' || data?.role === 'moderator';
}

const STOP = new Set(['the', 'and', 'of', 'llc', 'inc', 'co', 'company', 'restaurant', 'bar', 'grill', 'cafe', 'wichita', 'ks', 'at']);
const words = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/&/g, ' and ')
    .replace(/['’]/g, '')
    .split(/[^a-z0-9]+/)
    .filter((w) => w && !STOP.has(w));

/** How much of the shorter name's words the other name has (0 to 1). */
function nameScore(a: string, b: string) {
  const wa = new Set(words(a));
  const wb = new Set(words(b));
  if (!wa.size || !wb.size) {
    // Names made only of common words ("The Bar"): compare them whole.
    return a.toLowerCase().replace(/[^a-z0-9]/g, '') === b.toLowerCase().replace(/[^a-z0-9]/g, '') ? 1 : 0;
  }
  let shared = 0;
  for (const w of wa) if (wb.has(w)) shared++;
  return shared / Math.min(wa.size, wb.size);
}

function meters(aLat: number, aLng: number, bLat: number, bLng: number) {
  const r = 6371000;
  const dLat = ((bLat - aLat) * Math.PI) / 180;
  const dLng = ((bLng - aLng) * Math.PI) / 180;
  const x = Math.sin(dLat / 2) ** 2 + Math.cos((aLat * Math.PI) / 180) * Math.cos((bLat * Math.PI) / 180) * Math.sin(dLng / 2) ** 2;
  return Math.round(2 * r * Math.asin(Math.sqrt(x)));
}

async function search(key: string, s: Spot): Promise<GPlace[]> {
  const near = s.lat != null && s.lng != null;
  const res = await fetch('https://places.googleapis.com/v1/places:searchText', {
    method: 'POST',
    headers: { 'X-Goog-Api-Key': key, 'X-Goog-FieldMask': FIELDS, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      textQuery: `${s.name}, ${s.address ?? 'Wichita, KS'}`,
      maxResultCount: 5,
      locationBias: { circle: { center: near ? { latitude: s.lat, longitude: s.lng } : WICHITA, radius: near ? 1500 : 40000 } },
    }),
    signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok) throw new Error(`Google: HTTP ${res.status} ${(await res.text()).replace(/\s+/g, " ").slice(0, 900)}`);
  return ((await res.json()) as { places?: GPlace[] }).places ?? [];
}

async function check(key: string, s: Spot): Promise<Result> {
  const base = { key: s.key, name: s.name, address: s.address };
  try {
    const found = await search(key, s);
    // Prefer the closest good name match.
    const cands = found
      .map((g) => {
        const score = nameScore(s.name, g.displayName?.text ?? '');
        const dist = s.lat != null && s.lng != null && g.location ? meters(s.lat, s.lng, g.location.latitude, g.location.longitude) : null;
        return { g, score, dist, rank: score - (dist != null ? Math.min(dist, 5000) / 20000 : 0) };
      })
      .sort((a, b) => b.rank - a.rank);
    let best = cands[0] ?? null;
    // Google often keeps an old closed entry beside the open one at the same spot (reopened, new owner):
    // if any good match there is open, that's the one.
    if (best && best.g.businessStatus !== 'OPERATIONAL') {
      const open = cands.find((c) => c.g.businessStatus === 'OPERATIONAL' && c.score >= 0.6 && (c.dist == null || c.dist <= 500));
      if (open) best = open;
    }
    if (!best || best.score < 0.34) {
      return { ...base, match: 'not_found', business_status: null, google_place_id: null, google_name: null, google_address: null, distance_m: null, maps_uri: null };
    }
    // A good name match at (or near) our pin; otherwise "weak", for a person to look at.
    const strong = best.score >= 0.6 && (best.dist == null || best.dist <= 500 || (best.score >= 0.9 && best.dist <= 3000));
    return {
      ...base,
      match: strong ? 'matched' : 'weak',
      business_status: best.g.businessStatus ?? null,
      google_place_id: best.g.id,
      google_name: best.g.displayName?.text ?? null,
      google_address: best.g.formattedAddress ?? null,
      distance_m: best.dist,
      maps_uri: best.g.googleMapsUri ?? null,
    };
  } catch (e) {
    return { ...base, match: 'error', business_status: null, google_place_id: null, google_name: null, google_address: null, distance_m: null, maps_uri: null, error: String(e) };
  }
}

const WATCHLIST_URL = 'https://raw.githubusercontent.com/WichitaLifeICT/wichita-life-app/main/supabase/places/watchlist.json';
type WatchEntry = {
  overture_id: string;
  name: string;
  address: string | null;
  city: string | null;
  phone: string | null;
  lat: number | null;
  lng: number | null;
  website: string | null;
  cuisine: string | null;
  verdict: string;
};

async function getWatchlist(): Promise<WatchEntry[]> {
  const res = await fetch(`${WATCHLIST_URL}?t=${Date.now()}`, { signal: AbortSignal.timeout(20_000) });
  if (!res.ok) throw new Error(`Watch list: HTTP ${res.status}`);
  return await res.json();
}
const watchAddress = (w: WatchEntry) => (w.address ? `${w.address}, ${w.city ?? 'Wichita'}, KS` : null);

/** The watch list's food type as the app's kind, cuisine tags and food categories. */
const CUISINE: Record<string, [string, string[], string[]]> = {
  mexican: ['restaurant', ['mexican'], ['mexican']],
  'tex-mex': ['restaurant', ['tex-mex'], ['mexican']],
  salvadoran: ['restaurant', ['salvadoran'], ['mexican']],
  american: ['restaurant', ['american'], ['american']],
  southern: ['restaurant', ['southern'], ['american']],
  'soul food': ['restaurant', ['soul_food'], ['american']],
  'bar & grill': ['restaurant', ['american'], ['american', 'bar']],
  chinese: ['restaurant', ['chinese'], ['asian']],
  'chinese buffet': ['restaurant', ['chinese'], ['asian']],
  vietnamese: ['restaurant', ['vietnamese'], ['asian']],
  japanese: ['restaurant', ['japanese'], ['asian']],
  sushi: ['restaurant', ['sushi'], ['asian']],
  thai: ['restaurant', ['thai'], ['asian']],
  korean: ['restaurant', ['korean'], ['asian']],
  lao: ['restaurant', ['lao'], ['asian']],
  asian: ['restaurant', ['asian'], ['asian']],
  hawaiian: ['restaurant', ['hawaiian'], ['international']],
  indian: ['restaurant', ['indian'], ['indian']],
  'sri lankan': ['restaurant', ['sri_lankan'], ['indian']],
  african: ['restaurant', ['african'], ['international']],
  mediterranean: ['restaurant', ['mediterranean'], ['mediterranean']],
  italian: ['restaurant', ['italian'], ['italian']],
  pizza: ['restaurant', ['pizza'], ['pizza']],
  bbq: ['restaurant', ['bbq'], ['bbq']],
  seafood: ['restaurant', ['seafood'], ['steak_seafood']],
  breakfast: ['restaurant', ['breakfast'], ['breakfast']],
  burgers: ['fast_food', ['burger'], ['burgers']],
  sandwiches: ['fast_food', ['sandwich'], ['sandwiches']],
  chicken: ['fast_food', ['chicken'], ['chicken']],
  donuts: ['fast_food', ['donut'], ['breakfast', 'dessert']],
  coffee: ['cafe', ['coffee_shop'], ['coffee']],
  bakery: ['dessert', ['bakery'], ['dessert']],
  dessert: ['dessert', ['dessert'], ['dessert']],
  'ice cream': ['dessert', ['ice_cream'], ['dessert']],
  'frozen yogurt': ['dessert', ['frozen_yogurt'], ['dessert']],
  smoothies: ['dessert', ['juice'], ['dessert']],
  brewery: ['pub', ['brewery'], ['bar']],
  'kombucha taproom': ['pub', ['kombucha'], ['bar']],
};

/** Runs the checks a few at a time. */
async function checkAll(key: string, spots: Spot[]) {
  const out: Result[] = new Array(spots.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: 6 }, async () => {
      while (next < spots.length) {
        const i = next++;
        out[i] = await check(key, spots[i]);
      }
    }),
  );
  return out;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json({ error: 'Use POST' }, 405);
  if (!(await isCronRequest(req)) && !(await isStaff(req))) return json({ error: 'Forbidden' }, 403);

  const key = Deno.env.get('GOOGLE_PLACES_API_KEY');
  if (!key) return json({ error: 'No GOOGLE_PLACES_API_KEY secret yet' }, 400);

  const body = (await req.json().catch(() => ({}))) as {
    offset?: number;
    limit?: number;
    place_ids?: string[];
    spots?: Spot[];
    watchlist?: { offset?: number; verdicts?: string[] };
    add_watch?: string[];
  };
  const limit = Math.min(Math.max(body.limit ?? 100, 1), 150);

  // The restaurant watch list: check a page of it and save what Google says.
  if (body.watchlist) {
    const verdicts = body.watchlist.verdicts ?? ['unsure', 'closed'];
    const all = (await getWatchlist()).filter((w) => verdicts.includes(w.verdict));
    const off = Math.max(body.watchlist.offset ?? 0, 0);
    const page = all.slice(off, off + limit);
    const results = await checkAll(
      key,
      page.map((w) => ({ key: w.overture_id, name: w.name, address: watchAddress(w), lat: w.lat, lng: w.lng })),
    );
    const verdictOf = new Map(page.map((w) => [w.overture_id, w.verdict]));
    const rows = results
      .filter((r) => r.match !== 'error')
      .map((r) => ({
        overture_id: r.key,
        name: r.name,
        verdict: verdictOf.get(r.key),
        google_place_id: r.google_place_id,
        business_status: r.business_status,
        match: r.match,
        distance_m: r.distance_m,
        checked_at: new Date().toISOString(),
      }));
    if (rows.length) {
      const { error: saveErr } = await adminClient().from('place_watch_checks').upsert(rows);
      if (saveErr) return json({ error: saveErr.message }, 500);
    }
    const counts: Record<string, number> = {};
    for (const r of results) {
      const k = `${verdictOf.get(r.key)}: ${r.match === 'matched' ? (r.business_status ?? 'UNKNOWN') : r.match}`;
      counts[k] = (counts[k] ?? 0) + 1;
    }
    const done = off + page.length;
    return json({ checked: results.length, total: all.length, next_offset: done < all.length ? done : null, counts });
  }

  // Add chosen watch-list spots (ones Google showed open) to the app.
  if (body.add_watch) {
    const ids = new Set(body.add_watch);
    const db = adminClient();
    const out: Record<string, string[]> = {};
    for (const w of (await getWatchlist()).filter((x) => ids.has(x.overture_id))) {
      const c = CUISINE[(w.cuisine ?? '').toLowerCase()];
      let res = 'skipped: unknown food type';
      if (c) {
        const { data, error: addErr } = await db.rpc('add_watchlist_place', {
          p_overture_id: w.overture_id,
          p_name: w.name,
          p_kind: c[0],
          p_cuisine: c[1],
          p_categories: c[2],
          p_address: watchAddress(w),
          p_lat: w.lat,
          p_lng: w.lng,
          p_website: w.website,
          p_phone: w.phone,
        });
        res = addErr ? `error: ${addErr.message}` : String(data);
      }
      (out[res] ??= []).push(w.name);
    }
    return json(out);
  }

  // Spots not in the app: check and return, save nothing.
  if (body.spots) {
    const results = await checkAll(key, body.spots.slice(0, limit));
    return json({ checked: results.length, results });
  }

  const db = adminClient();
  const offset = Math.max(body.offset ?? 0, 0);
  let q = db.from('places').select('id, name, address, lat, lng', { count: 'exact' }).in('status', ['active', 'listed']).order('id');
  q = body.place_ids ? q.in('id', body.place_ids.slice(0, limit)) : q.range(offset, offset + limit - 1);
  const { data, count, error } = await q;
  if (error) return json({ error: error.message }, 500);

  const rows = (data ?? []) as { id: string; name: string; address: string | null; lat: number | null; lng: number | null }[];
  const results = await checkAll(
    key,
    rows.map((r) => ({ key: r.id, name: r.name, address: r.address, lat: r.lat, lng: r.lng })),
  );

  const saved = results
    .filter((r) => r.match !== 'error')
    .map((r) => ({
      place_id: r.key,
      google_place_id: r.google_place_id,
      business_status: r.business_status,
      match: r.match,
      distance_m: r.distance_m,
      checked_at: new Date().toISOString(),
    }));
  if (saved.length) {
    const { error: saveErr } = await db.from('place_google_checks').upsert(saved);
    if (saveErr) return json({ error: saveErr.message }, 500);
  }

  const counts: Record<string, number> = {};
  for (const r of results) {
    const k = r.match === 'matched' ? (r.business_status ?? 'UNKNOWN') : r.match;
    counts[k] = (counts[k] ?? 0) + 1;
  }
  const done = body.place_ids ? null : offset + rows.length;
  return json({
    checked: results.length,
    total: count,
    next_offset: done != null && count != null && done < count ? done : null,
    counts,
    // Everything that isn't a clear "open" match, for review.
    review: results.filter((r) => !(r.match === 'matched' && r.business_status === 'OPERATIONAL')),
  });
});
