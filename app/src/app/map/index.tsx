import { router, useLocalSearchParams } from 'expo-router';
import { useEffect } from 'react';
import { ActivityIndicator, Platform, View } from 'react-native';

import { Brand } from '@/constants/theme';

/**
 * app.wichitalifeict.com/map links open the app on phones that have it; this shows the map inside the
 * app. On the website that address is the map page itself, so it just loads it.
 * `?show=lights` (or another tab) opens the map on that tab; `?style=light` or `dark` shows that map look.
 */
export default function MapLink() {
  const { show, style } = useLocalSearchParams<{ show?: string; style?: string }>();
  useEffect(() => {
    if (Platform.OS === 'web') {
      window.location.replace(`/map/${window.location.search}`);
      return;
    }
    router.replace({ pathname: '/near-me', params: { from: 'link', ...(show ? { show } : {}), ...(style ? { style } : {}) } });
  }, [show, style]);
  return (
    <View style={{ flex: 1, justifyContent: 'center', backgroundColor: '#FFFAF1' }}>
      <ActivityIndicator color={Brand.blue} />
    </View>
  );
}
