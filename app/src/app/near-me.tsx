import { router, useLocalSearchParams } from 'expo-router';
import { useEffect } from 'react';
import { ActivityIndicator, Platform, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { WebView } from 'react-native-webview';

import { BackBar } from '@/components/ui';
import { Brand } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { posthog } from '@/lib/analytics';
import { openLink } from '@/lib/links';
import { WEB_URL } from '@/lib/referral';

/**
 * The map (beta): app.wichitalifeict.com/map/ inside the app. It gets this phone's PostHog id so map use
 * counts on the same person (see docs/ANALYTICS.md, "Map"). Event and special Details open the app's own
 * pages; directions and websites open outside. On the website it simply goes to the map page.
 *
 * Near me is hidden in the app (inapp=1) until a store build adds location permission.
 */
export default function NearMe() {
  const theme = useTheme();
  const { from, show, style } = useLocalSearchParams<{ from?: string; show?: string; style?: string }>();
  const id = posthog?.getDistinctId();
  const src = `${WEB_URL}/map/?${new URLSearchParams({
    from: from || 'explore',
    // The tab to open on (lights, eat…) and the map look (light, dark), from a map/?show=…&style=… link.
    ...(show && /^[a-z]+$/.test(show) ? { show } : {}),
    ...(style && /^[a-z]+$/.test(style) ? { style } : {}),
    ...(id ? { ph: id } : {}),
    ...(Platform.OS === 'web' ? {} : { inapp: '1' }),
  })}`;

  useEffect(() => {
    if (Platform.OS === 'web') window.location.assign(src.replace(WEB_URL, ''));
  }, [src]);

  const back = () => (router.canGoBack() ? router.back() : router.replace('/explore'));

  if (Platform.OS === 'web') {
    return (
      <View style={{ flex: 1, justifyContent: 'center', backgroundColor: theme.background }}>
        <ActivityIndicator color={Brand.blue} />
      </View>
    );
  }

  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: theme.background }}>
      <BackBar label="Explore" onPress={back} />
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
        onShouldStartLoadWithRequest={(req) => {
          if (req.url.startsWith(`${WEB_URL}/map`) || req.url === 'about:blank') return true;
          const event = req.url.match(/^https:\/\/app\.wichitalifeict\.com\/event\/([\w-]+)/);
          const special = req.url.match(/^https:\/\/app\.wichitalifeict\.com\/special\/([\w-]+)/);
          if (event) router.push({ pathname: '/event/[id]', params: { id: event[1] } });
          else if (special) router.push({ pathname: '/special/[id]', params: { id: special[1] } });
          else openLink(req.url);
          return false;
        }}
      />
    </SafeAreaView>
  );
}
