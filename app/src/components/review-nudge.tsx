import AsyncStorage from '@react-native-async-storage/async-storage';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { View } from 'react-native';

import { SeenOnce } from '@/components/seen';
import { Button, Sticker, T } from '@/components/ui';
import { Brand, Spacing } from '@/constants/theme';
import { useQuery } from '@/hooks/use-query';
import { useTrack } from '@/lib/analytics';
import { useAuth } from '@/lib/auth';
import { getMySpots, type SavedSpot } from '@/lib/saved-spots';

const DAY_MS = 24 * 60 * 60_000;
/** Ask once a place has been on To try this long (long enough to have gone). */
const ASK_AFTER_DAYS = 3;
/** "Not yet" asks about that place again after this long. */
const SNOOZE_DAYS = 7;
const SNOOZE_KEY = 'wl.reviewNudge.snoozed';

type Snoozed = Record<string, number>;

async function readSnoozed(): Promise<Snoozed> {
  try {
    return JSON.parse((await AsyncStorage.getItem(SNOOZE_KEY)) ?? '{}') as Snoozed;
  } catch {
    return {};
  }
}

/** The place to ask about: the oldest food spot on To try, there a few days, not reviewed and not snoozed. */
export function pickNudge(spots: SavedSpot[], reviewed: Set<string>, snoozed: Snoozed, now: number) {
  return (
    spots
      .filter(
        (s) =>
          s.kind === 'place' &&
          s.list === 'to_try' &&
          !!s.slug &&
          !!s.saved_at &&
          now - Date.parse(s.saved_at) >= ASK_AFTER_DAYS * DAY_MS &&
          !reviewed.has(s.ref_id) &&
          (snoozed[s.ref_id] ?? 0) < now,
      )
      .sort((a, b) => Date.parse(a.saved_at!) - Date.parse(b.saved_at!))[0] ?? null
  );
}

/**
 * On Today, for members with a restaurant on their To try list for a few days that they haven't reviewed: "Been to
 * ___ yet?" Rate it opens the review form on its page; Not yet asks again in a week.
 */
export function ReviewNudge() {
  const track = useTrack();
  const { session } = useAuth();
  const userId = session?.user.id;
  const [now] = useState(() => Date.now());
  const [snoozed, setSnoozed] = useState<Snoozed>();
  useEffect(() => {
    readSnoozed().then(setSnoozed, () => setSnoozed({}));
  }, []);
  const q = useQuery(() => (userId ? getMySpots().catch(() => null) : Promise.resolve(null)), [userId]);
  const [hidden, setHidden] = useState(false);
  if (!q.data || !snoozed || hidden) return null;
  const spot = pickNudge(q.data.spots, new Set(q.data.reviews.map((r) => r.place_id)), snoozed, now);
  if (!spot) return null;
  const days = Math.floor((now - Date.parse(spot.saved_at!)) / DAY_MS);

  const later = () => {
    track('review_nudge', { action: 'later', slug: spot.slug!, days });
    setHidden(true);
    const next = { ...snoozed, [spot.ref_id]: now + SNOOZE_DAYS * DAY_MS };
    // Forget snoozes that ran out, so the list stays small.
    for (const [id, until] of Object.entries(next)) if (until < now) delete next[id];
    AsyncStorage.setItem(SNOOZE_KEY, JSON.stringify(next)).catch(() => {});
  };

  return (
    <SeenOnce seenKey={`review-nudge-${spot.ref_id}`} onSeen={() => track('review_nudge', { action: 'shown', slug: spot.slug!, days })}>
      <Sticker color={Brand.white} shadow={Brand.orange}>
        <T variant="label" color={Brand.redText}>
          From your To try list
        </T>
        <T variant="title" color={Brand.navy}>
          🍽️ Been to {spot.name} yet?
        </T>
        <T variant="small" color={Brand.navy}>
          You added it {days >= 14 ? `${Math.floor(days / 7)} weeks` : `${days} days`} ago. If you went, rate it and say what to order, so
          the next person knows.
        </T>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two }}>
          <Button
            tone="orange"
            label="Rate it"
            onPress={() => {
              track('review_nudge', { action: 'rate', slug: spot.slug!, days });
              router.push({ pathname: '/biz/[slug]', params: { slug: spot.slug!, review: '1' } });
            }}
          />
          <Button tone="ghost" label="Not yet" onPress={later} />
        </View>
      </Sticker>
    </SeenOnce>
  );
}
