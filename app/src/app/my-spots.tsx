import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { DirectoryMap } from '@/components/directory-map';
import { SpotCard } from '@/components/saved-spots';
import { Segmented } from '@/components/segmented';
import { BackBar, Button, Card, Field, LoadState, PressableCard, Screen, Sticker, T, Tag } from '@/components/ui';
import { Brand, Fonts, Spacing } from '@/constants/theme';
import { useQuery } from '@/hooks/use-query';
import { useTheme } from '@/hooks/use-theme';
import { useTrack } from '@/lib/analytics';
import { useAuth, useRequireSignIn } from '@/lib/auth';
import { dayLabel, priceSign, todayCentral } from '@/lib/directory';
import { runMapAction } from '@/lib/directory-map';
import { getMySpots, type MyReview, onSavedSpotsChanged, spotPins } from '@/lib/saved-spots';
import { useWebTitle } from '@/lib/web-title';

type Tab = 'to_try' | 'saved' | 'been';
const TABS: Tab[] = ['to_try', 'saved', 'been'];

/** The group for visits with no day ("a while ago"), shown last on Been there. */
const WHILE_AGO = 'while-ago';

/** The day a review counts for: when they went, or else when they posted it. */
const reviewDay = (r: MyReview) => r.visited_on ?? todayCentral(new Date(r.created_at));

/**
 * Your spots: the To try list (places to eat and drink, things to do), Saved (any other business you want handy, like
 * a plumber or a dentist), and Been there, your review history by the day you went. Members only; each member sees
 * only their own. (A month calendar of the days you went was tried on Been there and parked; see docs/ROADMAP.md.)
 */
export default function MySpotsScreen() {
  const params = useLocalSearchParams<{ tab?: string; from?: string }>();
  const theme = useTheme();
  const track = useTrack();
  const { session } = useAuth();
  const requireSignIn = useRequireSignIn();
  const userId = session?.user.id;
  const q = useQuery(() => (userId ? getMySpots() : Promise.resolve(null)), [userId]);
  const { refresh } = q;
  useEffect(() => onSavedSpotsChanged(refresh), [refresh]);
  useWebTitle('Your spots');
  const [tab, setTab] = useState<Tab>(TABS.find((t) => t === params.tab) ?? 'to_try');
  const [search, setSearch] = useState('');

  useEffect(() => {
    track('my_spots_opened', { from: params.from ?? 'direct' });
  }, [track, params.from]);

  const toTry = useMemo(() => (q.data?.spots ?? []).filter((s) => s.list === 'to_try'), [q.data]);
  const saved = useMemo(() => (q.data?.spots ?? []).filter((s) => s.list === 'saved'), [q.data]);
  const listed = tab === 'saved' ? saved : toTry;
  // The list's places on a map; it redraws as places are added or taken off.
  const pins = useMemo(() => spotPins(tab === 'saved' ? saved : toTry), [tab, saved, toTry]);
  const reviews = useMemo(() => q.data?.reviews ?? [], [q.data]);
  const visited = useMemo(() => new Set(reviews.map(reviewDay)), [reviews]);
  const words = search.trim().toLowerCase();
  const shown = reviews.filter(
    (r) => !words || [r.name, r.dish, r.body, r.category, r.neighborhood].some((t) => t?.toLowerCase().includes(words)),
  );
  // Grouped by day, newest first (reviews already arrive newest visit first); "a while ago" visits together at the end.
  const groups: { day: string; items: MyReview[] }[] = [];
  for (const r of shown.filter((x) => !x.visited_while_ago)) {
    const d = reviewDay(r);
    if (groups.at(-1)?.day === d) groups.at(-1)!.items.push(r);
    else groups.push({ day: d, items: [r] });
  }
  const longAgo = shown.filter((x) => x.visited_while_ago);
  if (longAgo.length) groups.push({ day: WHILE_AGO, items: longAgo });
  const average = reviews.length ? reviews.reduce((n, r) => n + r.rating, 0) / reviews.length : 0;
  const back = () => (router.canGoBack() ? router.back() : router.replace('/explore'));

  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: theme.background }}>
      <BackBar onPress={back} />
      <Screen refreshing={q.refreshing} onRefresh={q.refresh}>
        <View style={{ gap: Spacing.one }}>
          <T variant="script">Your spots</T>
          <T variant="small">Places you want to try, businesses you’ve saved, and everywhere you’ve reviewed.</T>
        </View>

        {!userId ? (
          <Card style={{ gap: Spacing.two }}>
            <T variant="cardTitle">Sign in to keep your spots</T>
            <T variant="small">Save places to try and businesses you use, and keep a history of where you’ve been.</T>
            <Button label="Sign in" onPress={() => requireSignIn('Sign in to keep your spots')} />
          </Card>
        ) : (
          <>
            <Segmented
              options={[
                { id: 'to_try', label: `To try${toTry.length ? ` (${toTry.length})` : ''}` },
                { id: 'saved', label: `Saved${saved.length ? ` (${saved.length})` : ''}` },
                // No count here: three counted tabs don't fit a phone, and the stats card below has it.
                { id: 'been', label: 'Been there' },
              ]}
              value={tab}
              onChange={(t) => {
                setTab(t);
                track('my_spots_tab', { tab: t });
              }}
            />
            <LoadState loading={q.loading} error={q.error} />

            {q.data && tab !== 'been' ? (
              <View style={{ gap: Spacing.two }}>
                {pins.length ? (
                  <DirectoryMap
                    pins={pins}
                    height={220}
                    onAction={(a) => {
                      if (a.action === 'expand') {
                        track('my_spots_map', { tab });
                        router.push({
                          pathname: '/directory/map',
                          params: { mine: tab, title: tab === 'saved' ? 'Your saved businesses' : 'Your To try list' },
                        });
                        return;
                      }
                      if (a.slug && a.action !== 'pin') track('directory_map_action', { slug: a.slug, action: a.action, from: `my_spots:${tab}` });
                      runMapAction(a, pins);
                    }}
                  />
                ) : null}
                {listed.length ? (
                  listed.map((s) => <SpotCard key={s.id} spot={s} />)
                ) : tab === 'saved' ? (
                  <Card style={{ gap: Spacing.one }}>
                    <T variant="cardTitle">Nothing saved yet</T>
                    <T variant="small">
                      Tap “＋ Save” on any business in the directory, like a plumber, a dentist or a shop, to keep it handy
                      here.
                    </T>
                  </Card>
                ) : (
                  <Card style={{ gap: Spacing.one }}>
                    <T variant="cardTitle">Nothing to try yet</T>
                    <T variant="small">Tap “＋ To try” on a restaurant or something to do, and it lands here.</T>
                  </Card>
                )}
              </View>
            ) : null}

            {q.data && tab === 'been' ? (
              <View style={{ gap: Spacing.three }}>
                {reviews.length ? (
                  <>
                    <Sticker color={Brand.orange} shadow={Brand.navy}>
                      <View style={styles.stats}>
                        <Stat value={String(reviews.length)} label={reviews.length === 1 ? 'place reviewed' : 'places reviewed'} />
                        <Stat value={`${average.toFixed(1)} ★`} label="your average" />
                        <Stat value={String(visited.size)} label={visited.size === 1 ? 'day out' : 'days out'} />
                      </View>
                    </Sticker>
                    <Field
                      label="Search your reviews"
                      value={search}
                      onChangeText={setSearch}
                      placeholder="A place, a dish, a neighborhood…"
                      autoCorrect={false}
                      clearButtonMode="while-editing"
                    />
                    {groups.map((g) => (
                      <View key={g.day} style={{ gap: Spacing.two }}>
                        <T variant="label">🕓 {g.day === WHILE_AGO ? 'A while ago' : dayLabel(g.day, { weekday: true })}</T>
                        {g.items.map((r) => (
                          <ReviewHistoryCard key={r.id} r={r} />
                        ))}
                      </View>
                    ))}
                    {!groups.length ? <T variant="small">No reviews match that.</T> : null}
                  </>
                ) : (
                  <Card style={{ gap: Spacing.one }}>
                    <T variant="cardTitle">No reviews yet</T>
                    <T variant="small">
                      When you review a place to eat or drink, it shows up here with the day you went, so you can look back on
                      where you’ve been.
                    </T>
                  </Card>
                )}
              </View>
            ) : null}
          </>
        )}
      </Screen>
    </SafeAreaView>
  );
}

function Stat({ value, label }: { value: string; label: string }) {
  return (
    <View style={{ flex: 1, alignItems: 'center' }}>
      <T style={{ fontFamily: Fonts.display, fontSize: 24, lineHeight: 28, color: Brand.navy }}>{value}</T>
      <T variant="small" style={{ color: Brand.navy, textAlign: 'center' }}>
        {label}
      </T>
    </View>
  );
}

/** One review in your history: the place, your stars, price, dish and words. Opens the place's page. */
function ReviewHistoryCard({ r }: { r: MyReview }) {
  const where = [r.category, r.neighborhood].filter(Boolean).join(' · ');
  const body = (
    <>
      <View style={styles.top}>
        <T variant="cardTitle" style={{ flexShrink: 1 }} numberOfLines={2}>
          {r.name}
        </T>
        {r.hidden ? <Tag label="Hidden by staff" tone="blue" /> : null}
      </View>
      {where ? <T variant="small">{where}</T> : null}
      <T style={{ fontFamily: Fonts.display }}>
        <T style={{ color: Brand.orange, fontFamily: Fonts.display }}>{'★'.repeat(r.rating)}</T>
        {'  '}
        {r.price ? <T variant="small">{priceSign(r.price)}</T> : null}
      </T>
      {r.dish ? (
        <T>
          <T style={{ fontFamily: Fonts.display }}>Get the </T>
          {r.dish}
        </T>
      ) : null}
      {r.body ? <T numberOfLines={4}>{r.body}</T> : null}
    </>
  );
  return r.slug ? (
    <PressableCard
      accessibilityRole="link"
      style={{ gap: Spacing.one }}
      onPress={() => router.push({ pathname: '/biz/[slug]', params: { slug: r.slug! } })}>
      {body}
    </PressableCard>
  ) : (
    <Card style={{ gap: Spacing.one }}>{body}</Card>
  );
}

const styles = StyleSheet.create({
  stats: { flexDirection: 'row', gap: Spacing.two },
  top: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two, flexWrap: 'wrap' },
});
