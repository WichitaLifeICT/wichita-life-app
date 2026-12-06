import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef } from 'react';
import { ActivityIndicator, Platform, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { WebView } from 'react-native-webview';

import { BackBar, ClosePill } from '@/components/ui';
import { Brand } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { posthog, track } from '@/lib/analytics';
import { useAuth } from '@/lib/auth';
import { openLink } from '@/lib/links';
import { WEB_URL } from '@/lib/referral';
import { shareLink } from '@/lib/share';

type MapTab = { tab: string; text: string; url: string };

/** One value from a link's query string (React Native's URL can't read query strings). */
function queryParam(query: string | undefined, key: string) {
  const m = (query ?? '').match(new RegExp(`(?:^|&)${key}=([^&#]*)`));
  return m ? decodeURIComponent(m[1].replace(/\+/g, ' ')) : undefined;
}

/**
 * The map: app.wichitalifeict.com/map/ inside the app. It gets this phone's PostHog id so map use
 * counts on the same person (see docs/ANALYTICS.md, "Map"), and member=1 when they're signed in: signed out,
 * only the holiday lights tab is open. Event and special Details open the app's own pages; the map's Sign in
 * and giveaway buttons open the app's sign-in and Play tab (signing in reloads the map as a member);
 * directions and websites open outside. On the website it simply goes to the map page.
 *
 * Near me is hidden in the app (inapp=1) until a store build adds location permission.
 */
export default function NearMe() {
  const theme = useTheme();
  const { session } = useAuth();
  const { from, show, style } = useLocalSearchParams<{ from?: string; show?: string; style?: string }>();
  const id = posthog?.getDistinctId();
  const src = `${WEB_URL}/map/?${new URLSearchParams({
    from: from || 'explore',
    // The tab to open on (lights, eat…) and the map look (light, dark), from a map/?show=…&style=… link.
    ...(show && /^[a-z]+$/.test(show) ? { show } : {}),
    ...(style && /^[a-z]+$/.test(style) ? { style } : {}),
    ...(id ? { ph: id } : {}),
    // Always says, signed in or not: the map leaves an older app version that doesn't say unlocked.
    ...(Platform.OS === 'web' ? {} : { inapp: '1', member: session ? '1' : '0' }),
  })}`;

  useEffect(() => {
    if (Platform.OS === 'web') window.location.assign(src.replace(WEB_URL, ''));
  }, [src]);

  // Back to where they opened it: Events, Today (its cards and announcements) or Explore.
  const backTo =
    from === 'events'
      ? { label: 'Events', path: '/events' as const }
      : from === 'today' || from === 'announcement'
        ? { label: 'Today', path: '/' as const }
        : { label: 'Explore', path: '/explore' as const };
  const back = () => (router.canGoBack() ? router.back() : router.replace(backTo.path));

  // Share: a link to the tab that's open (the map says which each time it changes; older map pages don't,
  // so until then it's the tab it was opened on).
  const openTab = show && /^[a-z]+$/.test(show) ? show : undefined;
  const shared = useRef<MapTab>({
    tab: openTab ?? 'map',
    text: 'What’s near me in Wichita, on a map',
    url: `${WEB_URL}/map/?${openTab ? `show=${openTab}&` : ''}from=share`,
  });
  const share = () => {
    track('map_shared', { tab: shared.current.tab, how: 'sheet' });
    shareLink(shared.current.url, shared.current.text);
  };

  if (Platform.OS === 'web') {
    return (
      <View style={{ flex: 1, justifyContent: 'center', backgroundColor: theme.background }}>
        <ActivityIndicator color={Brand.blue} />
      </View>
    );
  }

  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: theme.background }}>
      <BackBar label={backTo.label} onPress={back} right={<ClosePill label="Share" onPress={share} />} />
      <WebView
        source={{ uri: src }}
        style={{ flex: 1, backgroundColor: '#FFFAF1' }}
        javaScriptEnabled
        domStorageEnabled
        startInLoadingState
        renderLoading={() => (
          <View style={{ flex: 1, justifyContent: 'center', backgroundColor: '#FFFAF1' }}>
            <ActivityIndicator color={Brand.blue} />
          </View>
        )}
        setSupportMultipleWindows={false}
        onMessage={(e) => {
          let msg: Partial<MapTab> & { type?: string };
          try {
            msg = JSON.parse(e.nativeEvent.data);
          } catch {
            return;
          }
          // Only map links, from the map page itself.
          if (msg.type !== 'map-tab' || typeof msg.tab !== 'string' || typeof msg.text !== 'string') return;
          if (typeof msg.url !== 'string' || !msg.url.startsWith(`${WEB_URL}/map/`)) return;
          shared.current = { tab: msg.tab, text: msg.text.slice(0, 200), url: msg.url };
        }}
        onShouldStartLoadWithRequest={(req) => {
          if (req.url.startsWith(`${WEB_URL}/map`) || req.url === 'about:blank') return true;
          const event = req.url.match(/^https:\/\/app\.wichitalifeict\.com\/event\/([\w-]+)/);
          const special = req.url.match(/^https:\/\/app\.wichitalifeict\.com\/special\/([\w-]+)/);
          const signIn = req.url.match(/^https:\/\/app\.wichitalifeict\.com\/sign-in(?:\?(.*))?$/);
          const play = /^https:\/\/app\.wichitalifeict\.com\/play(?:[/?#].*)?$/.test(req.url);
          const reason = signIn ? queryParam(signIn[1], 'reason') : undefined;
          if (event) router.push({ pathname: '/event/[id]', params: { id: event[1] } });
          else if (special) router.push({ pathname: '/special/[id]', params: { id: special[1] } });
          else if (signIn) router.push({ pathname: '/sign-in', params: reason ? { reason } : {} });
          else if (play) router.navigate('/play');
          else openLink(req.url);
          return false;
        }}
      />
    </SafeAreaView>
  );
}
