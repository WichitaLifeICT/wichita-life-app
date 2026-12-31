import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { MusicianCard, useSubmitMusician } from '@/components/musicians';
import { BackBar, Button, Card, Chip, ChipRow, Field, LoadState, Screen, T } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useQuery } from '@/hooks/use-query';
import { useTheme } from '@/hooks/use-theme';
import { useTrack } from '@/lib/analytics';
import { useAuth } from '@/lib/auth';
import { GENRE_GROUPS, getLocalMusicians } from '@/lib/musicians';
import { useWebTitle } from '@/lib/web-title';

/** Folds accents and case so "Beyonce" finds "Beyoncé". */
const fold = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();

/**
 * Wichita-area bands and artists, A to Z, with what they play, a line about them, their socials and music, and
 * their next show on our calendar. Search, a genre filter, "Playing soon", and a way to suggest one we're missing.
 */
export default function MusiciansScreen() {
  const theme = useTheme();
  const track = useTrack();
  const submit = useSubmitMusician();
  const { session } = useAuth();
  const q = useQuery(getLocalMusicians, [session?.user.id]);
  const [genre, setGenre] = useState<string | null>(null);
  const [soon, setSoon] = useState(false);
  const [query, setQuery] = useState('');
  useWebTitle('Wichita local musicians');
  const back = () => (router.canGoBack() ? router.back() : router.replace('/events'));

  const all = q.data;
  const genres = useMemo(() => GENRE_GROUPS.filter((g) => all?.some((m) => m.genre_group === g)), [all]);
  const shown = useMemo(() => {
    const words = fold(query).split(/\s+/).filter(Boolean);
    return (all ?? []).filter((m) => {
      if (genre && m.genre_group !== genre) return false;
      if (soon && !m.next_show) return false;
      if (!words.length) return true;
      const hay = fold([m.name, m.genre, m.genre_group, m.hometown, m.description].filter(Boolean).join(' '));
      return words.every((w) => hay.includes(w));
    });
  }, [all, genre, soon, query]);
  const pending = all?.filter((m) => m.pending).length ?? 0;

  const pickGenre = (g: string | null) => {
    setGenre(g);
    track('musicians_filter', { genre: g, query: !!query.trim() });
  };

  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: theme.background }}>
      <BackBar onPress={back} />
      <Screen refreshing={q.refreshing} onRefresh={q.refresh}>
        <View style={{ gap: Spacing.one }}>
          <T variant="script">Local musicians</T>
          <T variant="small">
            Wichita-area bands and artists: what they play, where to follow them, and when they&apos;re playing next.
          </T>
        </View>

        {pending ? (
          <Card>
            <T variant="small">
              Staff view: {pending} {pending === 1 ? 'musician is' : 'musicians are'} marked &quot;Not live yet&quot; and
              hidden from everyone else until approved.
            </T>
          </Card>
        ) : null}

        {all?.length ? (
          <View style={{ gap: Spacing.two }}>
            <Field
              label="Search"
              placeholder="Band, genre or town"
              value={query}
              onChangeText={setQuery}
              autoCorrect={false}
              returnKeyType="search"
              clearButtonMode="while-editing"
            />
            <ChipRow>
              <Chip label="All" active={!genre && !soon} onPress={() => (setSoon(false), pickGenre(null))} />
              <Chip
                label="Playing soon"
                active={soon}
                onPress={() => {
                  setSoon(!soon);
                  track('musicians_filter', { genre: soon ? genre : 'playing_soon', query: !!query.trim() });
                }}
              />
              {genres.map((g) => (
                <Chip key={g} label={g} active={genre === g} onPress={() => pickGenre(genre === g ? null : g)} />
              ))}
            </ChipRow>
            <T variant="small">
              {shown.length === all.length
                ? `${all.length} musicians`
                : `${shown.length} of ${all.length} musicians`}
            </T>
          </View>
        ) : null}

        <LoadState
          loading={q.loading}
          error={q.error}
          empty={all && !all.length ? 'No musicians listed yet. Know one? Submit them below.' : undefined}
        />

        <View style={{ gap: Spacing.two + 2 }}>
          {shown.map((m) => (
            <MusicianCard key={m.slug} m={m} linked />
          ))}
        </View>

        {all?.length && !shown.length ? <T variant="small">No musicians match that. Try another search.</T> : null}

        <Card style={{ gap: Spacing.two }}>
          <T variant="cardTitle">Know a local musician we&apos;re missing?</T>
          <T variant="small">Send us their name and a link and we&apos;ll add them. Musicians can submit themselves too.</T>
          <Button label="Submit a musician" tone="orange" onPress={() => submit('musicians')} />
        </Card>
      </Screen>
    </SafeAreaView>
  );
}
