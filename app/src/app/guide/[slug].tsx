import { Image } from 'expo-image';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { GuideMap } from '@/components/guide-map';
import { Button, Card, ClosePill, LoadState, Screen, T } from '@/components/ui';
import { Brand, Fonts, Spacing } from '@/constants/theme';
import { useQuery } from '@/hooks/use-query';
import { useTheme } from '@/hooks/use-theme';
import { useTrack } from '@/lib/analytics';
import { getGuide, getGuideMapCount } from '@/lib/api';
import { openDirections } from '@/lib/event-actions';
import { openLink } from '@/lib/links';
import { shareLink } from '@/lib/share';
import type { GuideItem } from '@/lib/types';
import { useWebTitle } from '@/lib/web-title';

/**
 * A local guide written for the app (guides with source 'app'): a map of its spots at the top, then
 * sections of places, each with a note, an address that opens directions and a link. Guides from
 * wichitalifeict.com open on the web instead.
 */
export default function GuideScreen() {
  const { slug } = useLocalSearchParams<{ slug: string }>();
  const theme = useTheme();
  const track = useTrack();
  const q = useQuery(() => getGuide(slug), [slug]);
  const guide = q.data;
  // A Spotlight (a person, business or group and their picks) ends with a way to nominate the next one.
  const spotlight = guide?.kind === 'spotlight';
  // The map at the top, when at least two of its spots have a pin.
  const pins = useQuery(() => getGuideMapCount(slug), [slug]);
  useWebTitle(guide?.title);
  const [note, setNote] = useState<string>();
  const close = () => (router.canGoBack() ? router.back() : router.replace('/explore'));

  // "What did we miss?": the feedback form, asking about this guide (or one empty section of it). The note
  // lands in Staff tools → Feedback labeled with the guide.
  const suggest = (section?: string) => {
    if (!guide) return;
    track('guide_suggest_opened', { slug, ...(section ? { section } : {}) });
    router.push({
      pathname: '/feedback',
      params: {
        from: `guide: ${guide.title}${section ? ` · ${section}` : ''}`.slice(0, 200),
        ask: section ? `Know a spot for ${section}? Tell us where.` : `What did we miss in “${guide.title}”? Tell us the spot.`,
      },
    });
  };

  const openItem = (item: GuideItem) => {
    if (!item.url) return;
    track('guide_link_opened', { slug, name: item.name });
    // A link to a screen in the app ("/near-me?show=bars" for the pop-up bars map) opens that screen.
    if (item.url.startsWith('/')) router.push(item.url as never);
    else openLink(item.url);
  };

  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: theme.background }}>
      <View style={styles.bar}>
        <ClosePill label="‹ Back" onPress={close} />
        {guide ? (
          <Button small tone="ghost" label={note ?? 'Share'} onPress={async () => setNote(await shareLink(guide.url, guide.title))} />
        ) : null}
      </View>
      <Screen>
        <LoadState loading={q.loading} error={q.error} empty={q.data === null ? 'This guide isn’t available anymore.' : undefined} />
        {guide ? (
          <View style={{ gap: Spacing.three }}>
            {guide.image_url ? <Image source={guide.image_url} style={styles.hero} contentFit="cover" /> : null}
            {spotlight ? (
              <T variant="label" color={Brand.orange}>
                Wichita Life Spotlight
              </T>
            ) : null}
            <T variant="heading">{guide.title}</T>
            {guide.summary ? <T>{guide.summary}</T> : null}
            {(pins.data ?? 0) >= 2 ? <GuideMap slug={guide.slug} /> : null}
            {guide.sections.map((s) => (
              <View key={s.title} style={{ gap: Spacing.two, marginTop: Spacing.two }}>
                {/* Section names as headings, the size of "This weekend" on Today (owner, Dec 22). */}
                <T variant="title" accessibilityRole="header">
                  {s.title}
                </T>
                {/* A Spotlight's intros are the person's story, so they read at full size (owner, Dec 29). */}
                {s.intro ? <T variant={spotlight ? 'body' : 'small'}>{s.intro}</T> : null}
                {/* A section with no spots yet (like a style Wichita doesn't have): ask for one. */}
                {s.items.length ? null : (
                  <View style={{ flexDirection: 'row' }}>
                    <Button small tone="ghost" label="Know one? Tell us" onPress={() => suggest(s.title)} />
                  </View>
                )}
                {s.items.map((item) => (
                  <Card key={`${s.title}:${item.name}`} style={{ gap: Spacing.one }}>
                    <T variant="cardTitle">{item.name}</T>
                    {item.note ? <T variant="small">{item.note}</T> : null}
                    {item.address ? (
                      <Pressable
                        accessibilityRole="link"
                        accessibilityLabel={`Directions to ${item.name}`}
                        onPress={() => openDirections({ title: item.name, venue: item.name, address: item.address! })}>
                        <T variant="small" color={theme.link}>
                          📍 {item.address}
                        </T>
                      </Pressable>
                    ) : null}
                    {item.url ? (
                      <Pressable accessibilityRole="link" onPress={() => openItem(item)} hitSlop={6}>
                        <T variant="small" color={theme.link} style={{ fontFamily: Fonts.display }}>
                          {item.link_label ?? 'Website'} ↗
                        </T>
                      </Pressable>
                    ) : null}
                  </Card>
                ))}
              </View>
            ))}
            {spotlight ? (
              <Card style={{ gap: Spacing.two }}>
                <T variant="cardTitle">Be our next Spotlight</T>
                <T variant="small">
                  Know a Wichitan, business or group doing good, or are you one? Nominate yourself or someone else, and
                  tell us their favorite local spots.
                </T>
                <Button
                  tone="navy"
                  label="Nominate yourself or someone else"
                  onPress={() => {
                    track('spotlight_nominate_opened', { from: `spotlight:${slug}` });
                    router.push('/nominate');
                  }}
                />
              </Card>
            ) : (
              <Card style={{ gap: Spacing.two }}>
                <T variant="cardTitle">What did we miss?</T>
                <T variant="small">Know a spot that belongs in this guide? Tell us and we’ll check it out.</T>
                <Button tone="navy" label="Tell us what we missed" onPress={() => suggest()} />
              </Card>
            )}
          </View>
        ) : null}
      </Screen>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.three,
    paddingTop: Spacing.two,
    paddingBottom: Spacing.two,
  },
  hero: { width: '100%', aspectRatio: 1.9, borderRadius: 14 },
});
