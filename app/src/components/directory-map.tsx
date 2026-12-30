import { useCallback, useEffect, useRef } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { WebView } from 'react-native-webview';

import { Brand } from '@/constants/theme';
import type { DirMapAction, DirPin } from '@/lib/directory';
import { openLink } from '@/lib/links';
import { WEB_URL } from '@/lib/referral';

/** The page that draws the directory map (app/public/map/directory/index.html). */
const PAGE = `${WEB_URL}/map/directory/`;

/**
 * The directory's map: the app looks up the pins (so the preview link and sign-in count) and hands them to the
 * map page, which only draws them; taps on Details, Directions and ⤢ come back here. `height` makes it a small
 * map inside a page (one finger scrolls the page past it, ⤢ opens the big one); without it, it fills its space.
 */
export function DirectoryMap({ pins, height, onAction }: { pins: DirPin[]; height?: number; onAction: (a: DirMapAction) => void }) {
  const web = useRef<WebView<object>>(null);
  const pinsRef = useRef(pins);
  const ready = useRef(false);
  const actionRef = useRef(onAction);
  const draw = useCallback(() => {
    web.current?.injectJavaScript(`window.wlDirMap && window.wlDirMap(${JSON.stringify({ items: pinsRef.current })});true;`);
  }, []);
  useEffect(() => {
    actionRef.current = onAction;
  }, [onAction]);
  useEffect(() => {
    pinsRef.current = pins;
    if (ready.current) draw();
  }, [pins, draw]);

  const map = (
    <WebView
      ref={web}
      source={{ uri: `${PAGE}?inapp=1${height ? '&embed=1' : ''}` }}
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
      onMessage={(e) => {
        let m: DirMapAction | { action: 'ready' };
        try {
          m = JSON.parse(e.nativeEvent.data);
        } catch {
          return;
        }
        if (m.action === 'ready') {
          ready.current = true;
          draw();
        } else actionRef.current(m);
      }}
      // The map page itself loads; the map's own links (Mapbox, OpenStreetMap credits) open in the browser sheet.
      onShouldStartLoadWithRequest={(req) => {
        if (req.url === 'about:blank' || req.url.startsWith(PAGE)) return true;
        openLink(req.url);
        return false;
      }}
    />
  );
  return height ? (
    <View style={{ height, borderRadius: 14, overflow: 'hidden', borderWidth: 2, borderColor: Brand.navy }}>{map}</View>
  ) : (
    <View style={{ flex: 1 }}>{map}</View>
  );
}
