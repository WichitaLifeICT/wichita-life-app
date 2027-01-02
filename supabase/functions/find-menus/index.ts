// Finds menu links for places to eat: reads each place's own website (its home page only), looks for the
// restaurant's own "Menu" link (same site, a PDF it posted, or its ordering page on a menu platform like Toast),
// checks the link opens, and saves it as places.menu_url (menu_source 'website'). Links an owner or staff set
// (menu_source 'owner' / 'staff') are never touched. Nothing from the pages is stored or returned except the link.
//
// Staff or cron only. Body:
//   { "offset": 0, "limit": 30 }   a page of places with a website, ordered by id (next_offset in the reply)
//   { "stale": true }              the 30 checked longest ago (or never); the daily job uses this
//   { "place_ids": ["..."] }       just these places

import { adminClient, cors, isCronRequest, json } from '../_shared/admin.ts';

const UA = 'Mozilla/5.0 (compatible; WichitaLifeApp/1.0; +https://wichitalifeict.com)';
const FOOD_KINDS = ['restaurant', 'fast_food', 'cafe', 'dessert', 'pub'];
// Social pages and delivery apps aren't the restaurant's own site.
const NOT_A_SITE = /(^|[./])(facebook|instagram|tiktok|twitter|x|yelp|doordash|ubereats|grubhub|postmates|seamless|linktr)\.(com|ee)(\/|$)/i;
// Menu and ordering platforms restaurants use for their own menus.
const MENU_HOSTS = /(^|\.)(toasttab\.com|popmenu\.com|menufy\.com|spoton\.com|order\.online|clover\.com|square\.site|squareup\.com|chownow\.com|beyondmenu\.com|bentobox\.com|getbento\.com|menusifu\.com|owner\.com|slicelife\.com|orderexperience\.net|hngr\.co|allhere\.co|singleplatform\.com)$/i;
// Where site builders keep uploaded files (a menu PDF).
const FILE_HOSTS = /(^|\.)(squarespace-cdn\.com|squarespace\.com|wixstatic\.com|filesusr\.com|amazonaws\.com|cloudfront\.net|godaddysites\.com|img1\.wsimg\.com|wsimg\.com|weebly\.com|webflow\.com|website-files\.com)$/i;

type Row = { id: string; name: string; website: string };
type Result = { id: string; name: string; menu_url: string | null; reason: string };

async function isStaff(req: Request) {
  const token = req.headers.get('Authorization')?.replace(/^Bearer\s+/i, '');
  if (!token) return false;
  const db = adminClient();
  const { data: user } = await db.auth.getUser(token);
  if (!user.user) return false;
  const { data } = await db.from('profiles').select('role').eq('id', user.user.id).maybeSingle();
  return data?.role === 'admin' || data?.role === 'moderator';
}

/** The site's own name: the host without www (so menu.example.com and example.com match). */
const baseHost = (h: string) => h.toLowerCase().replace(/^www\./, '');
const sameSite = (a: string, b: string) => {
  const x = baseHost(a);
  const y = baseHost(b);
  return x === y || x.endsWith(`.${y}`) || y.endsWith(`.${x}`);
};

async function readPage(url: string): Promise<{ html: string; url: string } | null> {
  const res = await fetch(url, { headers: { 'User-Agent': UA, Accept: 'text/html' }, redirect: 'follow', signal: AbortSignal.timeout(12_000) });
  if (!res.ok || !/html/i.test(res.headers.get('content-type') ?? '')) {
    await res.body?.cancel();
    return null;
  }
  // The first 1.5 MB is plenty for the navigation.
  const reader = res.body!.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  while (size < 1_500_000) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    size += value.length;
  }
  await reader.cancel().catch(() => {});
  const all = new Uint8Array(size);
  let at = 0;
  for (const c of chunks) {
    all.set(c.subarray(0, Math.min(c.length, size - at)), at);
    at += c.length;
    if (at >= size) break;
  }
  return { html: new TextDecoder().decode(all), url: res.url || url };
}

const decode = (s: string) =>
  s
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&#39;|&rsquo;|&apos;/g, "'")
    .replace(/\s+/g, ' ')
    .trim();

/** The best "Menu" link on the page, scored; null when there isn't a clear one. */
function bestMenuLink(html: string, pageUrl: string): string | null {
  const page = new URL(pageUrl);
  const found: { url: string; score: number }[] = [];
  const re = /<a\b([^>]*)>([\s\S]*?)<\/a>/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(html))) {
    const attrs = m[1];
    const href = attrs.match(/\bhref\s*=\s*(?:"([^"]*)"|'([^']*)')/i);
    const raw = (href?.[1] ?? href?.[2] ?? '').trim().replace(/&amp;/g, '&');
    if (!raw || raw.startsWith('#') || /^(javascript|mailto|tel|sms):/i.test(raw)) continue;
    let u: URL;
    try {
      u = new URL(raw, page);
    } catch {
      continue;
    }
    if (!/^https?:$/.test(u.protocol)) continue;
    // A jump to a spot on the same page isn't a menu page.
    u.hash = '';
    const text = decode(m[2]) || decode(attrs.match(/\baria-label\s*=\s*"([^"]*)"/i)?.[1] ?? '');
    let path = u.pathname.toLowerCase();
    try {
      path = decodeURIComponent(path);
    } catch {
      // A badly encoded link: use it as written.
    }
    const exact = /^(the |our |full |food |view |see |main |dinner |lunch |current )?menus?( ?[›»>→]| here)?$/i.test(text);
    const pathMenu = /(^|\/|-|_)(our-?)?menus?(\/|\.|-|_|$)/.test(path);
    // Only a link called just "Menu" (or "Our menu"…), or one whose address says menu: "Menus & Locations"
    // pointing at a locations page doesn't count.
    if (!exact && !pathMenu) continue;
    const here = new URL(page.href);
    here.hash = '';
    if (u.href.replace(/\/$/, '') === here.href.replace(/\/$/, '')) continue;
    // Never a catering, kids' or holiday menu, or a file uploaded years ago (likely out of date).
    if (/\b(catering|kids|holiday|valentines?|easter|thanksgiving|christmas|gift|party|parties|events?)\b/i.test(`${text} ${path}`)) continue;
    const year = Number(path.match(/\/uploads\/(\d{4})\//)?.[1] ?? 0);
    if (year && year < new Date().getFullYear() - 3) continue;
    const pdf = path.endsWith('.pdf');
    const own = sameSite(u.hostname, page.hostname);
    const platform = MENU_HOSTS.test(u.hostname);
    const file = pdf && FILE_HOSTS.test(u.hostname);
    if (!own && !platform && !file) continue;
    if (NOT_A_SITE.test(u.hostname)) continue;
    let score = 0;
    if (exact) score += 10;
    else if (/\bmenus?\b/i.test(text) && text.length <= 40) score += 6;
    if (pathMenu) score += 3;
    if (own) score += 1;
    // Side menus are a worse first pick than the main one.
    if (/\b(drinks?|wine|beer|cocktails?|bar|happy[ -]hour|desserts?|brunch)\b/i.test(`${text} ${path}`)) score -= 5;
    found.push({ url: u.href, score });
  }
  found.sort((a, b) => b.score - a.score);
  return found[0] && found[0].score >= 3 ? found[0].url : null;
}

/** The link opens (anything under 400 after redirects). Some sites refuse HEAD, so it's a short GET. */
async function opens(url: string) {
  try {
    const res = await fetch(url, { headers: { 'User-Agent': UA }, redirect: 'follow', signal: AbortSignal.timeout(10_000) });
    await res.body?.cancel();
    return res.status < 400;
  } catch {
    return false;
  }
}

async function check(r: Row): Promise<Result> {
  const out = (menu_url: string | null, reason: string): Result => ({ id: r.id, name: r.name, menu_url, reason });
  let site: URL;
  try {
    site = new URL(/^https?:\/\//i.test(r.website) ? r.website : `https://${r.website}`);
  } catch {
    return out(null, 'bad website');
  }
  if (NOT_A_SITE.test(site.hostname)) return out(null, 'social page');
  if (MENU_HOSTS.test(site.hostname)) return out(null, 'website is an ordering page');
  try {
    const page = await readPage(site.href);
    if (!page) return out(null, 'site did not open');
    const link = bestMenuLink(page.html, page.url);
    if (!link) return out(null, 'no menu link');
    if (!(await opens(link))) return out(null, 'menu link did not open');
    return out(link.length <= 500 ? link : null, link.length <= 500 ? 'found' : 'link too long');
  } catch (e) {
    return out(null, e instanceof Error && e.name === 'TimeoutError' ? 'timed out' : 'site error');
  }
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json({ error: 'Use POST' }, 405);
  if (!(await isCronRequest(req)) && !(await isStaff(req))) return json({ error: 'Forbidden' }, 403);

  const body = (await req.json().catch(() => ({}))) as { offset?: number; limit?: number; stale?: boolean; place_ids?: string[] };
  const limit = Math.min(Math.max(body.limit ?? 30, 1), 40);
  const offset = Math.max(body.offset ?? 0, 0);
  const db = adminClient();

  let q = db
    .from('places')
    .select('id, name, website')
    .in('status', ['active', 'listed'])
    .eq('directory_visible', true)
    .not('website', 'is', null)
    .in('kind', FOOD_KINDS)
    .or('menu_source.is.null,menu_source.eq.website');
  if (body.place_ids?.length) q = q.in('id', body.place_ids.slice(0, 40));
  else if (body.stale) q = q.order('menu_checked_at', { ascending: true, nullsFirst: true }).order('id').limit(limit);
  else q = q.order('id').range(offset, offset + limit - 1);
  const { data, error } = await q;
  if (error) return json({ error: error.message }, 500);
  const rows = ((data ?? []) as Row[]).filter((r) => !NOT_A_SITE.test(r.website));

  // A few sites at a time.
  const results: Result[] = [];
  for (let i = 0; i < rows.length; i += 6) results.push(...(await Promise.all(rows.slice(i, i + 6).map(check))));

  const now = new Date().toISOString();
  for (const r of results) {
    // Keep a link found earlier when the site just didn't answer this time.
    const keep = !r.menu_url && /did not open|timed out|site error/.test(r.reason);
    const patch = keep ? { menu_checked_at: now } : { menu_url: r.menu_url, menu_source: r.menu_url ? 'website' : null, menu_checked_at: now };
    await db.from('places').update(patch).eq('id', r.id).or('menu_source.is.null,menu_source.eq.website');
  }
  // Social-only listings count as checked too, so the daily job moves on.
  const skipped = ((data ?? []) as Row[]).filter((r) => NOT_A_SITE.test(r.website)).map((r) => r.id);
  if (skipped.length) await db.from('places').update({ menu_checked_at: now }).in('id', skipped);

  return json({
    checked: results.length,
    found: results.filter((r) => r.menu_url).length,
    next_offset: body.stale || body.place_ids ? null : (data ?? []).length === limit ? offset + limit : null,
    results: results.map((r) => ({ name: r.name, menu_url: r.menu_url, reason: r.reason })),
  });
});
