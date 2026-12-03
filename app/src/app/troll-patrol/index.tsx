import { router } from 'expo-router';
import { useEffect } from 'react';
import { ActivityIndicator, Platform, View } from 'react-native';

import { Brand } from '@/constants/theme';
import { useTrack } from '@/lib/analytics';

/**
 * app.wichitalifeict.com/troll-patrol links open the app on phones that have it. This sends them to the
 * game inside the app. On the website this address is the game page itself, so it just loads it.
 */
export default function TrollPatrolLink() {
  const track = useTrack();
  useEffect(() => {
    if (Platform.OS === 'web') {
      window.location.replace(`/troll-patrol/${window.location.search}`);
      return;
    }
    track('game_opened', { game: 'troll', from: 'link' });
    router.replace({ pathname: '/game/[id]', params: { id: 'troll' } });
  }, [track]);
  return (
    <View style={{ flex: 1, justifyContent: 'center', backgroundColor: '#0d1826' }}>
      <ActivityIndicator color={Brand.white} />
    </View>
  );
}
