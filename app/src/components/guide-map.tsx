import { ActivityIndicator, View } from 'react-native';
import { WebView } from 'react-native-webview';

import { Brand } from '@/constants/theme';
import { guideMapNavigation, guideMapUrl } from '@/lib/guide-map';

/**
 * The map at the top of a guide: its spots as pins (app.wichitalifeict.com/map/guide/). It doesn't drag
 * with one finger, so the guide scrolls past it; pins open with a tap, and ⤢ opens it full screen.
 */
export function GuideMap({ slug, height = 240 }: { slug: string; height?: number }) {
  return (
    <View style={{ height, borderRadius: 14, overflow: 'hidden', borderWidth: 2, borderColor: Brand.navy }}>
      <WebView
        source={{ uri: guideMapUrl(slug) }}
        style={{ flex: 1, backgroundColor: '#FFFAF1' }}
        javaScriptEnabled
        domStorageEnabled
        scrollEnabled={false}
        nestedScrollEnabled
        startInLoadingState
        renderLoading={() => (
          <View style={{ flex: 1, justifyContent: 'center', backgroundColor: '#FFFAF1' }}>
            <ActivityIndicator color={Brand.blue} />
          </View>
        )}
        setSupportMultipleWindows={false}
        onShouldStartLoadWithRequest={(req) => guideMapNavigation(slug, req, false)}
      />
    </View>
  );
}
