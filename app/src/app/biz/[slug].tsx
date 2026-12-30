import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Linking, Pressable, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { BetaNote, BusinessRow, DirectoryClosed, GetFeatured } from '@/components/directory';
import { ratingText, ReviewsSection } from '@/components/reviews';
import { SaveSpotButton } from '@/components/saved-spots';
import { BackBar, Button, Card, Chip, LoadState, Screen, T, Tag } from '@/components/ui';
import { Fonts, Spacing } from '@/constants/theme';
import { useQuery } from '@/hooks/use-query';
import { useTheme } from '@/hooks/use-theme';
import { useTrack } from '@/lib/analytics';
import { useAuth } from '@/lib/auth';
import { bizUrl, type DirBusiness, getBusiness, openedText } from '@/lib/directory';
import { openDirections } from '@/lib/event-actions';
import { openLink } from '@/lib/links';
import { shareLink } from '@/lib/share';
import { useWebTitle } from '@/lib/web-title';

/** A website address without the https:// and trailing slash, for showing. */
const shortUrl = (u: string) => u.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '');

/** A business's page in the directory: what and where it is, how to reach it, and more like it nearby. */
export default function BusinessScreen() {
  const { slug } = useLocalSearchParams<{ slug: string }>();
  const theme = useTheme();
  const track = useTrack();
  const { session } = useAuth();
  const q = useQuery(() => getBusiness(slug), [slug, session?.user.id]);
  const data = q.data;
  const redirect = data && 'redirect' in data ? data.redirect : undefined;
  const b = data && !('redirect' in data) ? (data as DirBusiness) : undefined;
  const [note, setNote] = useState<string>();
  const opened = b ? openedText(b) : null;
  const rated = b ? ratingText(b.rating, b.reviews) : null;
  useWebTitle(b ? `${b.name}${b.neighborhood ? ` · ${b.neighborhood}` : ''}` : 'Wichita business directory');
  const back = () => (router.canGoBack() ? router.back() : router.replace('/directory'));

  // A second copy of a place points at the one that's listed.
  useEffect(() => {
    if (redirect) router.replace({ pathname: '/biz/[slug]', params: { slug: redirect } });
  }, [redirect]);

  useEffect(() => {
    if (b) track('directory_business_viewed', { slug: b.slug, featured: b.featured, claimed: b.claimed });
  }, [b, track]);

  const act = (action: string, run: () => unknown) => () => {
    if (b) track('directory_business_action', { slug: b.slug, action });
    run();
  };

  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: theme.background }}>
      <BackBar
        onPress={back}
        right={
          b ? <Button small tone="ghost" label={note ?? 'Share'} onPress={async () => setNote(await shareLink(bizUrl(b.slug), b.name))} /> : undefined
        }
      />
      <Screen refreshing={q.refreshing} onRefresh={q.refresh}>
        <LoadState loading={q.loading || !!redirect} error={q.error} />
        {!q.loading && !q.error && data === null ? <DirectoryClosed /> : null}
        {b ? (
          <View style={{ gap: Spacing.three }}>
            <BetaNote live={false} />
            <View style={{ gap: Spacing.one }}>
              <T variant="heading">{b.name}</T>
              <View style={styles.where}>
                {b.category ? (
                  <T
                    variant="small"
                    accessibilityRole="link"
                    style={{ color: theme.link }}
                    onPress={() => b.category_slug && router.push({ pathname: '/directory/category/[slug]', params: { slug: b.category_slug } })}>
                    {b.category}
                  </T>
                ) : null}
                {b.category && b.neighborhood ? <T variant="small"> · </T> : null}
                {b.neighborhood ? (
                  <T
                    variant="small"
                    accessibilityRole="link"
                    style={{ color: theme.link }}
                    onPress={() =>
                      b.neighborhood_slug && router.push({ pathname: '/directory/neighborhood/[slug]', params: { slug: b.neighborhood_slug } })
                    }>
                    {b.neighborhood}
                  </T>
                ) : null}
              </View>
              <View style={styles.tags}>
                {b.featured ? <Tag label="Featured" /> : null}
                {b.chain ? null : <Tag label="Locally owned" tone="green" />}
                {b.local_pick ? <Tag label="Wichita Life pick" tone="blue" /> : null}
                {opened?.anniversary ? <Tag label={`🎉 ${opened.anniversary} year${opened.anniversary === 1 ? '' : 's'} this month`} /> : null}
              </View>
              {rated ? <T variant="small" style={{ fontFamily: Fonts.display }}>{rated}</T> : null}
            </View>

            {b.description || b.blurb ? <T>{b.description || b.blurb}</T> : null}

            <View style={styles.actions}>
              {b.address || b.lat ? (
                <Button
                  small
                  tone="red"
                  label="Directions"
                  onPress={act('directions', () => openDirections({ title: b.name, venue: b.name, address: b.address ?? '' }))}
                />
              ) : null}
              {b.phone ? <Button small tone="ghost" label="Call" onPress={act('call', () => Linking.openURL(`tel:${b.phone!.replace(/[^\d+]/g, '')}`))} /> : null}
              {b.website ? <Button small tone="ghost" label="Website" onPress={act('website', () => openLink(b.website!))} /> : null}
              {b.food ? <SaveSpotButton kind="place" id={b.id} name={b.name} from="business_page" /> : null}
            </View>

            <Card style={{ gap: Spacing.two }}>
              {b.address ? <Info label="Address" value={b.address} onPress={act('directions', () => openDirections({ title: b.name, venue: b.name, address: b.address! }))} /> : null}
              {b.phone ? <Info label="Phone" value={b.phone} onPress={act('call', () => Linking.openURL(`tel:${b.phone!.replace(/[^\d+]/g, '')}`))} /> : null}
              {b.website ? <Info label="Website" value={shortUrl(b.website)} onPress={act('website', () => openLink(b.website!))} /> : null}
              {b.opening_hours ? <Info label="Hours" value={b.opening_hours.replace(/;\s*/g, '\n')} /> : null}
              {opened ? <Info label="Opened" value={`${opened.label}${opened.years ? ` · ${opened.years} year${opened.years === 1 ? '' : 's'}` : ''}`} /> : null}
              {!b.address && !b.phone && !b.website && !b.opening_hours && !opened ? (
                <T variant="small">We don’t have contact details for this business yet.</T>
              ) : null}
            </Card>

            {b.food ? <ReviewsSection b={b} onChanged={q.refresh} /> : null}

            {b.also.length ? (
              <View style={{ gap: Spacing.two }}>
                <T variant="label">Also listed under</T>
                <View style={styles.tags}>
                  {b.also.map((c) => (
                    <Chip key={c.slug} label={c.name} onPress={() => router.push({ pathname: '/directory/category/[slug]', params: { slug: c.slug } })} />
                  ))}
                </View>
              </View>
            ) : null}

            {b.nearby.length ? (
              <View style={{ gap: Spacing.two }}>
                <T variant="title">
                  More {b.category ? b.category.toLowerCase() : 'like this'}
                  {b.neighborhood ? ` in ${b.neighborhood}` : ''}
                </T>
                {b.nearby.map((n) => (
                  <BusinessRow key={n.slug} b={n} from={`business:${b.slug}`} />
                ))}
              </View>
            ) : null}

            <T variant="small">
              Something wrong or missing?{' '}
              <T
                variant="small"
                accessibilityRole="link"
                style={{ color: theme.link, fontFamily: Fonts.display }}
                onPress={() =>
                  router.push({ pathname: '/feedback', params: { from: `directory:fix:${b.slug}`, ask: `What should we fix on ${b.name}’s listing?` } })
                }>
                Tell us
              </T>
            </T>
          </View>
        ) : null}
        {b && !b.claimed ? <GetFeatured price={b.price_monthly} from={`business:${b.slug}`} name={b.name} /> : null}
      </Screen>
    </SafeAreaView>
  );
}

function Info({ label, value, onPress }: { label: string; value: string; onPress?: () => void }) {
  const theme = useTheme();
  const body = (
    <View style={{ gap: 2 }}>
      <T variant="label">{label}</T>
      <T style={onPress ? { color: theme.link } : undefined}>{value}</T>
    </View>
  );
  return onPress ? (
    <Pressable accessibilityRole="link" onPress={onPress}>
      {body}
    </Pressable>
  ) : (
    body
  );
}

const styles = StyleSheet.create({
  where: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center' },
  tags: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two, marginTop: Spacing.one },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
});
