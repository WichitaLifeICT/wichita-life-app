import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Platform, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { GameFrame } from '@/components/game-frame';
import { MemberGameFrame } from '@/components/member-game-frame';
import { Button, ClosePill, T } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { track } from '@/lib/analytics';
import { useAuth } from '@/lib/auth';
import { GAMES, gameShareLink, gameUrl, isGameId } from '@/lib/games';
import { shareLink } from '@/lib/share';

const TROLL_WATER = '#0d1826';

/**
 * A Wichita Life game, full screen. All of them are for members: Wheatle and Crossroads come from the
 * games site; Troll Patrol is a members-only page on the Wichita Life site with its own high scores.
 */
export default function GameScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const theme = useTheme();
  // Read from the app-wide provider: inside a full-screen modal on iOS, SafeAreaView reports no
  // top inset, which put the title and Close under the clock.
  const insets = useSafeAreaInsets();
  const game = isGameId(id) ? GAMES.find((g) => g.id === id)! : GAMES[0];
  const { profile, session } = useAuth();
  const [shareStatus, setShareStatus] = useState<string>();
  const share = async () => {
    track('game_shared', { game: game.id });
    setShareStatus(await shareLink(gameShareLink(game.id, profile?.referral_code), game.share));
  };

  // On the website Troll Patrol is its own page.
  const trollOnWeb = Platform.OS === 'web' && game.id === 'troll';
  useEffect(() => {
    if (trollOnWeb) window.location.replace('/troll-patrol/');
  }, [trollOnWeb]);
  if (trollOnWeb) return null;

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
      <View style={{ flex: 1, paddingBottom: game.id === 'troll' ? insets.bottom : 0, backgroundColor: game.id === 'troll' ? TROLL_WATER : undefined }}>
        {game.id === 'troll' ? (
          <MemberGameFrame base="/troll-patrol" name="Troll Patrol" background={TROLL_WATER} />
        ) : session ? (
          <GameFrame url={gameUrl(game.id)} />
        ) : (
          <View style={{ flex: 1, justifyContent: 'center', padding: Spacing.four, gap: Spacing.three }}>
            <T style={{ textAlign: 'center' }}>{game.title} is free for Wichita Life members. Sign in to play.</T>
            <Button
              tone="red"
              label="Sign in to play"
              onPress={() =>
                router.push({ pathname: '/sign-in', params: { reason: `Sign in to play ${game.title}`, next: `/game/${game.id}` } })
              }
            />
          </View>
        )}
      </View>
    </View>
  );
}
