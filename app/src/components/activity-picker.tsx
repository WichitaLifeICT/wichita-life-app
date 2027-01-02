import { useState } from 'react';
import { View } from 'react-native';

import { AddToPlanButton } from '@/components/add-to-plan-button';
import { SaveSpotButton } from '@/components/saved-spots';
import { Button, Card, Chip, FilterToggle, Sticker, T } from '@/components/ui';
import { Brand, Fonts, Spacing } from '@/constants/theme';
import { useQuery } from '@/hooks/use-query';
import { useTheme } from '@/hooks/use-theme';
import { useTrack } from '@/lib/analytics';
import { ACTIVITY_KINDS, getActivities, randomActivity, seasonalNow, type Activity, type ActivityKind } from '@/lib/activities';
import { openDirections } from '@/lib/event-actions';
import { openLink } from '@/lib/links';

/** "What should we do?": a random thing to do around town, optionally of one kind. */
/** `filters` opens with the kind chips showing (its own page, reached from Today's Filter button). */
export function ActivityPicker({ filters = false }: { filters?: boolean } = {}) {
  const theme = useTheme();
  const track = useTrack();
  // The kind chips stay folded away until they tap Filter by type.
  const [filtersOpen, setFiltersOpen] = useState(filters);
  const q = useQuery(getActivities, [], { cacheKey: 'activities' });
  const list = q.data ?? [];
  const [kinds, setKinds] = useState<(ActivityKind | 'season')[]>([]);
  const [pick, setPick] = useState<Activity | null>();
  const [shown, setShown] = useState<string[]>([]);

  const roll = () => {
    // Don't repeat a spot until we've run out.
    const again = Boolean(pick);
    let next = randomActivity(list, kinds, again ? shown : []);
    let seen = again ? shown : [];
    if (!next && seen.length) {
      seen = pick ? [pick.id] : [];
      next = randomActivity(list, kinds, seen);
    }
    setPick(next);
    setShown(next ? [...seen, next.id] : seen);
    track('activity_picked', { kind: kinds.length ? kinds.join(',') : 'any', again, ...(next ? { activity_id: next.id } : {}) });
  };

  // Tap kinds to add or remove them; Anything clears them all (same as Where should I eat?).
  const choose = (id: ActivityKind | 'season' | null) => {
    setKinds((k) => (id === null ? [] : k.includes(id) ? k.filter((x) => x !== id) : [...k, id]));
    setPick(undefined);
    setShown([]);
  };

  return (
    <View style={{ gap: Spacing.two }}>
      {/* Wichita Navy with a Wichita Strawberry shadow (brand manual secondary palette). */}
      <Sticker color={Brand.navy} shadow="#F16C7A">
        <T variant="label" color="#FCC172">
          Bored?
        </T>
        <T variant="title" color={Brand.white}>
          What should we do? 🎳
        </T>
        <T color={Brand.white}>Golf, bowling, arcades, museums, classes, the zoo and more around town.</T>
        <FilterToggle label="Filter by type" open={filtersOpen} count={kinds.length} onPress={() => setFiltersOpen((o) => !o)} />
        {filtersOpen ? (
          <>
            <T variant="small" color={Brand.white} style={{ fontFamily: Fonts.display }}>
              In the mood for… (pick any)
            </T>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two }}>
              <Chip label="Anything" active={!kinds.length} onPress={() => choose(null)} />
              {seasonalNow(list).length ? (
                <Chip label="📅 In season now" active={kinds.includes('season')} onPress={() => choose('season')} />
              ) : null}
              {/* Only kinds with somewhere on the list (a new kind shows once spots are tagged with it). */}
              {ACTIVITY_KINDS.filter((k) => list.some((a) => a.kinds.includes(k.id))).map((k) => (
                <Chip key={k.id} label={k.label} active={kinds.includes(k.id)} onPress={() => choose(k.id)} />
              ))}
            </View>
          </>
        ) : null}
        <Button tone="orange" label={pick ? 'Pick again' : 'Pick for me'} disabled={!list.length} onPress={roll} />
      </Sticker>

      {pick === null ? (
        <Card>
          <T>Nothing on our list for that right now. Try {kinds.length > 1 ? 'other picks' : 'another one'}.</T>
        </Card>
      ) : null}

      {pick ? (
        <Card style={{ gap: Spacing.one, borderColor: theme.outline, borderWidth: 2 }}>
          <T variant="small">{ACTIVITY_KINDS.filter((k) => pick.kinds.includes(k.id)).map((k) => k.label).join(' · ')}</T>
          <T variant="heading" style={{ fontSize: 24, lineHeight: 30 }}>
            {pick.name}
          </T>
          <T>{pick.blurb}</T>
          <T variant="small">{pick.address}</T>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two, marginTop: Spacing.one }}>
            <Button
              small
              tone="red"
              label="Let’s go · Directions"
              onPress={() => {
                track('activity_opened', { activity_id: pick.id, action: 'directions' });
                openDirections({ title: pick.name, venue: pick.name, address: pick.address });
              }}
            />
            <AddToPlanButton kind="activity" id={pick.id} title={pick.name} />
            <SaveSpotButton kind="activity" id={pick.id} name={pick.name} from="activity_picker" />
            {pick.website ? (
              <Button
                small
                tone="ghost"
                label="Website ↗"
                onPress={() => {
                  track('activity_opened', { activity_id: pick.id, action: 'website' });
                  openLink(pick.website!);
                }}
              />
            ) : null}
          </View>
        </Card>
      ) : null}
    </View>
  );
}
