// Finds map pins for the addresses of events, weekly specials, activities and restaurants that don't
// have one yet (public.addresses_to_geocode), with the US Census geocoder (free, no key), and saves
// them in public.geocodes for the map (public.map_items). Runs each morning; also by hand.
// Pins outside the Wichita area are treated as not found.

import { adminClient, isCronRequest, json } from '../_shared/admin.ts';

const CENSUS = 'https://geocoding.geo.census.gov/geocoder/locations/onelineaddress';
// Generous box around Wichita and nearby towns (Hutchinson, El Dorado, Wellington…).
const AREA = { minLat: 37.0, maxLat: 38.3, minLng: -98.3, maxLng: -96.5 };

/** "Naftzger Park, 601 E Douglas Ave" → "601 E Douglas Ave, Wichita, KS": street first, with a city. */
function cleanAddress(address: string) {
  const parts = address.split(',').map((p) => p.trim()).filter(Boolean);
  const street = parts.findIndex((p) => /^\d/.test(p));
  const rest = (street > 0 ? parts.slice(street) : parts).join(', ');
  return /\b(KS|Kansas)\b/i.test(rest) ? rest : `${rest}, Wichita, KS`;
}

async function lookUp(address: string) {
  const url = `${CENSUS}?${new URLSearchParams({ address: cleanAddress(address), benchmark: 'Public_AR_Current', format: 'json' })}`;
  const res = await fetch(url, { signal: AbortSignal.timeout(20_000) });
  if (!res.ok) throw new Error(`Census: HTTP ${res.status}`);
  const body = (await res.json()) as {
    result?: { addressMatches?: { matchedAddress: string; coordinates: { x: number; y: number } }[] };
  };
  const m = body.result?.addressMatches?.[0];
  if (!m) return { lat: null, lng: null, matched: null };
  const { x: lng, y: lat } = m.coordinates;
  const inArea = lat >= AREA.minLat && lat <= AREA.maxLat && lng >= AREA.minLng && lng <= AREA.maxLng;
  return inArea ? { lat, lng, matched: m.matchedAddress } : { lat: null, lng: null, matched: `outside area: ${m.matchedAddress}` };
}

Deno.serve(async (req) => {
  if (!(await isCronRequest(req))) return json({ error: 'Forbidden' }, 403);
  const started = Date.now();
  const db = adminClient();
  const { data: todo, error } = await db.rpc('addresses_to_geocode', { max_rows: 150 });
  if (error) return json({ error: error.message }, 500);

  const queue = [...((todo ?? []) as { address_key: string; address: string }[])];
  let found = 0;
  let missed = 0;
  const failures: string[] = [];
  // A few at a time, and stop starting new ones before the function's time runs out.
  await Promise.all(
    Array.from({ length: 4 }, async () => {
      while (queue.length && Date.now() - started < 110_000) {
        const a = queue.shift()!;
        try {
          const pin = await lookUp(a.address);
          const { error: upErr } = await db
            .from('geocodes')
            .upsert({ address_key: a.address_key, address: a.address, ...pin, looked_up_at: new Date().toISOString() });
          if (upErr) throw upErr;
          if (pin.lat === null) missed++;
          else found++;
        } catch (e) {
          // Not saved, so it's tried again next run.
          failures.push(`${a.address}: ${String(e).slice(0, 120)}`);
        }
      }
    }),
  );
  return json({ looked_up: found + missed, found, missed, left: queue.length, failures: failures.slice(0, 10) });
});
