import { router } from 'expo-router';
import { useEffect } from 'react';
import { Platform, Pressable, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Button, Screen, Sticker, T } from '@/components/ui';
import { Brand, Fonts, Spacing } from '@/constants/theme';
import { useQuery } from '@/hooks/use-query';
import { useTheme } from '@/hooks/use-theme';
import { useTrack } from '@/lib/analytics';
import { getActiveGiveaway } from '@/lib/api';
import { appleWebAvailable } from '@/lib/apple-web';
import { shortDay } from '@/lib/format';

const PERKS = [
  ['🎁', 'Enter every week’s giveaway, plus bonus entries'],
  ['🔔', 'Save events and get a reminder the night before'],
  ['✨', 'Picks for you, plans with friends and weekly high scores'],
] as const;

/**
 * Shown once on a phone's first open while signed out (see useSignUpIntro): this week's giveaway and a
 * one-tap way to sign up for it. "Look around first" just closes it; the sign-in card on Today stays.
 */
export default function Hello() {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const track = useTrack();
  const q = useQuery(() => getActiveGiveaway(), []);
  const giveaway = q.data;

  useEffect(() => {
    if (!q.loading) track('signup_intro_viewed', { giveaway: Boolean(giveaway) });
  }, [q.loading, giveaway, track]);

  const close = () => (router.canGoBack() ? router.back() : router.replace('/'));
  const signUp = () => {
    track('sign_in_prompt_tapped', { from: 'first_open' });
    router.replace({
      pathname: '/sign-in',
      params: giveaway
        ? { reason: 'Sign up to enter this week’s giveaway', next: '/play' }
        : { reason: 'Sign up for Wichita Life' },
    });
  };

  return (
    <View style={{ flex: 1, paddingTop: insets.top, paddingBottom: insets.bottom, backgroundColor: theme.background }}>
      <View style={{ paddingHorizontal: Spacing.three, paddingTop: Spacing.two, alignItems: 'flex-end' }}>
        <Pressable accessibilityRole="button" hitSlop={12} onPress={close}>
          <T variant="small" color={Brand.redText} style={{ fontFamily: Fonts.display, fontSize: 14 }}>
            Not now
          </T>
        </Pressable>
      </View>
      {/* Waits for the giveaway so the screen doesn't flash the no-giveaway version first. */}
      {q.loading ? null : (
      <Screen>
        {giveaway ? (
          <Sticker color={Brand.orange} shadow={Brand.red}>
            <T variant="label" color={Brand.navy}>
              🎁 This week’s giveaway
            </T>
            <T variant="title" color={Brand.navy}>
              {giveaway.prize || giveaway.title}
            </T>
            <T variant="small" color={Brand.navy}>
              Ends {shortDay(giveaway.ends_at)} · {giveaway.entrants.toLocaleString()} entered so far
            </T>
          </Sticker>
        ) : (
          <Sticker color={Brand.orange} shadow={Brand.blue}>
            <T variant="script" color={Brand.navy}>
              Welcome, Wichita!
            </T>
            <T variant="title" color={Brand.navy}>
              Your city, all in one app
            </T>
          </Sticker>
        )}
        <T variant="heading">{giveaway ? 'Sign up free to enter' : 'Make Wichita Life yours'}</T>
        <View style={{ gap: Spacing.three }}>
          {PERKS.map(([icon, text]) => (
            <View key={text} style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.three }}>
              <T style={{ fontSize: 26 }}>{icon}</T>
              <T style={{ flex: 1 }}>{text}</T>
            </View>
          ))}
        </View>
        <Button tone="red" label={giveaway ? 'Sign up and enter' : 'Sign up, it’s free'} onPress={signUp} />
        <T variant="small" style={{ textAlign: 'center' }}>
          Takes 10 seconds with {Platform.OS === 'ios' || appleWebAvailable() ? 'Apple, Google' : 'Google'} or your email.
          No password.
        </T>
        <Button tone="ghost" label="Look around first" onPress={close} />
      </Screen>
      )}
    </View>
  );
}
