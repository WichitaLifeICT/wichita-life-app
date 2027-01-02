import { router, useIsFocused } from 'expo-router';
import { useEffect, useRef, useState, type ComponentRef, type ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, View, type NativeScrollEvent, type NativeSyntheticEvent, PixelRatio } from 'react-native';

import { Button, T } from '@/components/ui';
import { Brand, Radius, Spacing } from '@/constants/theme';
import { useQuery } from '@/hooks/use-query';
import { useTheme } from '@/hooks/use-theme';
import { useTrack } from '@/lib/analytics';
import { getActivities, randomActivity, type Activity } from '@/lib/activities';
import { openDirections } from '@/lib/event-actions';
import { errorMessage } from '@/lib/format';
import { cuisineLabel, type Place } from '@/lib/places';
import { supabase } from '@/lib/supabase';
import { countLabel, viewFor, type WeeklyKind } from '@/lib/weekly';

type SlideId = 'directory' | 'eat' | 'do' | 'deals';
type Spot = Pick<Place, 'id' | 'name' | 'kind' | 'cuisine' | 'address'> & { slug: string | null };

const ROTATE_MS = 6500;

/** A random local restaurant for the Today card, with its directory page's slug. */
async function randomSpot(skip: string[]): Promise<Spot | null> {
  if (!supabase) throw new Error('Supabase is not connected yet.');
  const { data, error } = await supabase
    .rpc('random_place_in', { want_categories: [], local_only: true, skip })
    .select('id, name, kind, cuisine, address, slug');
  if (error) throw error;
  return (data as Spot[])[0] ?? null;
}

/**
 * The top card on Today: the business directory, "Where should I eat?", "What should we do?" and today's happy hours
 * and deals, taking turns in one spot. Every slide stretches to the tallest one showing now (no measuring, so it
 * shrinks back too), so the card never changes size as it turns. It turns by itself until they swipe or tap something, and the pickers work
 * right on the card.
 */
export function TodaySpotlight({
  directoryTotal,
  weeklyToday,
}: {
  /** Businesses in the directory; null leaves the directory slide out (directory not open to them). */
  directoryTotal: number | null;
  /** Happy hours, trivia and other regulars still to come today, by kind, most first. */
  weeklyToday: [WeeklyKind, number][];
}) {
  const theme = useTheme();
  const track = useTrack();
  const focused = useIsFocused();
  const scroller = useRef<ComponentRef<typeof ScrollView>>(null);
  const [width, setWidth] = useState(0);
  const [index, setIndex] = useState(0);
  // Once they swipe or tap, the card stays put.
  const [held, setHeld] = useState(false);

  const slides: SlideId[] = [...(directoryTotal != null ? (['directory'] as const) : []), 'eat', 'do', 'deals'];
  const count = slides.length;

  // Where should I eat?
  const [spot, setSpot] = useState<Spot | null>();
  const [spotsShown, setSpotsShown] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [eatError, setEatError] = useState<string>();
  // What should we do?
  const activities = useQuery(getActivities, [], { cacheKey: 'activities' });
  const [activity, setActivity] = useState<Activity | null>();
  const [doShown, setDoShown] = useState<string[]>([]);

  const go = (i: number, animated = true) => {
    setIndex(i);
    scroller.current?.scrollTo({ x: i * width, animated });
  };

  // The directory slide arrives a moment after the rest: start again from the first slide when the set changes.
  const [seenCount, setSeenCount] = useState(count);
  if (seenCount !== count) {
    setSeenCount(count);
    if (!held) setIndex(0);
  }
  useEffect(() => {
    if (!held && width) scroller.current?.scrollTo({ x: 0, animated: false });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [count, width]);

  useEffect(() => {
    if (held || !focused || !width || count < 2) return;
    const t = setTimeout(() => go((index + 1) % count), ROTATE_MS);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [held, focused, width, count, index]);

  const hold = () => setHeld(true);
  const onScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    if (!width) return;
    const i = Math.round(e.nativeEvent.contentOffset.x / width);
    if (i !== index && i >= 0 && i < count) setIndex(i);
  };

  const pickSpot = async () => {
    hold();
    setBusy(true);
    setEatError(undefined);
    const again = Boolean(spot);
    try {
      let next = await randomSpot(again ? spotsShown : []);
      if (!next && again) next = await randomSpot([]);
      setSpot(next);
      setSpotsShown((s) => (next ? [...(again ? s : []), next.id] : s));
      track('eat_picked', { category: 'any', local_only: true, again, ...(next ? { place_id: next.id } : {}) });
      track('today_carousel', { slide: 'eat', action: 'pick' });
    } catch (e) {
      setEatError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  const pickActivity = () => {
    hold();
    const list = activities.data ?? [];
    const again = Boolean(activity);
    let seen = again ? doShown : [];
    let next = randomActivity(list, [], seen);
    if (!next && seen.length) {
      seen = activity ? [activity.id] : [];
      next = randomActivity(list, [], seen);
    }
    setActivity(next);
    setDoShown(next ? [...seen, next.id] : seen);
    track('activity_picked', { kind: 'any', again, ...(next ? { activity_id: next.id } : {}) });
    track('today_carousel', { slide: 'do', action: 'pick' });
  };

  const open = (slide: SlideId, action: 'open' | 'more' | 'claim', to: Parameters<typeof router.push>[0]) => {
    hold();
    track('today_carousel', { slide, action });
    router.push(to);
  };

  const deals = weeklyToday.filter(([k]) => viewFor(k) === 'deals');
  const dealsLine = (deals.length ? deals : weeklyToday)
    .slice(0, 2)
    .map(([k, n]) => countLabel(k, n))
    .join(' · ');

  const render = (id: SlideId): ReactNode => {
    switch (id) {
      case 'directory':
        return (
          <Slide color={Brand.blue} shadow={Brand.orange} ink={theme.ink}>
            <T variant="label" color="#EAF0FA">
              Wichita Business Directory
            </T>
            <T variant="title" color={Brand.white} numberOfLines={1}>
              🏪 Find any Wichita business
            </T>
            <Body>
              <T variant="small" color="#EAF0FA" numberOfLines={2}>
                {directoryTotal!.toLocaleString('en-US')} local businesses, from taco shops to plumbers, with hours, reviews
                and a map.
              </T>
            </Body>
            <Buttons>
              <Button small
                tone="orange"
                label="Browse businesses"
                onPress={() => {
                  track('directory_opened_from', { from: 'today' });
                  open('directory', 'open', '/directory');
                }}
              />
              <Button small
                tone="ghost"
                label="Claim yours"
                onPress={() => {
                  track('directory_get_featured', { from: 'today' });
                  open('directory', 'claim', '/directory/add');
                }}
              />
            </Buttons>
          </Slide>
        );
      case 'eat':
        return (
          <Slide color={Brand.redText} shadow={Brand.orange} ink={theme.ink}>
            <T variant="label" color="#FFE3DC">
              Can’t decide?
            </T>
            <T variant="title" color={Brand.white} numberOfLines={1}>
              Where should I eat? 🎲
            </T>
            <Body>
              {spot ? (
                <>
                  <T variant="cardTitle" color={Brand.white} numberOfLines={1}>
                    {spot.name}
                  </T>
                  <T variant="small" color="#FFE3DC" numberOfLines={1}>
                    {[cuisineLabel(spot), spot.address?.replace(/, (Wichita, )?KS.*$/i, '')].filter(Boolean).join(' · ')}
                  </T>
                </>
              ) : (
                <T variant="small" color="#FFE3DC" numberOfLines={2}>
                  {eatError ??
                    (spot === null
                      ? 'Nothing came up. Try again in a moment.'
                      : 'One tap picks a local restaurant for you. No chains, just Wichita spots.')}
                </T>
              )}
            </Body>
            <Buttons>
              <Button small tone="orange" label={busy ? 'Picking…' : spot ? 'Pick again' : 'Pick for me'} disabled={busy} onPress={pickSpot} />
              {spot ? (
                <Button small
                  tone="ghost"
                  label={spot.slug ? 'See it' : 'Directions'}
                  onPress={() =>
                    spot.slug
                      ? open('eat', 'open', { pathname: '/biz/[slug]', params: { slug: spot.slug } })
                      : (track('today_carousel', { slide: 'eat', action: 'open' }),
                        openDirections({ title: spot.name, venue: spot.name, address: spot.address ?? '' }))
                  }
                />
              ) : (
                <Button small tone="ghost" label="Filter by food" onPress={() => open('eat', 'more', '/eat')} />
              )}
            </Buttons>
          </Slide>
        );
      case 'do':
        return (
          <Slide color={Brand.navy} shadow="#F16C7A" ink={theme.ink}>
            <T variant="label" color="#FCC172">
              Bored?
            </T>
            <T variant="title" color={Brand.white} numberOfLines={1}>
              What should we do? 🎳
            </T>
            <Body>
              {activity ? (
                <>
                  <T variant="cardTitle" color={Brand.white} numberOfLines={1}>
                    {activity.name}
                  </T>
                  <T variant="small" color="#EAF0FA" numberOfLines={1}>
                    {activity.blurb}
                  </T>
                </>
              ) : (
                <T variant="small" color="#EAF0FA" numberOfLines={2}>
                  {activity === null
                    ? 'Nothing came up. Try again.'
                    : 'Golf, bowling, arcades, museums, the zoo and more around town. We’ll pick one.'}
                </T>
              )}
            </Body>
            <Buttons>
              <Button small
                tone="orange"
                label={activity ? 'Pick again' : 'Pick for me'}
                disabled={!activities.data?.length}
                onPress={pickActivity}
              />
              {activity ? (
                <Button small
                  tone="ghost"
                  label="Directions"
                  onPress={() => {
                    hold();
                    track('activity_opened', { activity_id: activity.id, action: 'directions' });
                    track('today_carousel', { slide: 'do', action: 'open' });
                    openDirections({ title: activity.name, venue: activity.name, address: activity.address });
                  }}
                />
              ) : (
                <Button small tone="ghost" label="Filter by type" onPress={() => open('do', 'more', '/things-to-do')} />
              )}
            </Buttons>
          </Slide>
        );
      case 'deals':
        return (
          <Slide color={Brand.green} shadow={Brand.navy} ink={theme.ink}>
            <T variant="label" color="#E0F1E5">
              Happy hours & daily deals
            </T>
            <T variant="title" color={Brand.white} numberOfLines={1}>
              🍻 Where’s the deal today?
            </T>
            <Body>
              <T variant="small" color="#E0F1E5" numberOfLines={2}>
                {dealsLine ? `Still to come today: ${dealsLine}.` : 'Every happy hour and daily special in town, in one list.'}
              </T>
            </Body>
            <Buttons>
              <Button small
                tone="orange"
                label="See today’s deals"
                onPress={() =>
                  open('deals', 'open', {
                    pathname: '/events',
                    params: { view: deals.length || !weeklyToday.length ? 'deals' : viewFor(weeklyToday[0][0]) },
                  })
                }
              />
            </Buttons>
          </Slide>
        );
    }
  };

  return (
    <View onLayout={(e) => setWidth(Math.round(e.nativeEvent.layout.width))} style={{ gap: Spacing.two }}>
      {width ? (
        <ScrollView
          ref={scroller}
          horizontal
          pagingEnabled
          showsHorizontalScrollIndicator={false}
          scrollEventThrottle={32}
          onScroll={onScroll}
          onScrollBeginDrag={() => {
            if (!held) track('today_carousel', { slide: slides[index], action: 'swipe' });
            hold();
          }}
          contentContainerStyle={{ alignItems: 'stretch' }}>
          {slides.map((id) => (
            <View key={id} style={{ width }}>
              {render(id)}
            </View>
          ))}
        </ScrollView>
      ) : null}
      {count > 1 ? (
        <View style={styles.dots} accessibilityRole="tablist">
          {slides.map((id, i) => (
            <Pressable
              key={id}
              accessibilityRole="tab"
              accessibilityState={{ selected: i === index }}
              accessibilityLabel={`Card ${i + 1} of ${count}`}
              hitSlop={8}
              onPress={() => {
                hold();
                go(i);
              }}>
              <View style={[styles.dot, { backgroundColor: theme.ink, opacity: i === index ? 1 : 0.25 }, i === index && styles.dotOn]} />
            </Pressable>
          ))}
        </View>
      ) : null}
    </View>
  );
}

/** A sticker-style card (like ui's Sticker) that fills the slide's full height. */
function Slide({ color, shadow, ink, children }: { color: string; shadow: string; ink: string; children: ReactNode }) {
  return (
    <View style={styles.wrap}>
      <View style={[styles.shadow, { backgroundColor: shadow }]} />
      <View style={[styles.body, { backgroundColor: color, borderColor: ink }]}>{children}</View>
    </View>
  );
}

/** The slide's text: always two lines tall, so every slide is the same compact size. */
function Body({ children }: { children: ReactNode }) {
  return <View style={{ minHeight: Math.ceil(36 * PixelRatio.getFontScale()), justifyContent: 'center' }}>{children}</View>;
}

/** The slide's buttons: one row of small buttons, kept at the bottom so every slide lines up. */
function Buttons({ children }: { children: ReactNode }) {
  return <View style={styles.buttons}>{children}</View>;
}

const styles = StyleSheet.create({
  wrap: { flex: 1, marginRight: 6, marginBottom: 6 },
  shadow: { position: 'absolute', top: 6, left: 6, right: -6, bottom: -6, borderRadius: Radius.sticker },
  body: { flex: 1, borderWidth: 2, borderRadius: Radius.sticker, paddingVertical: Spacing.three, paddingHorizontal: Spacing.three + 2, gap: Spacing.one + 2 },
  buttons: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two, marginTop: 'auto', paddingTop: Spacing.one + 2 },
  dots: { flexDirection: 'row', justifyContent: 'center', gap: Spacing.two },
  dot: { width: 8, height: 8, borderRadius: 4 },
  dotOn: { width: 20 },
});
