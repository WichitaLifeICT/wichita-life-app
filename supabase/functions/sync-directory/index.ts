// Shops, services, health care and things to do for the business directory, from OpenStreetMap, monthly.
// New ones go into public.places as kind 'business', status 'listed' (directory only: Explore, the map and search
// never show them). Known ones get fresh details; staff edits to the website are kept. Places that drop off the
// map are reported, not removed. Food comes from sync-places.
// Body {"dryRun": true} changes nothing and reports what would be added: counts by category, how many have an
// address, phone and website, chains, duplicates skipped, and the most common unmapped OpenStreetMap types.

import { adminClient, isCronRequest, json } from '../_shared/admin.ts';
import { DIRECTORY_QUERY, parseBusinesses } from '../_shared/directory-osm.ts';
import { OVERPASS_SERVERS, sameSpot } from '../_shared/places.ts';

async function overpass() {
  let last = '';
  for (const server of OVERPASS_SERVERS) {
    try {
      const res = await fetch(server, {
        method: 'POST',
        body: new URLSearchParams({ data: DIRECTORY_QUERY }),
        signal: AbortSignal.timeout(180_000),
      });
      if (res.ok) return await res.json();
      last = `${server}: HTTP ${res.status}`;
    } catch (e) {
      last = `${server}: ${(e as Error).message}`;
    }
  }
  throw new Error(`Overpass failed (${last})`);
}

Deno.serve(async (req) => {
  if (!(await isCronRequest(req))) return json({ error: 'Forbidden' }, 403);
  const { dryRun } = (await req.json().catch(() => ({}))) as { dryRun?: boolean };

  let parsed;
  try {
    parsed = parseBusinesses(await overpass());
  } catch (e) {
    return json({ error: (e as Error).message }, 502);
  }
  const { rows, unmapped, skipped } = parsed;
  if (rows.length < 300) return json({ error: `Only ${rows.length} businesses came back; not updating` }, 502);

  const db = adminClient();
  const [{ data: existing, error: readErr }, { data: cats, error: catErr }] = await Promise.all([
    db.from('places').select('id, osm_id, name, lat, lng, kind, source, website_fixed'),
    db.from('directory_categories').select('id, slug'),
  ]);
  if (readErr || catErr) return json({ error: (readErr ?? catErr)!.message }, 500);
  const catId = new Map((cats ?? []).map((c) => [c.slug, c.id]));
  const byOsm = new Map((existing ?? []).filter((r) => r.osm_id).map((r) => [r.osm_id, r]));

  // Chains: an OpenStreetMap brand, or the same name three or more times around town.
  const counts = new Map<string, number>();
  for (const r of rows) counts.set(r.name.toLowerCase(), (counts.get(r.name.toLowerCase()) ?? 0) + 1);

  // A business already on the list (a restaurant, or this one twice: its building and a point inside) is skipped.
  const spots = [...(existing ?? [])];
  let duplicates = 0;
  const fresh = [];
  for (const r of rows) {
    if (byOsm.has(r.osm_id)) continue;
    if (spots.some((s) => sameSpot(s, r))) { duplicates++; continue; }
    spots.push({ id: '', osm_id: r.osm_id, name: r.name, lat: r.lat, lng: r.lng, kind: 'business', source: 'osm', website_fixed: false });
    fresh.push(r);
  }
  const known = rows.filter((r) => byOsm.get(r.osm_id)?.kind === 'business' && byOsm.get(r.osm_id)?.source === 'osm');

  if (dryRun) {
    const byCategory: Record<string, { count: number; address: number; phone: number; website: number; chains: number; examples: string[] }> = {};
    for (const r of fresh) {
      const c = (byCategory[r.category] ??= { count: 0, address: 0, phone: 0, website: 0, chains: 0, examples: [] });
      c.count++;
      if (r.address) c.address++;
      if (r.phone) c.phone++;
      if (r.website) c.website++;
      if (r.branded || (counts.get(r.name.toLowerCase()) ?? 0) >= 3) c.chains++;
      if (c.examples.length < 4) c.examples.push(r.name);
    }
    return json({
      found: rows.length,
      new: fresh.length,
      alreadyListed: known.length,
      duplicatesSkipped: duplicates,
      otherTypesSkipped: skipped,
      withAddress: fresh.filter((r) => r.address).length,
      withPin: fresh.filter((r) => r.lat != null).length,
      withPhone: fresh.filter((r) => r.phone).length,
      withWebsite: fresh.filter((r) => r.website).length,
      byCategory,
      unmappedTop: [...unmapped.entries()].sort((a, b) => b[1] - a[1]).slice(0, 30),
    });
  }

  const now = new Date().toISOString();
  const inserts = fresh.map((r) => ({
    osm_id: r.osm_id,
    name: r.name,
    kind: 'business',
    status: 'listed',
    source: 'osm',
    cuisine: [],
    categories: [],
    address: r.address,
    lat: r.lat,
    lng: r.lng,
    website: r.website,
    phone: r.phone,
    opening_hours: r.opening_hours,
    brand: r.brand,
    chain: r.branded || (counts.get(r.name.toLowerCase()) ?? 0) >= 3,
    directory_category_id: catId.get(r.category) ?? null,
    synced_at: now,
  }));
  for (let i = 0; i < inserts.length; i += 500) {
    const { error } = await db.from('places').insert(inserts.slice(i, i + 500));
    if (error) return json({ error: error.message, at: i }, 500);
  }

  // Fresh details for businesses already listed from OpenStreetMap; a website staff fixed stays.
  let updated = 0;
  for (const r of known) {
    const current = byOsm.get(r.osm_id)!;
    const { error } = await db.from('places').update({
      name: r.name,
      address: r.address,
      lat: r.lat,
      lng: r.lng,
      phone: r.phone,
      opening_hours: r.opening_hours,
      brand: r.brand,
      ...(current.website_fixed ? {} : { website: r.website }),
      synced_at: now,
    }).eq('id', current.id);
    if (error) return json({ error: error.message }, 500);
    updated++;
  }

  const seen = new Set(rows.map((r) => r.osm_id));
  const gone = (existing ?? []).filter((r) => r.kind === 'business' && r.source === 'osm' && r.osm_id && !seen.has(r.osm_id)).length;
  return json({ found: rows.length, added: inserts.length, updated, duplicatesSkipped: duplicates, missing_from_map: gone });
});
