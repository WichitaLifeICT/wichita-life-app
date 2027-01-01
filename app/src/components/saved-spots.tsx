import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Linking, View } from 'react-native';

import { AddToPlanButton } from '@/components/add-to-plan-button';
import { Button, Card, SectionHeader, T } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useQuery } from '@/hooks/use-query';
import { useTrack } from '@/lib/analytics';
import { useAuth, useRequireSignIn } from '@/lib/auth';
import { openDirections } from '@/lib/event-actions';
import { openLink } from '@/lib/links';
import { useFolds } from '@/lib/folds';
import {
  getSavedSpots,
  isSpotSaved,
  onSavedSpotsChanged,
  setSpotSaved,
  type SavedSpot,
  type SpotKind,
  type SpotList,
} from '@/lib/saved-spots';

type From = 'eat_picker' | 'activity_picker' | 'saved_list' | 'business_page';

const LABELS: Record<SpotList, { off: string; on: string; signIn: string }> = {
  to_try: { off: '＋ To try', on: '✓ On your To try list', signIn: 'Sign in to keep a To try list' },
  saved: { off: '＋ Save', on: '✓ Saved', signIn: 'Sign in to save businesses' },
};

/**
 * "＋ To try" on a restaurant or activity adds it to your To try list; "＋ Save" on any other business (a plumber, a
 * dentist, a shop) keeps it in your Saved list. Tapping again takes it back off. Members only.
 */
export function SaveSpotButton({
  kind,
  id,
  name,
  from,
  list = 'to_try',
}: {
  kind: SpotKind;
  id: string;
  name: string;
  from: From;
  list?: SpotList;
}) {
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
      label={saved ? LABELS[list].on : LABELS[list].off}
      onPress={async () => {
        if (!requireSignIn(LABELS[list].signIn)) return;
        const next = !saved;
        setSaved(next);
        try {
          await setSpotSaved(kind, id, next);
          track('spot_saved', { kind, id, name, saved: next, from, list });
        } catch {
          setSaved(!next);
        }
      }}
    />
  );
}

/**
 * A saved spot: what it is, Directions, Website, and its directory page when there is one. To try spots can go in a
 * plan; saved businesses (a plumber, a dentist) get a Call button instead.
 */
export function SpotCard({ spot }: { spot: SavedSpot }) {
  const track = useTrack();
  const opened = (action: 'directions' | 'website' | 'call') => {
    if (spot.kind === 'place') track('eat_opened', { place_id: spot.ref_id, action });
    else if (action !== 'call') track('activity_opened', { activity_id: spot.ref_id, action });
  };
  const saved = spot.list === 'saved';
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
        {saved && spot.phone ? (
          <Button
            small
            tone="red"
            label="Call"
            onPress={() => {
              opened('call');
              Linking.openURL(`tel:${spot.phone!.replace(/[^\d+]/g, '')}`);
            }}
          />
        ) : null}
        {spot.address ? (
          <Button
            small
            tone={saved && spot.phone ? 'ghost' : 'red'}
            label="Directions"
            onPress={() => {
              opened('directions');
              openDirections({ title: spot.name, venue: spot.name, address: spot.address });
            }}
          />
        ) : null}
        {saved ? null : <AddToPlanButton kind={spot.kind} id={spot.ref_id} title={spot.name} />}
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
        <SaveSpotButton kind={spot.kind} id={spot.ref_id} name={spot.name} from="saved_list" list={spot.list} />
      </View>
    </Card>
  );
}

const FIRST = 3;

/**
 * One of your lists, the newest few: To try (places to eat and drink, things to do) or Saved (other businesses, like a
 * plumber or a dentist), kept apart. "See all" opens that tab of Your spots. Shows only once the list has something,
 * unless `empty` gives a hint to show instead.
 */
export function SavedSpotsList({ empty, from, list = 'to_try' }: { empty?: string; from: string; list?: SpotList }) {
  const { session } = useAuth();
  const userId = session?.user.id;
  const q = useQuery(() => (userId ? getSavedSpots() : Promise.resolve([])), [userId]);
  const { refresh } = q;
  useEffect(() => onSavedSpotsChanged(refresh), [refresh]);

  // Tapping the title folds the list away; it stays folded on this device (on every screen that shows it).
  const folds = useFolds('spots');
  const open = folds.isOpen(list);

  const spots = (q.data ?? []).filter((s) => s.list === list);
  if (!userId || (!spots.length && !empty)) return null;
  const shown = spots.slice(0, FIRST);
  const title = list === 'saved' ? '✓ Saved businesses' : '✓ Your To try list';
  return (
    <View style={{ gap: Spacing.two }}>
      <SectionHeader
        title={!open && spots.length ? `${title} (${spots.length})` : title}
        open={open}
        onToggle={() => folds.toggle(list)}
        action={spots.length > FIRST ? `See all ${spots.length}` : 'Your spots'}
        onAction={() => router.push({ pathname: '/my-spots', params: { from, tab: list } })}
      />
      {open ? (
        <>
          {spots.length ? null : <T variant="small">{empty}</T>}
          {shown.map((s) => (
            <SpotCard key={s.id} spot={s} />
          ))}
        </>
      ) : null}
    </View>
  );
}
