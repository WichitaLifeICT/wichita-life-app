import { useEffect } from 'react';
import { Platform } from 'react-native';

/** The address the web app was first opened at: netlify/edge-functions/seo.ts filled in that page's tags. */
const FIRST_PATH = Platform.OS === 'web' && typeof location !== 'undefined' ? location.pathname : '';

/**
 * The browser tab's title on the web app. Search engines and link previews get each page's title, description,
 * canonical address and structured data from netlify/edge-functions/seo.ts when the page is opened. Moving
 * around inside the app doesn't reload the page, so after the first page this also keeps the canonical
 * address and the Open Graph / Twitter title and address in step with the page people are on.
 */
export function useWebTitle(title: string | null | undefined) {
  useEffect(() => {
    if (Platform.OS !== 'web' || !title) return;
    const full = `${title} | Wichita Life`;
    document.title = full;
    // The first page's tags came from the server (a story's canonical points at the newsletter): leave them.
    if (location.pathname === FIRST_PATH) return;
    const url = `${location.origin}${location.pathname === '/' ? '/' : location.pathname.replace(/\/$/, '')}`;
    const set = (selector: string, attr: string, value: string) => document.head.querySelector(selector)?.setAttribute(attr, value);
    set('link[rel="canonical"]', 'href', url);
    set('meta[property="og:url"]', 'content', url);
    set('meta[property="og:title"]', 'content', full);
    set('meta[name="twitter:title"]', 'content', full);
  }, [title]);
}
