import { router, useLocalSearchParams } from 'expo-router';
import { useEffect } from 'react';
import { Platform, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { MemberGameFrame } from '@/components/member-game-frame';
import { ClosePill, T } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { track } from '@/lib/analytics';

const FIELD = '#0E1C33';

/**
 * Air Capital Pinball, full screen. (Called air-pinball so it doesn't clash with the website's /pinball page.)
 * `s` and `n` carry a friend's challenge ("Ana L. scored 1,482,350").
 */
export default function PinballScreen() {
  const theme = useTheme();
  const { s, n } = useLocalSearchParams<{ s?: string; n?: string }>();
  const query = new URLSearchParams();
  if (s && /^\d{1,8}$/.test(s)) {
    query.set('s', s);
    if (n) query.set('n', n.slice(0, 24));
  }
  const qs = query.toString();
  // Read from the app-wide provider: inside a full-screen modal on iOS, SafeAreaView reports no top inset.
  const insets = useSafeAreaInsets();
  // On the website the game is its own page.
  useEffect(() => {
    if (Platform.OS === 'web') window.location.replace('/pinball/');
  }, []);
  if (Platform.OS === 'web') return null;
  return (
    <View style={{ flex: 1, paddingTop: insets.top, backgroundColor: theme.background }}>
      <View
        style={{
          flexDirection: 'row',
          justifyContent: 'space-between',
          alignItems: 'center',
          paddingHorizontal: Spacing.three,
          paddingVertical: Spacing.three,
        }}>
        <T variant="title">🕹️ Air Capital Pinball</T>
        <ClosePill onPress={() => (router.canGoBack() ? router.back() : router.replace('/play'))} />
      </View>
      <View style={{ flex: 1, paddingBottom: insets.bottom, backgroundColor: FIELD }}>
        <MemberGameFrame
          base="/pinball"
          path={`/pinball/${qs ? `?${qs}` : ''}`}
          name="Air Capital Pinball"
          background={FIELD}
          onShare={(msg) =>
            Number(msg.score) > 0
              ? track('pinball_challenge_shared', { score: Number(msg.score) })
              : track('game_shared', { game: 'pinball' })
          }
        />
      </View>
    </View>
  );
}
