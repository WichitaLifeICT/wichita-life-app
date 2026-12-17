import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AddToPlanButton } from '@/components/add-to-plan-button';
import { EventRow } from '@/components/event-row';
import { BackBar, Button, LoadState, Screen, T } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useQuery } from '@/hooks/use-query';
import { useTheme } from '@/hooks/use-theme';
import { useTrack } from '@/lib/analytics';
import { getEventsByIds } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useToggleInterested } from '@/lib/interested';
import { getSavedEventIds } from '@/lib/member';
import { useWebTitle } from '@/lib/web-title';
import type { EventItem } from '@/lib/types';

/** Which push sent them here, for the heading. */
const HEADINGS: Record<string, { title: string; sub: string }> = {
  daily: { title: 'Today in Wichita', sub: 'A few picks for today.' },
  tonight: { title: 'Tonight in Wichita', sub: 'Three picks for tonight.' },
  weekend: { title: 'Your Wichita weekend', sub: 'Picked for you from what you’re into.' },
};

const list = (s?: string) => (s ?? '').split(',').filter(Boolean).slice(0, 6);

/**
 * Where a push that recommends events opens (/picks?ids=…): just those events, each with Interested and
 * Add to plan. `mine` lists their own saved events first ("On your list"), `plans=1` adds a way to their
 * plans, and `q=1` a way to today's question on Today.
 */
export default function PicksScreen() {
  const params = useLocalSearchParams<{ ids?: string; mine?: string; for?: string; plans?: string; q?: string }>();
  const theme = useTheme();
  const track = useTrack();
  const { session } = useAuth();
  const picks = list(params.ids);
  const mine = list(params.mine);
  const heading = HEADINGS[params.for ?? ''] ?? { title: 'Picked for you', sub: '' };
  useWebTitle(heading.title);
  const q = useQuery(() => getEventsByIds([...mine, ...picks]), [params.ids, params.mine]);
  const savedQ = useQuery(async () => (session ? getSavedEventIds() : new Set<string>()), [session?.user.id]);
  const [overrides, setOverrides] = useState<Record<string, boolean>>({});
  const toggleInterested = useToggleInterested();
  const back = () => (router.canGoBack() ? router.back() : router.replace('/'));

  const events = q.data ?? [];
  const onList = events.filter((e) => mine.includes(e.id));
  const picked = events.filter((e) => !mine.includes(e.id));
  useEffect(() => {
    if (q.data) track('picks_viewed', { for: params.for ?? 'unknown', shown: q.data.length, sent: mine.length + picks.length });
    // Once per load.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q.data]);

  const row = (e: EventItem) => {
    const saved = overrides[e.id] ?? savedQ.data?.has(e.id) ?? false;
    const set = (v: boolean) => setOverrides((o) => ({ ...o, [e.id]: v }));
    return (
      <View key={e.id} style={{ gap: Spacing.two }}>
        <EventRow event={e} from="push" />
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two, paddingLeft: Spacing.one }}>
          <Button
            small
            tone={saved ? 'done' : 'navy'}
            label={saved ? '★ Interested' : '☆ Interested'}
            onPress={() => {
              if (toggleInterested(e.id, !saved, () => set(saved))) set(!saved);
            }}
          />
          <AddToPlanButton kind="event" id={e.id} title={e.title} />
        </View>
      </View>
    );
  };

  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: theme.background }}>
      <BackBar onPress={back} />
      <Screen refreshing={q.refreshing} onRefresh={q.refresh}>
        <View style={{ gap: Spacing.one }}>
          <T variant="heading">{heading.title}</T>
          {heading.sub ? <T variant="small">{heading.sub}</T> : null}
        </View>
        {params.q === '1' ? <Button full tone="orange" label="Answer today’s question" onPress={() => router.replace('/')} /> : null}
        <LoadState
          loading={q.loading}
          error={q.error}
          empty={q.data && !q.data.length ? 'These picks have already happened. Here’s what’s on now.' : undefined}
        />
        {onList.length ? (
          <View style={{ gap: Spacing.three }}>
            <T variant="title">On your list</T>
            {onList.map(row)}
          </View>
        ) : null}
        {picked.length ? (
          <View style={{ gap: Spacing.three }}>
            {onList.length ? <T variant="title">Also picked for you</T> : null}
            {picked.map(row)}
          </View>
        ) : null}
        <View style={{ gap: Spacing.two, marginTop: Spacing.two }}>
          {params.plans === '1' ? <Button full tone="ghost" label="Your plans" onPress={() => router.push('/plans')} /> : null}
          <Button full tone="red" label="See everything on the calendar" onPress={() => router.replace('/events')} />
        </View>
      </Screen>
    </SafeAreaView>
  );
}
