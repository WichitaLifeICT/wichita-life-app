// Finds map pins for the addresses of events, weekly specials, activities and restaurants that don't
// have one yet (public.addresses_to_geocode) and saves them in public.geocodes for the map
// (public.map_items). Runs each morning; also by hand.
// Street addresses go to the US Census geocoder (free, no key). (OpenStreetMap's Nominatim, for place
// names without a street, refuses requests from Supabase's servers, so it isn't used.)
// Pins outside the Wichita area are treated as not found.

import { adminClient, isCronRequest, json } from '../_shared/admin.ts';

const CENSUS = 'https://geocoding.geo.census.gov/geocoder/locations/onelineaddress';
// Generous box around Wichita and nearby towns (Hutchinson, El Dorado, Wellington…).
const AREA = { minLat: 37.0, maxLat: 38.3, minLng: -98.3, maxLng: -96.5 };

/**
 * A street address the Census geocoder reads: from the house number on, without suites, with a state.
 * "Student Wellness Center 2060 N Mid-Campus Dr, Wichita" → "2060 N Mid-Campus Dr, Wichita, KS";
 * "1821 E Madison Ave Ste 100, Derby" → "1821 E Madison Ave, Derby, KS". Null when there's no street.
 */
function streetAddress(address: string) {
  const at = address.search(/\b\d+\s+[A-Za-z]/);
  if (at < 0) return null;
  const parts = address
    .slice(at)
    .split(',')
    .map((p) => p.replace(/\s+(suite|ste\.?|unit|apt\.?|#)\s*[\w-]+\s*$/i, '').trim())
    .filter((p) => p && !/^(suite|ste\.?|unit|apt\.?|#)\s*[\w-]+$/i.test(p));
  const joined = parts.join(', ');
  if (/\b(KS|Kansas)\b/i.test(joined)) return joined;
  return parts.length > 1 ? `${joined}, KS` : `${joined}, Wichita, KS`;
}

const inArea = (lat: number, lng: number) => lat >= AREA.minLat && lat <= AREA.maxLat && lng >= AREA.minLng && lng <= AREA.maxLng;

async function lookUp(address: string) {
  const street = streetAddress(address);
  // A place name with no street ("OJ Watson Park, Wichita, KS") has nothing to look up; it's left off
  // the map unless a restaurant with the same name has a pin.
  return street ? await lookUpStreet(street) : { lat: null, lng: null, matched: 'no street address' };
}

async function lookUpStreet(street: string) {
  const url = `${CENSUS}?${new URLSearchParams({ address: street, benchmark: 'Public_AR_Current', format: 'json' })}`;
  const res = await fetch(url, { signal: AbortSignal.timeout(20_000) });
  if (!res.ok) throw new Error(`Census: HTTP ${res.status}`);
  const body = (await res.json()) as {
    result?: { addressMatches?: { matchedAddress: string; coordinates: { x: number; y: number } }[] };
  };
  const m = body.result?.addressMatches?.[0];
  if (!m) return { lat: null, lng: null, matched: null };
  const { x: lng, y: lat } = m.coordinates;
  return inArea(lat, lng) ? { lat, lng, matched: m.matchedAddress } : { lat: null, lng: null, matched: `outside area: ${m.matchedAddress}` };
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
