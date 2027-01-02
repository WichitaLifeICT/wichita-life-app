import { router } from 'expo-router';
import { useRef, useState } from 'react';
import { Switch, View } from 'react-native';

import { AddToPlanButton } from '@/components/add-to-plan-button';
import { SaveSpotButton } from '@/components/saved-spots';
import { Button, Card, Chip, FilterToggle, Sticker, T, Tag } from '@/components/ui';
import { Brand, Fonts, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { useTrack } from '@/lib/analytics';
import { openDirections } from '@/lib/event-actions';
import { errorMessage } from '@/lib/format';
import { openLink } from '@/lib/links';
import { cuisineLabel, EAT_CATEGORIES, randomPlace, type Place } from '@/lib/places';

/** "Where should I eat?": a random local spot, from any of the cuisines picked (or anything). */
/** `filters` opens with the cuisine chips showing (its own page, reached from Today's Filter button). */
export function EatPicker({ filters = false }: { filters?: boolean } = {}) {
  const theme = useTheme();
  const track = useTrack();
  const [categories, setCategories] = useState<string[]>([]);
  const [localOnly, setLocalOnly] = useState(true);
  // The cuisine chips stay folded away until they tap Filter by food.
  const [filtersOpen, setFiltersOpen] = useState(filters);
  const [place, setPlace] = useState<Place | null>();
  const [shown, setShown] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  // Each pick gets a number; a slow answer to an older pick (before they changed cuisines or the
  // Local switch) is ignored instead of showing up late.
  const latest = useRef(0);

  const pick = async (again = false) => {
    const ask = ++latest.current;
    setBusy(true);
    setError(undefined);
    try {
      // Don't repeat a place until we've run out.
      let next = await randomPlace(categories, localOnly, again ? shown : []);
      if (!next && again && shown.length) next = await randomPlace(categories, localOnly, []);
      if (ask !== latest.current) return;
      setPlace(next);
      setShown((s) => (next ? [...(again ? s : []), next.id] : s));
      track('eat_picked', {
        category: categories.length ? categories.join(',') : 'any',
        local_only: localOnly,
        again,
        ...(next ? { place_id: next.id } : {}),
      });
    } catch (e) {
      if (ask === latest.current) setError(errorMessage(e));
    } finally {
      if (ask === latest.current) setBusy(false);
    }
  };

  // Tap cuisines to add or remove them; Anything clears them all.
  const choose = (id: string | null) => {
    setCategories((c) => (id === null ? [] : c.includes(id) ? c.filter((x) => x !== id) : [...c, id]));
    latest.current++;
    setBusy(false);
    setPlace(undefined);
    setShown([]);
  };

  return (
    <View style={{ gap: Spacing.two }}>
      <Sticker color={Brand.redText} shadow={Brand.orange}>
        <T variant="label" color="#FFE3DC">
          Can’t decide?
        </T>
        <T variant="title" color={Brand.white}>
          Where should I eat? 🎲
        </T>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.two }}>
          <Switch
            accessibilityLabel="Local spots only"
            value={localOnly}
            onValueChange={(v) => {
              setLocalOnly(v);
              latest.current++;
              setBusy(false);
              setPlace(undefined);
              setShown([]);
            }}
            trackColor={{ true: Brand.orange, false: '#F2A79B' }}
            thumbColor={Brand.white}
          />
          <T color={Brand.white}>Local spots only, no chains</T>
        </View>
        {/* The cuisines sit inside the card, above the button, so it reads as one step: pick, then roll. */}
        <FilterToggle label="Filter by food" open={filtersOpen} count={categories.length} onPress={() => setFiltersOpen((o) => !o)} />
        {filtersOpen ? (
          <>
            <T variant="small" color={Brand.white} style={{ fontFamily: Fonts.display }}>
              In the mood for… (pick any)
            </T>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two }}>
              <Chip label="Anything" active={!categories.length} onPress={() => choose(null)} />
              {EAT_CATEGORIES.map((c) => (
                <Chip key={c.id} label={c.label} active={categories.includes(c.id)} onPress={() => choose(c.id)} />
              ))}
            </View>
          </>
        ) : null}
        <Button tone="orange" label={busy ? 'Picking…' : place ? 'Pick again' : 'Pick for me'} disabled={busy} onPress={() => pick(Boolean(place))} />
      </Sticker>

      {error ? <T color={theme.link}>{error}</T> : null}

      {place === null ? (
        <Card>
          <T>Nothing on our list for that yet. Try {categories.length > 1 ? 'other cuisines' : 'another cuisine'}{localOnly ? ' or turn off Local spots only' : ''}.</T>
        </Card>
      ) : place ? (
        <Card style={{ gap: Spacing.one, borderColor: theme.outline, borderWidth: 2 }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: Spacing.two }}>
            <T variant="small" style={{ flex: 1 }}>
              {cuisineLabel(place)}
            </T>
            {place.local_pick ? <Tag label="★ Local pick" /> : null}
          </View>
          <T variant="heading" style={{ fontSize: 24, lineHeight: 30 }}>
            {place.name}
          </T>
          {place.address ? <T variant="small">{place.address}</T> : null}
          {place.note ? (
            <T style={{ fontStyle: 'italic' }} color={theme.heading}>
              “{place.note}”
            </T>
          ) : null}
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two, marginTop: Spacing.one }}>
            <Button
              small
              tone="red"
              label="Let’s go · Directions"
              onPress={() => {
                track('eat_opened', { place_id: place.id, action: 'directions' });
                openDirections({ title: place.name, venue: place.name, address: place.address });
              }}
            />
            <AddToPlanButton kind="place" id={place.id} title={place.name} />
            <SaveSpotButton kind="place" id={place.id} name={place.name} from="eat_picker" />
            {place.website ? (
              <Button
                small
                tone="ghost"
                label="Website ↗"
                onPress={() => {
                  track('eat_opened', { place_id: place.id, action: 'website' });
                  openLink(place.website!);
                }}
              />
            ) : null}
          </View>
          <T
            variant="small"
            color={theme.link}
            style={{ marginTop: Spacing.one }}
            onPress={() => router.push({ pathname: '/feedback', params: { from: `place:${place.name}` } })}>
            Closed or wrong? Tell us
          </T>
        </Card>
      ) : null}
    </View>
  );
}
