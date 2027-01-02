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
import { GAMES, gameShareLink, gameUrl, isGameId, SITE_GAMES } from '@/lib/games';
import { shareLink } from '@/lib/share';

/**
 * A Wichita Life game, full screen. All of them are for members in the app: Wheatle and Crossroads come
 * from the games site; Troll Patrol and Seneca Street Liquor are pages on the Wichita Life site with their
 * own high scores.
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

  // On the website the arcade games are their own pages.
  const site = SITE_GAMES[game.id];
  const pageOnWeb = Platform.OS === 'web' && !!site;
  useEffect(() => {
    if (pageOnWeb && site) window.location.replace(`${site.base}/`);
  }, [pageOnWeb, site]);
  if (pageOnWeb) return null;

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
      <View style={{ flex: 1, paddingBottom: site ? insets.bottom : 0, backgroundColor: site?.background }}>
        {site ? (
          <MemberGameFrame base={site.base} name={game.title} background={site.background} />
        ) : session ? (
          <GameFrame url={gameUrl(game.id)} />
        ) : (
          <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', padding: Spacing.four, gap: Spacing.three }}>
            <T style={{ textAlign: 'center', maxWidth: 420 }}>{game.title} is free for Wichita Life members. Sign in to play.</T>
            {/* Buttons line up on the left by default; this one sits centered under the line above. */}
            <View style={{ flexDirection: 'row', justifyContent: 'center' }}>
              <Button
                tone="red"
                label="Sign in to play"
                onPress={() =>
                  router.push({ pathname: '/sign-in', params: { reason: `Sign in to play ${game.title}`, next: `/game/${game.id}` } })
                }
              />
            </View>
          </View>
        )}
      </View>
    </View>
  );
}
