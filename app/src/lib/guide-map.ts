import { router } from 'expo-router';
import type { WebViewNavigation } from 'react-native-webview';

import { posthog } from '@/lib/analytics';
import { openLink } from '@/lib/links';
import { WEB_URL } from '@/lib/referral';

/** The page behind a guide's map (app/public/map/guide/index.html). */
const GUIDE_MAP = `${WEB_URL}/map/guide/`;

/** The guide map page's address: this guide, inside the app, with this phone's PostHog id. */
export function guideMapUrl(slug: string, full = false) {
  const id = posthog?.getDistinctId();
  return `${GUIDE_MAP}?${new URLSearchParams({ slug, inapp: '1', ...(full ? { full: '1' } : {}), ...(id ? { ph: id } : {}) })}`;
}

/**
 * What a tap inside a guide map opens (for WebView's onShouldStartLoadWithRequest): the map page itself
 * loads; ⤢ opens the full-screen map screen; a link to a screen in the app opens it; directions and
 * websites open in the browser sheet.
 */
export function guideMapNavigation(slug: string, req: WebViewNavigation, full: boolean) {
  if (req.url === 'about:blank') return true;
  if (req.url.startsWith(GUIDE_MAP)) {
    if (!full && /[?&]full=1/.test(req.url)) {
      router.push({ pathname: '/guide-map/[slug]', params: { slug } });
      return false;
    }
    return true;
  }
  const inApp = req.url.match(/^https:\/\/app\.wichitalifeict\.com(\/(?:near-me|guide|event|special)\b[^#]*)$/);
  if (inApp) router.push(inApp[1] as never);
  else openLink(req.url);
  return false;
}
