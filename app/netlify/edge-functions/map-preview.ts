/**
 * Link previews and search tags for the map page (app.wichitalifeict.com/map/, a plain page outside the
 * app, so seo.ts skips it). A link shared to Facebook, Messenger (ManyChat), iMessage or Slack shows the
 * tab it opens on: ?show=lights the Christmas lights map, ?show=bars the holiday pop-up bars map,
 * ?show=cocktails the cocktail bars map, anything else the general "What's near me" map, each with its own
 * title, description and picture. If anything here fails, the page is served unchanged.
 */
const SITE = 'https://app.wichitalifeict.com';

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

type Preview = { title: string; description: string; image: string; url: string };

const PREVIEWS: Record<string, Omit<Preview, 'url'>> = {
  lights: {
    title: 'Wichita Christmas Lights Map | Wichita Life',
    description: 'Every big Christmas light show and best-lit house around Wichita on one map, with hours, cost, radio stations and directions.',
    image: `${SITE}/press/lights-map.jpg`,
  },
  bars: {
    title: 'Wichita Holiday Pop-Up Bars Map | Wichita Life',
    description: 'Wichita’s Christmas pop-up bars and holiday igloos on one map, with dates, hours and directions.',
    image: `${SITE}/press/pop-up-bars-map.jpg`,
  },
  cocktails: {
    title: 'Wichita Cocktail Bars Map | Wichita Life',
    description: 'Wichita’s best cocktail bars on one map: speakeasies, a tiki bar, martinis, champagne and more, with directions.',
    image: `${SITE}/press/cocktails-map.jpg`,
  },
};
const GENERAL: Omit<Preview, 'url'> = {
  title: 'Wichita Map: Events, Happy Hours, Food & Things to Do | Wichita Life',
  description: 'Today’s events, happy hours and trivia, places to eat and things to do around Wichita, on one map.',
  image: `${SITE}/press/wichita-map.jpg`,
};

/** The preview for a map link, by the tab it opens on (?show=). */
export function previewFor(search: string): Preview {
  const show = new URLSearchParams(search).get('show') ?? '';
  const tab = PREVIEWS[show];
  return tab ? { ...tab, url: `${SITE}/map/?show=${show}` } : { ...GENERAL, url: `${SITE}/map/` };
}

/** Swaps the map page's own title and description for the preview's full set of tags. */
export function injectPreview(html: string, p: Preview) {
  const tags = [
    `<title>${esc(p.title)}</title>`,
    `<meta name="description" content="${esc(p.description)}">`,
    `<link rel="canonical" href="${esc(p.url)}">`,
    '<meta property="og:site_name" content="Wichita Life">',
    '<meta property="og:type" content="website">',
    `<meta property="og:title" content="${esc(p.title)}">`,
    `<meta property="og:description" content="${esc(p.description)}">`,
    `<meta property="og:url" content="${esc(p.url)}">`,
    `<meta property="og:image" content="${esc(p.image)}">`,
    '<meta property="og:image:width" content="1200">',
    '<meta property="og:image:height" content="632">',
    '<meta property="og:locale" content="en_US">',
    '<meta name="twitter:card" content="summary_large_image">',
    `<meta name="twitter:title" content="${esc(p.title)}">`,
    `<meta name="twitter:description" content="${esc(p.description)}">`,
    `<meta name="twitter:image" content="${esc(p.image)}">`,
  ].join('\n');
  if (!/<title>[^<]*<\/title>/.test(html)) return html;
  return html.replace(/<meta name="description" content="[^"]*">\n?/, '').replace(/<title>[^<]*<\/title>/, tags);
}

type Context = { next: () => Promise<Response> };

export default async function handler(request: Request, context: Context) {
  const res = await context.next();
  if (!(res.headers.get('content-type') ?? '').includes('text/html')) return res;
  try {
    const html = await res.text();
    const headers = new Headers(res.headers);
    headers.delete('content-length');
    return new Response(injectPreview(html, previewFor(new URL(request.url).search)), { status: res.status, headers });
  } catch {
    return context.next();
  }
}

// Only the map page itself (its guide maps, scripts and pictures are left alone).
export const config = { path: ['/map', '/map/', '/map/index.html'] };
