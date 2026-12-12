// Newsletter sign-up for visitors who aren't signed in: the email box on the holiday lights map. Takes an
// email and adds it to the Wichita Life newsletter on beehiiv (with the welcome email). Members use
// newsletter-subscribe instead, which uses their account's email.
// Against abuse: a hidden "website" field that only bots fill in, and 5 tries an hour per address
// (public.newsletter_signup_ok, which keeps a hash of the IP for a day). Someone who unsubscribed isn't
// signed back up by a form anyone could type their email into. Uses the BEEHIIV_API_KEY secret.
// Body: { email, source } → { ok: true, list: 'new' | 'already' | 'inactive' }.

import { adminClient, cors, json } from '../_shared/admin.ts';

const PUBLICATION_ID = Deno.env.get('BEEHIIV_PUBLICATION_ID') ?? 'pub_a063b428-f4ec-4b8a-acd8-865dbdea2ec5';
const SUBSCRIBED = ['active', 'validating'];
const EMAIL = /^[^\s@]{1,64}@[^\s@]+\.[^\s@]{2,}$/;

async function beehiiv(path: string, apiKey: string, init?: RequestInit) {
  return await fetch(`https://api.beehiiv.com/v2/publications/${PUBLICATION_ID}${path}`, {
    ...init,
    headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
  });
}

async function sha256(text: string) {
  const bytes = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)));
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json({ error: 'Use POST' }, 405);

  const apiKey = Deno.env.get('BEEHIIV_API_KEY');
  if (!apiKey) return json({ error: 'Newsletter signup is not set up yet' }, 500);

  const body = (await req.json().catch(() => ({}))) as { email?: unknown; source?: unknown; website?: unknown };
  // Only bots fill in the hidden field; tell them it worked.
  if (typeof body.website === 'string' && body.website.trim()) return json({ ok: true, list: 'new' });
  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
  if (email.length > 254 || !EMAIL.test(email)) return json({ error: 'That email doesn’t look right.' }, 400);
  const source = typeof body.source === 'string' && /^[a-z0-9-]{1,40}$/.test(body.source) ? body.source : 'web';

  const ip = (req.headers.get('x-forwarded-for') ?? '').split(',')[0].trim() || 'unknown';
  const { data: ok, error } = await adminClient().rpc('newsletter_signup_ok', { p_ip_hash: await sha256(`${PUBLICATION_ID}:${ip}`) });
  if (error) return json({ error: 'Couldn’t sign you up right now. Try again in a minute.' }, 500);
  if (!ok) return json({ error: 'Too many tries. Try again in a little while.' }, 429);

  // Already on the list?
  const found = await beehiiv(`/subscriptions/by_email/${encodeURIComponent(email)}`, apiKey);
  if (found.ok) {
    const status = ((await found.json()) as { data: { status: string } }).data.status;
    return json({ ok: true, list: SUBSCRIBED.includes(status) ? 'already' : 'inactive' });
  }
  if (found.status !== 404) return json({ error: 'Couldn’t sign you up right now. Try again in a minute.' }, 502);

  const created = await beehiiv('/subscriptions', apiKey, {
    method: 'POST',
    body: JSON.stringify({
      email,
      reactivate_existing: false,
      send_welcome_email: true,
      utm_source: source,
      utm_medium: 'web',
      utm_campaign: 'wichita-life-app',
    }),
  });
  if (!created.ok) return json({ error: 'Couldn’t sign you up right now. Try again in a minute.' }, 502);
  return json({ ok: true, list: 'new' });
});
