/**
 * Search engines, AI answer engines and link previews (iMessage, Facebook, Slack…) for the web app.
 *
 * The web app is a single page that draws itself with JavaScript, so on its own every link would show the
 * same empty "Wichita Life" page to anything that doesn't run JavaScript: most AI crawlers and every
 * link-preview bot. This runs on Netlify in front of each page and fills in, from the same database the
 * app reads:
 * - the page's own title, description, picture and canonical address (Open Graph and Twitter tags),
 * - structured data (schema.org JSON-LD) for guides, events and the site,
 * - the page's content as plain HTML inside #root, which the app replaces as soon as it starts,
 * - /sitemap.xml and /llms.txt (a plain-text map of the site for AI engines).
 * People and crawlers get the same content. Private pages (plans, friend links, account, staff tools) are
 * marked noindex. If anything here fails, the page is served unchanged.
 */

const SITE = 'https://app.wichitalifeict.com';
const SUPABASE_URL = 'https://rbxmzybuduluzpvtgfil.supabase.co';
// The public (publishable) key the app itself ships with; it can only read what members can read.
const SUPABASE_KEY = 'sb_publishable_s7hjBmulNZngD8loif06Rg_HiMGwTd7';
const DEFAULT_IMAGE = `${SITE}/press/app-banner-still.jpg`;
const BRAND = 'Wichita Life';
const TZ = 'America/Chicago';

type Context = { next: () => Promise<Response> };

export type Page = {
  title: string;
  description: string;
  image?: string | null;
  type?: 'website' | 'article';
  jsonLd?: Record<string, unknown>[];
  /** The page's content as HTML (already escaped). */
  body?: string;
  noindex?: boolean;
  /** Canonical address when it isn't this page's own (e.g. a newsletter story's original). */
  canonical?: string;
};

type GuideItem = { name: string; note?: string; address?: string; url?: string; link_label?: string };
type Guide = {
  slug: string;
  title: string;
  summary: string | null;
  image_url: string | null;
  published_at: string | null;
  updated_at: string | null;
  sections?: { title: string; intro?: string; items: GuideItem[] }[] | null;
};
type EventRow = {
  id: string;
  title: string;
  starts_at: string;
  ends_at: string | null;
  all_day: boolean | null;
  time_tbd: boolean | null;
  venue: string | null;
  address: string | null;
  price_text: string | null;
  url: string | null;
  image_url: string | null;
};
type Special = {
  id: string;
  title: string;
  venue: string;
  address: string | null;
  days: number[] | null;
  starts: string | null;
  ends: string | null;
  url: string | null;
};
type Story = { id: string; title: string; subtitle: string | null; url: string; thumbnail_url: string | null; published_at: string | null };
type DirCard = {
  slug: string;
  name: string;
  category: string | null;
  neighborhood: string | null;
  address: string | null;
  blurb: string | null;
  rating: number | null;
  reviews: number | null;
  locations: number | null;
};
type DirCategory = { slug: string; name: string; count: number; group: string | null; parent: string | null };
type DirHood = { slug: string; name: string; count: number; parent: string | null };
type DirHome = { total: number; categories: DirCategory[]; neighborhoods: DirHood[] };
type DirLocation = { slug: string; address: string | null; phone: string | null; neighborhood: string | null };
type DirBusiness = {
  slug: string;
  name: string;
  kind: string;
  food: boolean;
  menu_url?: string | null;
  category: string | null;
  category_slug: string | null;
  neighborhood: string | null;
  neighborhood_slug: string | null;
  address: string | null;
  phone: string | null;
  website: string | null;
  social: Record<string, string> | null;
  opening_hours: string | null;
  description: string | null;
  blurb: string | null;
  lat: number | null;
  lng: number | null;
  rating: number | null;
  reviews: number | null;
  price: number | null;
  cover: string | null;
  logo: string | null;
  opened_on: string | null;
  parent: { slug: string; name: string; locations: number } | null;
  location_list: DirLocation[] | null;
  also: { slug: string; name: string }[] | null;
  redirect?: string;
};
type Musician = {
  slug: string;
  name: string;
  genre: string | null;
  genre_group: string | null;
  hometown: string | null;
  description: string | null;
  links: Record<string, string> | null;
  next_show: { id: string; title: string; venue: string | null; starts_at: string; time_tbd: boolean; all_day: boolean } | null;
};

// ---------------------------------------------------------------------------------------------------
// Helpers

export function esc(s: unknown) {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/** JSON for a <script> tag: no "</script>" can close it early. */
function ldJson(o: unknown) {
  return JSON.stringify(o).replace(/</g, '\\u003c');
}

function clip(s: string, n = 160) {
  const t = s.replace(/\s+/g, ' ').trim();
  return t.length > n ? `${t.slice(0, n - 1).trimEnd()}…` : t;
}

async function rest<T>(query: string): Promise<T | null> {
  try {
    const res = await fetch(`${SUPABASE_URL}/rest/v1/${query}`, {
      headers: { apikey: SUPABASE_KEY, Accept: 'application/json' },
      signal: AbortSignal.timeout(2500),
    });
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  }
}

const dayFmt = new Intl.DateTimeFormat('en-US', { timeZone: TZ, weekday: 'short', month: 'short', day: 'numeric' });
const timeFmt = new Intl.DateTimeFormat('en-US', { timeZone: TZ, hour: 'numeric', minute: '2-digit' });

/** "Mon, Dec 8 · 7:00 PM" in Wichita time (no time for all-day or time-to-be-announced events). */
export function when(e: Pick<EventRow, 'starts_at' | 'all_day' | 'time_tbd'>) {
  const d = new Date(e.starts_at);
  return e.all_day || e.time_tbd ? dayFmt.format(d) : `${dayFmt.format(d)} · ${timeFmt.format(d)}`;
}

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

/** [1,2,3,4,5] → "Mon–Fri", [2,4] → "Tue, Thu", every day → "Daily". */
export function dayRange(days: number[]) {
  const d = [...new Set(days)].filter((n) => n >= 0 && n <= 6).sort((a, b) => a - b);
  if (d.length === 7) return 'Daily';
  const runs: number[][] = [];
  for (const n of d) {
    const last = runs[runs.length - 1];
    if (last && n === last[last.length - 1] + 1) last.push(n);
    else runs.push([n]);
  }
  return runs.map((r) => (r.length >= 3 ? `${DAYS[r[0]]}–${DAYS[r[r.length - 1]]}` : r.map((n) => DAYS[n]).join(', '))).join(', ');
}

/** The event's day in Wichita as YYYY-MM-DD. */
function wichitaDate(iso: string) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(iso));
}

/** A price worth showing ("$25", "Free"), not a lone "$". */
function price(p: string | null) {
  return p && /\d|free/i.test(p) ? p.trim() : null;
}
/** "19:00:00" (already Wichita time) → "7:00 PM". */
function clock(t: string | null) {
  if (!t) return '';
  const [h, m] = t.split(':').map(Number);
  return `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
}

const ORG = {
  '@type': 'Organization',
  name: BRAND,
  url: 'https://wichitalifeict.com',
  logo: `${SITE}/icons/icon-512.png`,
};

function linkList(items: { href: string; text: string; detail?: string }[]) {
  return `<ul>${items
    .map((i) => `<li><a href="${esc(i.href)}">${esc(i.text)}</a>${i.detail ? ` · ${esc(i.detail)}` : ''}</li>`)
    .join('')}</ul>`;
}

const NAV = `<nav><a href="/">${BRAND}</a> · <a href="/events">Events</a> · <a href="/guides">Local guides</a> · <a href="/near-me">Map</a></nav>`;

// ---------------------------------------------------------------------------------------------------
// Pages

/** Pages that shouldn't show up in search: personal, private-link or staff pages. */
const PRIVATE = /^\/(admin|account|auth-callback|sign-in|f\/|p\/|plans|report\/|add-to-plan|new-post|my-feedback|message\/|notifications|friends|hello|welcome|feedback|nominate|suggest-|search|my-spots)/;

const STATIC: Record<string, { title: string; description: string }> = {
  '/explore': {
    title: 'Explore Wichita: guides, places to eat and things to do',
    description: 'Local guides, places to eat, newsletter stories, Wichita Life shop picks and jobs in Wichita, Kansas.',
  },
  '/near-me': {
    title: 'Wichita map: places to eat, things to do, events and specials',
    description: 'A map of Wichita restaurants, things to do, tonight’s events, drink specials and holiday lights.',
  },
  '/jobs': { title: 'Jobs in Wichita, KS: the newest openings', description: 'The newest job openings in Wichita, Kansas, from the Wichita Life Job Board.' },
  '/play': { title: 'Wichita Life giveaways and games', description: 'Enter Wichita Life giveaways and play free Wichita games.' },
  '/meet': { title: 'Meet people in Wichita', description: 'Wichita clubs, groups and meetups, and a local board to talk with other Wichitans.' },
  '/shop': { title: 'Wichita Life shop', description: 'Wichita cityscape puzzles and Wichita Life merch.' },
  '/get': { title: 'Get the free Wichita Life app', description: 'Wichita events, deals, giveaways and games in one free app for iPhone and Android.' },
  '/support': { title: 'Wichita Life app support', description: 'Help with the Wichita Life app.' },
  '/privacy': { title: 'Wichita Life privacy policy', description: 'How the Wichita Life app handles your information.' },
  '/terms': { title: 'Wichita Life terms of use', description: 'Terms of use for the Wichita Life app.' },
  '/giveaway-rules': { title: 'Wichita Life giveaway rules', description: 'Official rules for Wichita Life giveaways.' },
};

const GUIDE_LIST = 'guides?select=slug,title,summary,image_url,published_at,updated_at&source=eq.app&active=eq.true&archived=eq.false&order=position';

function upcoming(days: number, limit: number) {
  const now = new Date();
  const until = new Date(now.getTime() + days * 86_400_000);
  return `events?select=id,title,starts_at,all_day,time_tbd,venue&hidden=eq.false&and=(starts_at.gte.${now.toISOString()},starts_at.lt.${until.toISOString()})&order=starts_at&limit=${limit}`;
}

async function homePage(): Promise<Page> {
  const [guides, events] = await Promise.all([rest<Guide[]>(GUIDE_LIST), rest<EventRow[]>(upcoming(7, 15))]);
  const body = [
    NAV,
    `<h1>${BRAND}: things to do in Wichita, Kansas</h1>`,
    '<p>Events, weekly specials, places to eat, local guides, giveaways and games for Wichita, in one free app.</p>',
    events?.length ? `<h2>Coming up in Wichita</h2>${linkList(events.map((e) => ({ href: `/event/${e.id}`, text: e.title, detail: [when(e), e.venue].filter(Boolean).join(' · ') })))}<p><a href="/events">All events</a></p>` : '',
    guides?.length ? `<h2>Local guides</h2>${linkList(guides.map((g) => ({ href: `/guide/${g.slug}`, text: g.title })))}` : '',
  ].join('');
  return {
    title: `${BRAND}: things to do in Wichita, Kansas`,
    description: 'Wichita events, weekly specials, places to eat, local guides, giveaways and games, in one free app.',
    jsonLd: [
      { '@context': 'https://schema.org', '@type': 'WebSite', name: BRAND, url: `${SITE}/`, publisher: ORG },
      { '@context': 'https://schema.org', ...ORG },
    ],
    body,
  };
}

async function eventsPage(): Promise<Page> {
  const events = await rest<EventRow[]>(upcoming(7, 80));
  return {
    title: `Things to do in Wichita this week | ${BRAND}`,
    description: 'Concerts, shows, sports, festivals and more in Wichita, Kansas, this week.',
    body: [
      NAV,
      '<h1>Things to do in Wichita this week</h1>',
      events?.length ? linkList(events.map((e) => ({ href: `/event/${e.id}`, text: e.title, detail: [when(e), e.venue].filter(Boolean).join(' · ') }))) : '',
    ].join(''),
    jsonLd: events?.length
      ? [
          {
            '@context': 'https://schema.org',
            '@type': 'ItemList',
            name: 'Things to do in Wichita this week',
            itemListElement: events.map((e, i) => ({ '@type': 'ListItem', position: i + 1, url: `${SITE}/event/${e.id}`, name: e.title })),
          },
        ]
      : undefined,
  };
}

async function guidesPage(): Promise<Page> {
  const guides = await rest<Guide[]>(GUIDE_LIST);
  return {
    title: `Wichita local guides | ${BRAND}`,
    description: 'Where to eat, play and shop in Wichita, Kansas: local guides from Wichita Life, checked and kept up to date.',
    body: [
      NAV,
      '<h1>Wichita local guides</h1>',
      guides?.length ? linkList(guides.map((g) => ({ href: `/guide/${g.slug}`, text: g.title, detail: g.summary ?? undefined }))) : '',
    ].join(''),
    jsonLd: guides?.length
      ? [
          {
            '@context': 'https://schema.org',
            '@type': 'CollectionPage',
            name: 'Wichita local guides',
            url: `${SITE}/guides`,
            publisher: ORG,
            mainEntity: {
              '@type': 'ItemList',
              itemListElement: guides.map((g, i) => ({ '@type': 'ListItem', position: i + 1, url: `${SITE}/guide/${g.slug}`, name: g.title })),
            },
          },
        ]
      : undefined,
  };
}

export function guidePage(g: Guide): Page {
  const sections = g.sections ?? [];
  const places = sections.flatMap((s) => s.items).filter((i) => i.address || i.url);
  const body = [
    NAV,
    `<article><h1>${esc(g.title)}</h1>`,
    g.summary ? `<p>${esc(g.summary)}</p>` : '',
    g.updated_at ? `<p><small>Updated ${esc(dayFmt.format(new Date(g.updated_at)))}, ${new Date(g.updated_at).getFullYear()}</small></p>` : '',
    ...sections.map(
      (s) =>
        `<section><h2>${esc(s.title)}</h2>${s.intro ? `<p>${esc(s.intro)}</p>` : ''}<ul>${s.items
          .map(
            (i) =>
              `<li><strong>${esc(i.name)}</strong>${i.note ? `: ${esc(i.note)}` : ''}${i.address ? `<br>${esc(i.address)}` : ''}${
                i.url ? `<br><a href="${esc(i.url)}" rel="noopener">${esc(i.link_label ?? 'Website')}</a>` : ''
              }</li>`,
          )
          .join('')}</ul></section>`,
    ),
    '</article>',
    '<p><a href="/guides">More Wichita guides</a></p>',
  ].join('');
  const url = `${SITE}/guide/${g.slug}`;
  return {
    title: `${g.title}${/wichita/i.test(g.title) ? '' : ' in Wichita'} | ${BRAND}`,
    description: clip(g.summary ?? g.title),
    image: g.image_url,
    type: 'article',
    body,
    jsonLd: [
      {
        '@context': 'https://schema.org',
        '@type': 'Article',
        headline: g.title,
        description: g.summary ?? undefined,
        image: g.image_url ? [g.image_url] : undefined,
        datePublished: g.published_at ?? undefined,
        dateModified: g.updated_at ?? undefined,
        url,
        mainEntityOfPage: url,
        author: ORG,
        publisher: ORG,
        about: { '@type': 'City', name: 'Wichita', containedInPlace: { '@type': 'State', name: 'Kansas' } },
        ...(places.length
          ? {
              mainEntity: {
                '@type': 'ItemList',
                itemListElement: places.map((i, n) => ({
                  '@type': 'ListItem',
                  position: n + 1,
                  item: { '@type': 'Place', name: i.name, description: i.note, address: i.address, url: i.url },
                })),
              },
            }
          : {}),
      },
      {
        '@context': 'https://schema.org',
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: BRAND, item: `${SITE}/` },
          { '@type': 'ListItem', position: 2, name: 'Local guides', item: `${SITE}/guides` },
          { '@type': 'ListItem', position: 3, name: g.title, item: url },
        ],
      },
    ],
  };
}

/** A venue or address that's just the city, the state or a placeholder ("All over Wichita"). */
const VAGUE_PLACE = /^(|wichita|west wichita|east wichita|kansas|ks|wichita,? (ks|kansas)|all over wichita|delano|old town|downtown( wichita)?|various( locations)?|tbd|tba)$/i;

/** "330 S Greenwich Rd, Wichita, KS 67207" → a schema.org PostalAddress (Wichita, KS when it can't tell). */
export function postalAddress(address: string | null) {
  const m = address?.match(/^(.*?),\s*([^,]+?),\s*(?:KS|Kansas)\.?(?:\s+(\d{5}))?/i);
  const street = m ? m[1] : address && /^\d/.test(address) ? address.split(',')[0] : null;
  return {
    '@type': 'PostalAddress',
    ...(street ? { streetAddress: street.trim() } : {}),
    addressLocality: m ? m[2].trim() : 'Wichita',
    addressRegion: 'KS',
    ...(m?.[3] ? { postalCode: m[3] } : {}),
    addressCountry: 'US',
  };
}

/**
 * Where an event is, for Google. Event results need a location, so every event gets one: its venue and
 * address, or Wichita itself when the listing doesn't say (Search Console flagged "Missing field location").
 */
export function eventLocation(e: Pick<EventRow, 'venue' | 'address'>) {
  const venue = e.venue && !VAGUE_PLACE.test(e.venue.trim()) ? e.venue.trim() : null;
  const address = e.address && !VAGUE_PLACE.test(e.address.trim()) ? e.address.trim() : null;
  return { '@type': 'Place', name: venue ?? address ?? 'Wichita, Kansas', address: postalAddress(address) };
}

export function eventPage(e: EventRow, acts: Musician[] = []): Page {
  const at = [e.venue, e.address].filter(Boolean).join(', ');
  const line = [when(e), e.venue].filter(Boolean).join(' at ');
  const timed = !(e.all_day || e.time_tbd);
  const cost = price(e.price_text);
  return {
    title: `${e.title} · ${e.venue ? `${e.venue}, ` : ''}Wichita · ${dayFmt.format(new Date(e.starts_at))} | ${BRAND}`,
    description: clip(`${line} in Wichita, Kansas.${cost ? ` ${cost}.` : ''}`),
    image: e.image_url,
    body: [
      NAV,
      `<article><h1>${esc(e.title)}</h1>`,
      `<p>${esc(when(e))}${at ? `<br>${esc(at)}` : ''}${cost ? `<br>${esc(cost)}` : ''}</p>`,
      e.url ? `<p><a href="${esc(e.url)}" rel="noopener">Event details and tickets</a></p>` : '',
      acts.length
        ? `<h2>Local ${acts.length === 1 ? 'act' : 'acts'}</h2>${linkList(acts.map((m) => ({ href: `/musicians/${m.slug}`, text: m.name, detail: about(m) })))}`
        : '',
      '</article><p><a href="/events">More things to do in Wichita</a></p>',
    ].join(''),
    jsonLd: [
      {
        '@context': 'https://schema.org',
        '@type': 'Event',
        name: e.title,
        startDate: timed ? e.starts_at : wichitaDate(e.starts_at),
        endDate: e.ends_at && timed ? e.ends_at : undefined,
        eventStatus: 'https://schema.org/EventScheduled',
        eventAttendanceMode: 'https://schema.org/OfflineEventAttendanceMode',
        location: eventLocation(e),
        image: e.image_url ? [e.image_url] : undefined,
        url: `${SITE}/event/${e.id}`,
        sameAs: e.url ?? undefined,
        performer: acts.length ? acts.map((m) => ({ '@type': 'MusicGroup', name: m.name, url: `${SITE}/musicians/${m.slug}` })) : undefined,
      },
    ],
  };
}

function specialPage(s: Special): Page {
  const hours = [clock(s.starts), clock(s.ends)].filter(Boolean).join('–');
  const line = [dayRange(s.days ?? []), hours].filter(Boolean).join(', ');
  return {
    title: `${s.title} at ${s.venue}, Wichita | ${BRAND}`,
    description: clip(`${s.title} at ${s.venue} in Wichita${line ? `, ${line}` : ''}.`),
    body: [
      NAV,
      `<article><h1>${esc(s.title)}</h1><p>${esc(s.venue)}${s.address ? `<br>${esc(s.address)}` : ''}${line ? `<br>${esc(line)}` : ''}</p>`,
      s.url ? `<p><a href="${esc(s.url)}" rel="noopener">Venue page</a></p>` : '',
      '</article>',
    ].join(''),
  };
}

function storyPage(p: Story): Page {
  return {
    title: `${p.title} | ${BRAND}`,
    description: clip(p.subtitle ?? p.title),
    image: p.thumbnail_url,
    type: 'article',
    // The newsletter's own page is the original.
    canonical: p.url,
    body: `${NAV}<article><h1>${esc(p.title)}</h1>${p.subtitle ? `<p>${esc(p.subtitle)}</p>` : ''}<p><a href="${esc(p.url)}">Read it in the newsletter</a></p></article>`,
  };
}

// Local musicians: the list, and one page per act (people search for a band by name).
const LINK_LABELS: Record<string, string> = {
  website: 'Website',
  instagram: 'Instagram',
  facebook: 'Facebook',
  tiktok: 'TikTok',
  youtube: 'YouTube',
  spotify: 'Spotify',
  apple_music: 'Apple Music',
  bandcamp: 'Bandcamp',
  soundcloud: 'SoundCloud',
  other: 'Booking page',
};
const GENRE_ORDER = ['Rock', 'Country', 'Party & covers', 'Singer-songwriter', 'Jazz & blues', 'Soul & funk', 'Folk & Americana', 'Hip-hop', 'Metal & punk', 'Indie & pop', 'Electronic', 'Other'];

/** Approved acts only: the publishable key can't see drafts. */
async function musicians() {
  return (await rest<{ items: Musician[] }>('rpc/local_musicians'))?.items ?? null;
}

const about = (m: Musician) => [m.genre, m.hometown ? `from ${m.hometown}` : null].filter(Boolean).join(' ');

function musicianLd(m: Musician) {
  return {
    '@type': 'MusicGroup',
    name: m.name,
    genre: m.genre ?? undefined,
    description: m.description ?? undefined,
    url: `${SITE}/musicians/${m.slug}`,
    foundingLocation: { '@type': 'Place', name: `${m.hometown ?? 'Wichita'}, Kansas` },
    sameAs: Object.values(m.links ?? {}).filter(Boolean),
  };
}

export function musiciansPage(items: Musician[]): Page {
  const groups = GENRE_ORDER.map((g) => ({ g, acts: items.filter((m) => (m.genre_group ?? 'Other') === g) })).filter((x) => x.acts.length);
  return {
    title: `Wichita local musicians and bands | ${BRAND}`,
    description: clip(`${items.length} Wichita-area bands and artists: rock, country, jazz, hip-hop and more, with their socials, music and next show in Wichita, Kansas.`),
    body: [
      NAV,
      '<h1>Wichita local musicians</h1>',
      `<p>${items.length} Wichita-area bands and artists, with what they play, where to follow them and when they're playing next.</p>`,
      ...groups.map(
        ({ g, acts }) =>
          `<h2>${esc(g)}</h2>${linkList(acts.map((m) => ({ href: `/musicians/${m.slug}`, text: m.name, detail: [about(m), m.description].filter(Boolean).join('. ') })))}`,
      ),
      '<p><a href="/events">Live music and things to do in Wichita this week</a></p>',
    ].join(''),
    jsonLd: [
      {
        '@context': 'https://schema.org',
        '@type': 'ItemList',
        name: 'Wichita local musicians',
        url: `${SITE}/musicians`,
        numberOfItems: items.length,
        itemListElement: items.map((m, i) => ({ '@type': 'ListItem', position: i + 1, url: `${SITE}/musicians/${m.slug}`, name: m.name })),
      },
    ],
  };
}

export function musicianPage(m: Musician): Page {
  const show = m.next_show;
  const links = Object.entries(m.links ?? {}).filter(([, url]) => url);
  const kind = m.genre ? m.genre.toLowerCase() : 'music';
  return {
    title: `${m.name}: ${m.genre ?? 'Local music'} from ${m.hometown ?? 'Wichita'} | ${BRAND}`,
    description: clip(
      `${m.description ?? `${m.name}, ${kind} from ${m.hometown ?? 'Wichita'}, Kansas.`}${show ? ` Next show: ${when(show)}${show.venue ? ` at ${show.venue}` : ''}.` : ''}`,
    ),
    body: [
      NAV,
      `<article><h1>${esc(m.name)}</h1>`,
      about(m) ? `<p>${esc(about(m))}${/kansas/i.test(m.hometown ?? '') ? '' : ', Kansas'}</p>` : '',
      m.description ? `<p>${esc(m.description)}</p>` : '',
      show
        ? `<h2>Next show</h2><p><a href="/event/${esc(show.id)}">${esc(show.title)}</a><br>${esc(when(show))}${show.venue ? ` · ${esc(show.venue)}` : ''}</p>`
        : '',
      links.length
        ? `<h2>Follow and listen</h2><ul>${links.map(([k, url]) => `<li><a href="${esc(url)}" rel="noopener">${esc(LINK_LABELS[k] ?? 'Link')}</a></li>`).join('')}</ul>`
        : '',
      '</article><p><a href="/musicians">More Wichita local musicians</a></p>',
    ].join(''),
    jsonLd: [
      {
        '@context': 'https://schema.org',
        ...musicianLd(m),
        event: show
          ? {
              '@type': 'MusicEvent',
              name: show.title,
              startDate: show.all_day || show.time_tbd ? wichitaDate(show.starts_at) : show.starts_at,
              location: eventLocation({ venue: show.venue, address: null }),
              url: `${SITE}/event/${show.id}`,
            }
          : undefined,
      },
    ],
  };
}

// Business directory (open to search once it's live; before that the database returns nothing and these pages are
// marked noindex).
const DIR_NAV = `${NAV.replace('</nav>', '')} · <a href="/directory">Wichita Business Directory</a></nav>`;

async function dirHome() {
  return rest<DirHome>('rpc/directory_home');
}

/** "Mo-Fr 10:00-16:00; Sa-Su closed" → ["Mo-Fr 10:00-16:00"] for schema.org (only the plain day-and-time parts). */
function openingHoursSpec(h: string | null) {
  if (!h) return undefined;
  const parts = h.split(';').map((x) => x.trim()).filter((x) => /^(Mo|Tu|We|Th|Fr|Sa|Su)(-(Mo|Tu|We|Th|Fr|Sa|Su))?(,(Mo|Tu|We|Th|Fr|Sa|Su)(-(Mo|Tu|We|Th|Fr|Sa|Su))?)* \d\d:\d\d-\d\d:\d\d$/.test(x));
  return parts.length ? parts : undefined;
}

const cardDetail = (b: DirCard) =>
  [b.category, b.neighborhood, b.locations && b.locations > 1 ? `${b.locations} locations` : b.address].filter(Boolean).join(' · ');

export function directoryHomePage(h: DirHome): Page {
  const groups = [...new Set(h.categories.map((c) => c.group ?? 'More'))];
  const hoods = h.neighborhoods.filter((n) => n.count > 0);
  return {
    title: `Wichita Business Directory: ${h.total.toLocaleString('en-US')} local businesses | ${BRAND}`,
    description: clip(`The Wichita Business Directory: ${h.total.toLocaleString('en-US')} local businesses in Wichita, KS by category and neighborhood, from restaurants and bars to dentists, salons and plumbers, with addresses, hours, phone numbers and member reviews.`),
    body: [
      DIR_NAV,
      '<h1>Wichita Business Directory</h1>',
      `<p>${esc(h.total.toLocaleString('en-US'))} Wichita, Kansas businesses by category and neighborhood, with addresses, hours, phone numbers and websites.</p>`,
      ...groups.map((g) => {
        const cats = h.categories.filter((c) => (c.group ?? 'More') === g && c.count > 0);
        return cats.length ? `<h2>${esc(g)}</h2>${linkList(cats.map((c) => ({ href: `/directory/category/${c.slug}`, text: c.name, detail: `${c.count}` })))}` : '';
      }),
      hoods.length ? `<h2>By neighborhood</h2>${linkList(hoods.map((n) => ({ href: `/directory/neighborhood/${n.slug}`, text: n.name, detail: `${n.count}` })))}` : '',
    ].join(''),
    jsonLd: [
      {
        '@context': 'https://schema.org',
        '@type': 'CollectionPage',
        name: 'Wichita Business Directory',
        description: `${h.total} local businesses in Wichita, Kansas by category and neighborhood.`,
        url: `${SITE}/directory`,
        about: { '@type': 'City', name: 'Wichita', containedInPlace: { '@type': 'State', name: 'Kansas' } },
        publisher: ORG,
      },
    ],
  };
}

export function directoryListPage(kind: 'category' | 'neighborhood', name: string, slug: string, items: DirCard[], total: number, related: { href: string; text: string }[]): Page {
  const where = kind === 'category' ? `${name} in Wichita, KS` : `${name} businesses in Wichita, KS`;
  const url = `${SITE}/directory/${kind}/${slug}`;
  return {
    title: `${where} (${total}) | ${BRAND}`,
    description: clip(
      kind === 'category'
        ? `${name} in Wichita, Kansas: ${total} ${total === 1 ? 'place' : 'places'} with addresses, hours, phone numbers and websites, including ${items.slice(0, 4).map((b) => b.name).join(', ')}.`
        : `${total} restaurants, shops and services in ${name}, Wichita, Kansas: ${items.slice(0, 5).map((b) => b.name).join(', ')} and more.`,
    ),
    body: [
      DIR_NAV,
      `<h1>${esc(where)}</h1>`,
      `<p>${esc(total)} ${total === 1 ? 'business' : 'businesses'}${items.length < total ? `, the first ${items.length} here` : ''}.</p>`,
      linkList(items.map((b) => ({ href: `/biz/${b.slug}`, text: b.name, detail: cardDetail(b) }))),
      related.length ? `<h2>${kind === 'category' ? 'More in this category' : 'Nearby'}</h2>${linkList(related)}` : '',
    ].join(''),
    jsonLd: [
      {
        '@context': 'https://schema.org',
        '@type': 'ItemList',
        name: where,
        url,
        numberOfItems: total,
        itemListElement: items.map((b, i) => ({ '@type': 'ListItem', position: i + 1, url: `${SITE}/biz/${b.slug}`, name: b.name })),
      },
      {
        '@context': 'https://schema.org',
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: BRAND, item: `${SITE}/` },
          { '@type': 'ListItem', position: 2, name: 'Wichita Business Directory', item: `${SITE}/directory` },
          { '@type': 'ListItem', position: 3, name, item: url },
        ],
      },
    ],
  };
}

/** "East Wichita" and "Wichita" need no second "Wichita"; anywhere else gets ", Wichita, KS". */
const place = (hood: string | null | undefined) => (hood && !/wichita/i.test(hood) ? `${hood}, Wichita, KS` : 'Wichita, KS');

/** A business page's title, in the words people search: "Love Dentistry in Wichita, KS: hours, phone & address". */
export function bizTitle(b: Pick<DirBusiness, 'name' | 'neighborhood' | 'address' | 'location_list' | 'parent'>) {
  const n = b.location_list?.length ?? 0;
  if (n > 1) return `${b.name} in Wichita, KS: ${n} locations, hours & phone`;
  // One location of several: which one, by its street.
  if (b.parent && b.address) return `${b.name}, ${b.address.split(',')[0]}, Wichita, KS: hours & phone`;
  return `${b.name} in ${place(b.neighborhood)}: hours, phone & address`;
}

export function businessPage(b: DirBusiness): Page {
  const url = `${SITE}/biz/${b.slug}`;
  const what = [b.category, b.neighborhood ? `in ${b.neighborhood}` : 'in Wichita'].filter(Boolean).join(' ');
  const about = b.description || b.blurb;
  const locs = (b.location_list ?? []).filter((l) => l.slug !== b.slug || b.location_list!.length > 1);
  const rated = b.rating && b.reviews ? `${Number(b.rating).toFixed(1)} out of 5 from ${b.reviews} member ${b.reviews === 1 ? 'review' : 'reviews'}` : null;
  const sameAs = [b.website, ...Object.values(b.social ?? {})].filter((x): x is string => !!x && /^https?:\/\//.test(x));
  const facts = [
    b.address ? `<li>Address: ${esc(b.address)}</li>` : '',
    b.phone ? `<li>Phone: ${esc(b.phone)}</li>` : '',
    b.opening_hours ? `<li>Hours: ${esc(b.opening_hours)}</li>` : '',
    b.website ? `<li><a href="${esc(b.website)}" rel="noopener">Website</a></li>` : '',
    b.menu_url ? `<li><a href="${esc(b.menu_url)}" rel="noopener">Menu</a></li>` : '',
    rated ? `<li>Rating: ${esc(rated)}</li>` : '',
  ].join('');
  return {
    title: `${bizTitle(b)} | ${BRAND}`,
    description: clip(
      [
        about || `${b.name}: ${(b.category ?? 'local business').toLowerCase()} in ${place(b.neighborhood)}.`,
        locs.length > 1 ? `${locs.length} locations in Wichita.` : b.address ? `${b.address}.` : '',
        b.phone ? `${b.phone}.` : '',
        rated ? `Rated ${rated}.` : '',
        b.menu_url ? 'Menu, hours, phone, website and directions.' : 'Hours, phone, website and directions.',
      ]
        .filter(Boolean)
        .join(' '),
    ),
    image: b.cover || b.logo,
    body: [
      DIR_NAV,
      `<article><h1>${esc(b.name)}</h1>`,
      what ? `<p>${esc(what)}${b.neighborhood ? ', Wichita, Kansas' : ', Kansas'}</p>` : '',
      b.parent ? `<p>One of ${esc(b.parent.locations)} locations of <a href="/biz/${esc(b.parent.slug)}">${esc(b.parent.name)}</a>.</p>` : '',
      about ? `<p>${esc(about)}</p>` : '',
      facts ? `<ul>${facts}</ul>` : '',
      locs.length > 1
        ? `<h2>Locations</h2>${linkList(locs.map((l) => ({ href: `/biz/${l.slug}`, text: l.neighborhood ?? l.address ?? b.name, detail: [l.address, l.phone].filter(Boolean).join(' · ') })))}`
        : '',
      '</article>',
      [
        b.category_slug ? `<a href="/directory/category/${esc(b.category_slug)}">More ${esc(b.category ?? 'businesses')} in Wichita</a>` : '',
        b.neighborhood_slug ? `<a href="/directory/neighborhood/${esc(b.neighborhood_slug)}">More in ${esc(b.neighborhood)}</a>` : '',
      ].filter(Boolean).map((a) => `<p>${a}</p>`).join(''),
    ].join(''),
    jsonLd: [
      {
        '@context': 'https://schema.org',
        '@type': b.food ? 'Restaurant' : 'LocalBusiness',
        name: b.name,
        url,
        description: about ?? undefined,
        image: b.cover || b.logo || undefined,
        address: b.address ? postalAddress(b.address) : undefined,
        geo: b.lat && b.lng ? { '@type': 'GeoCoordinates', latitude: b.lat, longitude: b.lng } : undefined,
        telephone: b.phone ?? undefined,
        hasMenu: b.food && b.menu_url ? b.menu_url : undefined,
        openingHours: openingHoursSpec(b.opening_hours),
        sameAs: sameAs.length ? sameAs : undefined,
        aggregateRating: b.rating && b.reviews ? { '@type': 'AggregateRating', ratingValue: Number(b.rating).toFixed(1), reviewCount: b.reviews, bestRating: 5, worstRating: 1 } : undefined,
        parentOrganization: b.parent ? { '@type': 'Organization', name: b.parent.name, url: `${SITE}/biz/${b.parent.slug}` } : undefined,
      },
      {
        '@context': 'https://schema.org',
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: BRAND, item: `${SITE}/` },
          { '@type': 'ListItem', position: 2, name: 'Wichita Business Directory', item: `${SITE}/directory` },
          ...(b.category_slug ? [{ '@type': 'ListItem', position: 3, name: b.category ?? 'Category', item: `${SITE}/directory/category/${b.category_slug}` }] : []),
          { '@type': 'ListItem', position: b.category_slug ? 4 : 3, name: b.name, item: url },
        ],
      },
    ],
  };
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SLUG = /^[a-z0-9-]{1,80}$/;

export async function pageFor(path: string): Promise<Page | null> {
  const page = await findPage(path);
  // A guide, event, special or story that doesn't exist (or was taken down): keep it out of search.
  if (!page && /^\/(guide|event|special|story|musicians|biz|directory)(\/|$)/.test(path)) return { title: BRAND, description: BRAND, noindex: true };
  return page;
}

async function findPage(path: string): Promise<Page | null> {
  if (PRIVATE.test(path)) return { title: BRAND, description: 'Wichita Life', noindex: true };
  if (path === '/' || path === '') return homePage();
  if (path === '/events') return eventsPage();
  if (path === '/guides') return guidesPage();
  if (path === '/musicians' || path === '/musicians/') {
    const items = await musicians();
    return items?.length ? musiciansPage(items) : null;
  }
  const act = path.match(/^\/musicians\/([^/]+)\/?$/)?.[1];
  if (act && SLUG.test(act)) {
    const m = (await musicians())?.find((x) => x.slug === act);
    return m ? musicianPage(m) : null;
  }
  if (path === '/directory' || path === '/directory/') {
    const h = await dirHome();
    return h ? directoryHomePage(h) : null;
  }
  const [, dirKind, dirSlug] = path.match(/^\/directory\/(category|neighborhood)\/([^/]+)\/?$/) ?? [];
  if (dirKind && SLUG.test(dirSlug)) {
    const param = dirKind === 'category' ? 'p_category' : 'p_neighborhood';
    const [h, list] = await Promise.all([dirHome(), rest<{ items: DirCard[]; total: number }>(`rpc/directory_list?${param}=${dirSlug}&p_limit=200`)]);
    if (!h || !list?.items.length) return null;
    if (dirKind === 'category') {
      const c = h.categories.find((x) => x.slug === dirSlug);
      if (!c) return null;
      const related = h.categories
        .filter((x) => x.slug !== c.slug && x.count > 0 && (x.parent === c.slug || (c.parent && (x.slug === c.parent || x.parent === c.parent))))
        .map((x) => ({ href: `/directory/category/${x.slug}`, text: x.name }));
      return directoryListPage('category', c.name, c.slug, list.items, list.total, related);
    }
    const n = h.neighborhoods.find((x) => x.slug === dirSlug);
    if (!n) return null;
    const related = h.neighborhoods
      .filter((x) => x.slug !== n.slug && x.count > 0 && (x.parent === n.slug || x.slug === n.parent))
      .map((x) => ({ href: `/directory/neighborhood/${x.slug}`, text: x.name }));
    return directoryListPage('neighborhood', n.name, n.slug, list.items, list.total, related);
  }
  const bizSlug = path.match(/^\/biz\/([^/]+)\/?$/)?.[1];
  if (bizSlug && SLUG.test(bizSlug)) {
    const b = await rest<DirBusiness | null>(`rpc/directory_business?p_slug=${bizSlug}`);
    if (!b) return null;
    // A second copy of a place: point search at the listed one.
    if (b.redirect) return { title: BRAND, description: BRAND, noindex: true, canonical: `${SITE}/biz/${b.redirect}` };
    return businessPage(b);
  }
  if (STATIC[path]) return { ...STATIC[path], title: `${STATIC[path].title} | ${BRAND}`, body: `${NAV}<h1>${esc(STATIC[path].title)}</h1><p>${esc(STATIC[path].description)}</p>` };
  const [, kind, key] = path.match(/^\/(guide|event|special|story)\/([^/]+)\/?$/) ?? [];
  if (kind === 'guide' && SLUG.test(key)) {
    const rows = await rest<Guide[]>(`guides?select=slug,title,summary,image_url,published_at,updated_at,sections&slug=eq.${key}&source=eq.app&active=eq.true`);
    return rows?.[0] ? guidePage(rows[0]) : null;
  }
  if (kind === 'event' && UUID.test(key)) {
    const [rows, acts] = await Promise.all([
      rest<EventRow[]>(`events?select=id,title,starts_at,ends_at,all_day,time_tbd,venue,address,price_text,url,image_url&id=eq.${key}&hidden=eq.false`),
      rest<Musician[]>(`rpc/musicians_for_event?p_event=${key}`),
    ]);
    return rows?.[0] ? eventPage(rows[0], acts ?? []) : null;
  }
  if (kind === 'special' && UUID.test(key)) {
    const rows = await rest<Special[]>(`weekly_specials?select=id,title,venue,address,days,starts,ends,url&id=eq.${key}&active=eq.true`);
    return rows?.[0] ? specialPage(rows[0]) : null;
  }
  if (kind === 'story' && /^[\w-]{1,80}$/.test(key)) {
    const rows = await rest<Story[]>(`posts?select=id,title,subtitle,url,thumbnail_url,published_at&id=eq.${encodeURIComponent(key)}&hidden=eq.false`);
    return rows?.[0] ? storyPage(rows[0]) : null;
  }
  return null;
}

/** Puts the page's tags in <head> and its content in #root. */
export function inject(html: string, page: Page, path: string) {
  const url = `${SITE}${path === '/' ? '/' : path.replace(/\/$/, '')}`;
  const image = page.image || DEFAULT_IMAGE;
  const tags = [
    `<title>${esc(page.title)}</title>`,
    `<meta name="description" content="${esc(page.description)}" />`,
    page.noindex ? '<meta name="robots" content="noindex" />' : `<link rel="canonical" href="${esc(page.canonical ?? url)}" />`,
    `<meta property="og:site_name" content="${BRAND}" />`,
    `<meta property="og:type" content="${page.type ?? 'website'}" />`,
    `<meta property="og:title" content="${esc(page.title)}" />`,
    `<meta property="og:description" content="${esc(page.description)}" />`,
    `<meta property="og:url" content="${esc(url)}" />`,
    `<meta property="og:image" content="${esc(image)}" />`,
    '<meta property="og:locale" content="en_US" />',
    '<meta name="twitter:card" content="summary_large_image" />',
    `<meta name="twitter:title" content="${esc(page.title)}" />`,
    `<meta name="twitter:description" content="${esc(page.description)}" />`,
    `<meta name="twitter:image" content="${esc(image)}" />`,
    ...(page.noindex ? [] : (page.jsonLd ?? []).map((o) => `<script type="application/ld+json">${ldJson(o)}</script>`)),
  ].join('\n    ');
  let out = html.replace(/<title>[^<]*<\/title>/, tags);
  if (page.body && !page.noindex) {
    out = out.replace(
      '<div id="root"></div>',
      `<div id="root"><main data-prerender style="font-family:-apple-system,system-ui,sans-serif;max-width:720px;margin:0 auto;padding:24px 16px;color:#16233b;line-height:1.5;overflow:auto;height:100%;box-sizing:border-box">${page.body}</main></div>`,
    );
  }
  return out;
}

// ---------------------------------------------------------------------------------------------------
// sitemap.xml and llms.txt

export async function sitemap() {
  const [guides, events, specials, acts] = await Promise.all([
    rest<Guide[]>(GUIDE_LIST),
    rest<EventRow[]>(upcoming(60, 1000)),
    rest<Special[]>('weekly_specials?select=id&active=eq.true&pending=eq.false&limit=1000'),
    musicians(),
  ]);
  const [home, bizSlugs] = await Promise.all([dirHome(), rest<string[]>('rpc/directory_slugs')]);
  const urls: { loc: string; lastmod?: string | null }[] = [
    ...['/', '/events', '/guides', '/explore', '/near-me', '/jobs', '/play', '/meet', '/shop', '/get'].map((p) => ({ loc: `${SITE}${p}` })),
    ...(guides ?? []).map((g) => ({ loc: `${SITE}/guide/${g.slug}`, lastmod: g.updated_at })),
    ...(events ?? []).map((e) => ({ loc: `${SITE}/event/${e.id}` })),
    ...(specials ?? []).map((s) => ({ loc: `${SITE}/special/${s.id}` })),
    ...(acts?.length ? [{ loc: `${SITE}/musicians` }] : []),
    ...(acts ?? []).map((m) => ({ loc: `${SITE}/musicians/${m.slug}` })),
    ...(home ? [{ loc: `${SITE}/directory` }] : []),
    ...(home?.categories ?? []).filter((c) => c.count > 0).map((c) => ({ loc: `${SITE}/directory/category/${c.slug}` })),
    ...(home?.neighborhoods ?? []).filter((n) => n.count > 0).map((n) => ({ loc: `${SITE}/directory/neighborhood/${n.slug}` })),
    ...(bizSlugs ?? []).map((slug) => ({ loc: `${SITE}/biz/${slug}` })),
  ];
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls
    .map((u) => `  <url><loc>${esc(u.loc)}</loc>${u.lastmod ? `<lastmod>${u.lastmod.slice(0, 10)}</lastmod>` : ''}</url>`)
    .join('\n')}\n</urlset>\n`;
}

export async function llms() {
  const [guides, acts, home] = await Promise.all([rest<Guide[]>(GUIDE_LIST), musicians(), dirHome()]);
  return [
    `# ${BRAND}`,
    '',
    '> Wichita Life is a local guide to Wichita, Kansas: events, weekly specials (trivia, karaoke, happy hours, live music), places to eat, things to do and local guides, kept up to date by the Wichita Life team. It is a free app for iPhone and Android and a web app at app.wichitalifeict.com.',
    '',
    'Every guide lists each place with its address and official website. Event pages give the date, time (Central time), venue and a link to the official event page.',
    '',
    '## Local guides',
    '',
    ...(guides ?? []).map((g) => `- [${g.title}](${SITE}/guide/${g.slug})${g.summary ? `: ${g.summary}` : ''}`),
    '',
    '## Events and things to do',
    '',
    `- [Things to do in Wichita this week](${SITE}/events): concerts, shows, sports, festivals and more`,
    `- [Wichita map](${SITE}/near-me): restaurants, things to do, events, specials and holiday lights on a map`,
    `- [Explore Wichita](${SITE}/explore): guides, places to eat, newsletter stories and jobs`,
    `- [Wichita jobs](${SITE}/jobs): new job openings in Wichita`,
    '',
    ...(home
      ? [
          '## Wichita Business Directory',
          '',
          `- [Wichita business directory](${SITE}/directory): ${home.total} Wichita businesses with addresses, hours, phone numbers and websites`,
          ...home.categories.filter((c) => c.count > 0).map((c) => `- [${c.name} in Wichita](${SITE}/directory/category/${c.slug}): ${c.count}`),
          ...home.neighborhoods.filter((n) => n.count > 0).map((n) => `- [Businesses in ${n.name}](${SITE}/directory/neighborhood/${n.slug}): ${n.count}`),
          '',
        ]
      : []),
    ...(acts?.length
      ? [
          '## Local musicians',
          '',
          `- [Wichita local musicians](${SITE}/musicians): ${acts.length} Wichita-area bands and artists with their links and next show`,
          ...acts.map((m) => `- [${m.name}](${SITE}/musicians/${m.slug})${about(m) ? `: ${about(m)}` : ''}`),
          '',
        ]
      : []),
    '## About',
    '',
    `- [Get the app](${SITE}/get)`,
    '- [Wichita Life website and newsletter](https://wichitalifeict.com)',
    `- [Sitemap](${SITE}/sitemap.xml)`,
    '',
  ].join('\n');
}

// ---------------------------------------------------------------------------------------------------

export default async function handler(request: Request, context: Context) {
  const path = new URL(request.url).pathname;
  try {
    if (path === '/sitemap.xml') {
      return new Response(await sitemap(), { headers: { 'content-type': 'application/xml; charset=utf-8', 'cache-control': 'public, max-age=3600' } });
    }
    if (path === '/llms.txt') {
      return new Response(await llms(), { headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'public, max-age=3600' } });
    }
  } catch {
    return context.next();
  }

  const res = await context.next();
  if (!(res.headers.get('content-type') ?? '').includes('text/html')) return res;
  try {
    const html = await res.text();
    const page = await pageFor(path);
    if (!page) return new Response(html, { status: res.status, headers: res.headers });
    const headers = new Headers(res.headers);
    headers.delete('content-length');
    return new Response(inject(html, page, path), { status: res.status, headers });
  } catch {
    return context.next();
  }
}

// Every page, but not the app's scripts, pictures, games or other files.
export const config = {
  path: '/*',
  excludedPath: [
    '/_expo/*',
    '/assets/*',
    '/map/*',
    '/golf/*',
    '/pinball/*',
    '/troll-patrol/*',
    '/seneca-street-liquor/*',
    '/beta/*',
    '/press/*',
    '/icons/*',
    '/.well-known/*',
    '/robots.txt',
    '/favicon.ico',
    '/manifest.webmanifest',
    '/*.js',
    '/*.css',
    '/*.json',
    '/*.png',
    '/*.jpg',
    '/*.gif',
    '/*.svg',
    '/*.ttf',
  ],
};
