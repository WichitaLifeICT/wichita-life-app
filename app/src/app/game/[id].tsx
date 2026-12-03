import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { GameFrame } from '@/components/game-frame';
import { ClosePill, T } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { track } from '@/lib/analytics';
import { useAuth } from '@/lib/auth';
import { boardName, GAMES, gameShareLink, gameUrl, isGameId } from '@/lib/games';
import { shareLink } from '@/lib/share';

export default function GameScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const theme = useTheme();
  // Read from the app-wide provider: inside a full-screen modal on iOS, SafeAreaView reports no
  // top inset, which put the title and Close under the clock.
  const insets = useSafeAreaInsets();
  const game = isGameId(id) ? GAMES.find((g) => g.id === id)! : GAMES[0];
  const { profile } = useAuth();
  const [shareStatus, setShareStatus] = useState<string>();
  const share = async () => {
    track('game_shared', { game: game.id });
    setShareStatus(await shareLink(gameShareLink(game.id, profile?.referral_code), game.share));
  };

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
        <T variant="title" style={{ flexShrink: 1 }}>
          {game.emoji} {game.title}
        </T>
        <View style={{ flexDirection: 'row', gap: Spacing.two }}>
          <ClosePill label={shareStatus === 'Link copied!' ? 'Copied!' : '📤 Share'} onPress={share} />
          <ClosePill onPress={() => (router.canGoBack() ? router.back() : router.replace('/play'))} />
        </View>
      </View>
      <View style={{ flex: 1 }}>
        <GameFrame url={gameUrl(game.id, game.id === 'troll' ? boardName(profile?.display_name) : null)} />
      </View>
    </View>
  );
}
