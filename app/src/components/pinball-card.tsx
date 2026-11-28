import { router } from 'expo-router';
import { Platform, StyleSheet, View } from 'react-native';

import { PressableCard, T } from '@/components/ui';
import { Brand, Fonts, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { useTrack } from '@/lib/analytics';
import { useRequireSignIn } from '@/lib/auth';

/** Opens Air Capital Pinball (members only: it asks them to sign in first). */
export function useOpenPinball(from: 'today' | 'play') {
  const track = useTrack();
  const requireSignIn = useRequireSignIn();
  return () => {
    track('game_opened', { game: 'pinball', from });
    if (!requireSignIn('Sign in to play pinball')) return;
    // On the website the game is its own page; in the app it opens full screen.
    if (Platform.OS === 'web') window.location.assign('/pinball/');
    else router.push('/air-pinball');
  };
}

/** The Play tab's card for Air Capital Pinball. */
export function PinballCard({ from }: { from: 'today' | 'play' }) {
  const theme = useTheme();
  const openPinball = useOpenPinball(from);
  return (
    <PressableCard accessibilityRole="button" style={styles.row} onPress={openPinball}>
      <View style={styles.emoji}>
        <T style={{ fontSize: 24 }}>🕹️</T>
      </View>
      <View style={{ flex: 1, gap: 2 }}>
        <T style={[styles.cadence, { color: theme.link }]}>New · weekly high scores</T>
        <T variant="cardTitle">Air Capital Pinball</T>
        <T variant="small">Light the Keeper’s Ring of Fire, ride the river ramp and top this week’s board. It starts over every Sunday night.</T>
      </View>
      <T style={[styles.play, { color: theme.link }]}>Play ›</T>
    </PressableCard>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three - 4 },
  emoji: {
    width: 48,
    height: 48,
    borderRadius: 12,
    borderWidth: 2,
    borderColor: Brand.navy,
    backgroundColor: '#22426F',
    alignItems: 'center',
    justifyContent: 'center',
  },
  cadence: { fontFamily: Fonts.display, fontSize: 11, letterSpacing: 0.6, textTransform: 'uppercase', color: Brand.redText },
  play: { fontFamily: Fonts.display, color: Brand.redText },
});
