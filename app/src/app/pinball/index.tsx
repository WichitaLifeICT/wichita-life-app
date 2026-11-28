import { router, useLocalSearchParams } from 'expo-router';
import { useEffect } from 'react';
import { ActivityIndicator, Platform, View } from 'react-native';

import { Brand } from '@/constants/theme';
import { useTrack } from '@/lib/analytics';

/**
 * app.wichitalifeict.com/pinball links (a shared "Try to beat my score!" challenge, say) open the app on
 * phones that have it. This sends them to the game inside the app, with the challenge. On the website this
 * address is the game page itself, so it just loads it.
 */
export default function PinballLink() {
  const { s, n } = useLocalSearchParams<{ s?: string; n?: string }>();
  const track = useTrack();
  useEffect(() => {
    if (Platform.OS === 'web') {
      window.location.replace(`/pinball/${window.location.search}`);
      return;
    }
    track('game_opened', { game: 'pinball', from: 'link' });
    router.replace({ pathname: '/air-pinball', params: { ...(s ? { s } : {}), ...(n ? { n } : {}) } });
  }, [s, n, track]);
  return (
    <View style={{ flex: 1, justifyContent: 'center', backgroundColor: '#0E1C33' }}>
      <ActivityIndicator color={Brand.white} />
    </View>
  );
}
