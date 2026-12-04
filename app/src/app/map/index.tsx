import { router } from 'expo-router';
import { useEffect } from 'react';
import { ActivityIndicator, Platform, View } from 'react-native';

import { Brand } from '@/constants/theme';

/**
 * app.wichitalifeict.com/map links open the app on phones that have it; this shows the map inside the
 * app. On the website that address is the map page itself, so it just loads it.
 */
export default function MapLink() {
  useEffect(() => {
    if (Platform.OS === 'web') {
      window.location.replace(`/map/${window.location.search}`);
      return;
    }
    router.replace({ pathname: '/near-me', params: { from: 'link' } });
  }, []);
  return (
    <View style={{ flex: 1, justifyContent: 'center', backgroundColor: '#FFFAF1' }}>
      <ActivityIndicator color={Brand.blue} />
    </View>
  );
}
