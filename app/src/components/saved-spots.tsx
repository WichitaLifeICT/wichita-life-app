import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { View } from 'react-native';

import { AddToPlanButton } from '@/components/add-to-plan-button';
import { Button, Card, SectionHeader, T } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useQuery } from '@/hooks/use-query';
import { useTrack } from '@/lib/analytics';
import { useAuth, useRequireSignIn } from '@/lib/auth';
import { openDirections } from '@/lib/event-actions';
import { openLink } from '@/lib/links';
import { getSavedSpots, isSpotSaved, onSavedSpotsChanged, setSpotSaved, type SavedSpot, type SpotKind } from '@/lib/saved-spots';

type From = 'eat_picker' | 'activity_picker' | 'saved_list' | 'business_page';

/** "＋ To try" on a restaurant or activity adds it to your To try list; "✓ To try" taps it back off. Members only. */
export function SaveSpotButton({ kind, id, name, from }: { kind: SpotKind; id: string; name: string; from: From }) {
  const { session } = useAuth();
  const requireSignIn = useRequireSignIn();
  const track = useTrack();
  // Keyed by the spot, so a new pick starts as not saved until its check comes back.
  const key = `${kind}:${id}`;
  const [state, setState] = useState<{ key: string; saved: boolean }>();
  const saved = Boolean(session) && state?.key === key && state.saved;
  const setSaved = (on: boolean) => setState({ key, saved: on });

  useEffect(() => {
    if (!session) return;
    let live = true;
    isSpotSaved(kind, id).then(
      (on) => live && setState({ key: `${kind}:${id}`, saved: on }),
      () => {},
    );
    return () => {
      live = false;
    };
  }, [kind, id, session]);

  return (
    <Button
      small
      tone="ghost"
      label={saved ? '✓ On your To try list' : '＋ To try'}
      onPress={async () => {
        if (!requireSignIn('Sign in to keep a To try list')) return;
        const next = !saved;
        setSaved(next);
        try {
          await setSpotSaved(kind, id, next);
          track('spot_saved', { kind, id, name, saved: next, from });
        } catch {
          setSaved(!next);
        }
      }}
    />
  );
}

/** A spot on your To try list: what it is, Directions, Add to plan, Website, and its directory page when there is one. */
export function SpotCard({ spot }: { spot: SavedSpot }) {
  const track = useTrack();
  const opened = (action: 'directions' | 'website') =>
    spot.kind === 'place'
      ? track('eat_opened', { place_id: spot.ref_id, action })
      : track('activity_opened', { activity_id: spot.ref_id, action });
  return (
    <Card style={{ gap: Spacing.one }}>
      {spot.slug ? (
        <T
          variant="cardTitle"
          accessibilityRole="link"
          onPress={() => router.push({ pathname: '/biz/[slug]', params: { slug: spot.slug! } })}>
          {spot.name} ›
        </T>
      ) : (
        <T variant="cardTitle">{spot.name}</T>
      )}
      {spot.about ? (
        <T variant="small" numberOfLines={2}>
          {spot.about}
        </T>
      ) : null}
      {spot.address ? <T variant="small">{spot.address}</T> : null}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two, marginTop: Spacing.one }}>
        {spot.address ? (
          <Button
            small
            tone="red"
            label="Directions"
            onPress={() => {
              opened('directions');
              openDirections({ title: spot.name, venue: spot.name, address: spot.address });
            }}
          />
        ) : null}
        <AddToPlanButton kind={spot.kind} id={spot.ref_id} title={spot.name} />
        {spot.website ? (
          <Button
            small
            tone="ghost"
            label="Website ↗"
            onPress={() => {
              opened('website');
              openLink(spot.website!);
            }}
          />
        ) : null}
        <SaveSpotButton kind={spot.kind} id={spot.ref_id} name={spot.name} from="saved_list" />
      </View>
    </Card>
  );
}

const FIRST = 3;

/**
 * Your To try list: the newest few, with "See all" opening Your spots (the whole list and your review history). On
 * Explore it only shows once you've saved something (`empty` unset); Account shows a hint instead.
 */
export function SavedSpotsList({ empty, from }: { empty?: string; from: string }) {
  const { session } = useAuth();
  const userId = session?.user.id;
  const q = useQuery(() => (userId ? getSavedSpots() : Promise.resolve([])), [userId]);
  const { refresh } = q;
  useEffect(() => onSavedSpotsChanged(refresh), [refresh]);

  const spots = q.data ?? [];
  if (!userId || (!spots.length && !empty)) return null;
  const shown = spots.slice(0, FIRST);
  return (
    <View style={{ gap: Spacing.two }}>
      <SectionHeader
        title="✓ Your To try list"
        action={spots.length > FIRST ? `See all ${spots.length}` : 'Your spots'}
        onAction={() => router.push({ pathname: '/my-spots', params: { from } })}
      />
      {spots.length ? null : <T variant="small">{empty}</T>}
      {shown.map((s) => (
        <SpotCard key={s.id} spot={s} />
      ))}
    </View>
  );
}
