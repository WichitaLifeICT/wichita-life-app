import { router, useLocalSearchParams } from 'expo-router';
import { useEffect } from 'react';
import { ActivityIndicator, Platform, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { WebView } from 'react-native-webview';

import { BackBar } from '@/components/ui';
import { Brand } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { guideMapNavigation, guideMapUrl } from '@/lib/guide-map';

/** A guide's map full screen (⤢ on the map at the top of a guide), where it drags and zooms freely. */
export default function GuideMapScreen() {
  const { slug } = useLocalSearchParams<{ slug: string }>();
  const theme = useTheme();
  const ok = typeof slug === 'string' && /^[a-z0-9-]{1,120}$/.test(slug);
  const back = () => (router.canGoBack() ? router.back() : router.replace(ok ? `/guide/${slug}` : '/guides'));

  // On the website it's the map page itself.
  useEffect(() => {
    if (Platform.OS === 'web') window.location.assign(`/map/guide/?${new URLSearchParams({ slug: ok ? slug : '', full: '1' })}`);
  }, [ok, slug]);

  if (Platform.OS === 'web' || !ok) {
    return (
      <View style={{ flex: 1, justifyContent: 'center', backgroundColor: theme.background }}>
        <ActivityIndicator color={Brand.blue} />
      </View>
    );
  }

  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: theme.background }}>
      <BackBar label="Guide" onPress={back} />
      <WebView
        source={{ uri: guideMapUrl(slug, true) }}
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
        onShouldStartLoadWithRequest={(req) => guideMapNavigation(slug, req, true)}
      />
    </SafeAreaView>
  );
}
