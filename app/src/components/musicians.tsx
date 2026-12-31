import { router } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';

import { Button, Card, PressableCard, T, Tag } from '@/components/ui';
import { Brand, Spacing } from '@/constants/theme';
import { useQuery } from '@/hooks/use-query';
import { useTheme } from '@/hooks/use-theme';
import { useTrack } from '@/lib/analytics';
import { useAuth } from '@/lib/auth';
import { shortDay, timeLabel } from '@/lib/format';
import { getEventMusicians, getLocalMusicians, LINK_KINDS, openMusicianLink, type Musician } from '@/lib/musicians';

const SUBMIT_ASK =
  "Tell us the musician or band's name, what kind of music they play, where they're based, and a link (website, Instagram or Facebook).";

/** Opens the feedback form set up to suggest a musician. */
export function useSubmitMusician() {
  const track = useTrack();
  return (from: string, update?: string) => {
    track('musician_submit_opened', { from });
    const ask = update
      ? `What should we change for ${update}? A new link, a correction, or something to add.`
      : SUBMIT_ASK;
    router.push({ pathname: '/feedback', params: { from: update ? `musicians:update:${update}` : 'musicians:submit', ask } });
  };
}

export function nextShowLabel(s: NonNullable<Musician['next_show']>) {
  return [shortDay(s.starts_at), timeLabel(s.starts_at, s.all_day, s.time_tbd), s.venue].filter(Boolean).join(' · ');
}

/** One musician: name, genre and hometown, a line about them, their next show, and a button per link. */
export function MusicianCard({ m, linked = false }: { m: Musician; /** The name opens the musician's own page. */ linked?: boolean }) {
  const theme = useTheme();
  const track = useTrack();
  const links = LINK_KINDS.filter((l) => m.links[l.kind]);
  const show = m.next_show;
  return (
    <Card style={{ gap: Spacing.two }}>
      <View style={styles.titleRow}>
        <T
          variant="cardTitle"
          style={{ flex: 1 }}
          accessibilityRole={linked ? 'link' : undefined}
          onPress={linked ? () => router.push({ pathname: '/musicians/[slug]', params: { slug: m.slug } }) : undefined}>
          {m.name}
          {linked ? ' ›' : ''}
        </T>
        {m.pending ? <Tag label="Not live yet" /> : null}
      </View>
      {m.genre || m.hometown ? <T variant="small">{[m.genre, m.hometown].filter(Boolean).join(' · ')}</T> : null}
      {m.description ? <T>{m.description}</T> : null}
      {show ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Next show: ${nextShowLabel(show)}`}
          onPress={() => {
            track('musician_show_opened', { slug: m.slug, event_id: show.id });
            router.push({ pathname: '/event/[id]', params: { id: show.id } });
          }}
          style={({ pressed }) => [styles.show, { backgroundColor: theme.orangeSoft, opacity: pressed ? 0.8 : 1 }]}>
          <T variant="label">Next show{m.upcoming > 1 ? ` · ${m.upcoming} coming up` : ''}</T>
          <T variant="cardTitle" numberOfLines={2}>
            {nextShowLabel(show)} ›
          </T>
        </Pressable>
      ) : null}
      {links.length ? (
        <View style={styles.links}>
          {links.map((l) => (
            <Button
              key={l.kind}
              small
              tone="ghost"
              label={l.label}
              onPress={() => {
                track('musician_link_opened', { slug: m.slug, kind: l.kind });
                void openMusicianLink(l.kind, m.links[l.kind]!);
              }}
            />
          ))}
        </View>
      ) : null}
    </Card>
  );
}

/**
 * The way into the musicians list from the Live music tab, with a Submit a musician button. Shows only once there
 * are musicians to list (staff see it with pending ones, to check them before they're approved).
 */
export function LocalMusiciansCard() {
  const track = useTrack();
  const submit = useSubmitMusician();
  const { session } = useAuth();
  const q = useQuery(getLocalMusicians, [session?.user.id]);
  const count = q.data?.length ?? 0;
  if (!count) return null;
  const playing = q.data!.filter((m) => m.next_show).length;
  return (
    <View style={{ gap: Spacing.two }}>
      <PressableCard
        accessibilityRole="button"
        onPress={() => {
          track('musicians_opened', { from: 'events' });
          router.push('/musicians');
        }}
        style={{ gap: 4 }}>
        <T variant="label" color={Brand.red}>
          🎸 Local musicians
        </T>
        <T variant="cardTitle">
          {count} Wichita-area bands and artists ›
        </T>
        <T variant="small">
          Their music, socials{playing ? `, and when ${playing === 1 ? 'one plays' : `${playing} play`} next` : ''}.
        </T>
      </PressableCard>
      <Button tone="ghost" small label="Submit a musician" onPress={() => submit('events')} />
    </View>
  );
}

/**
 * On an event page: the local band or artist playing, with their links and a way to their page. Shows only when the
 * event's title names one of our local musicians.
 */
export function EventMusicians({ eventId }: { eventId: string }) {
  const q = useQuery(() => getEventMusicians(eventId).catch(() => []), [eventId]);
  if (!q.data?.length) return null;
  return (
    <View style={{ gap: Spacing.two }}>
      <T variant="label" color={Brand.red}>
        🎸 Local {q.data.length === 1 ? 'act' : 'acts'}
      </T>
      {q.data.map((m) => (
        <MusicianCard key={m.slug} m={m} linked />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  titleRow: { flexDirection: 'row', alignItems: 'flex-start', gap: Spacing.two },
  show: { borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10, gap: 2 },
  links: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
});
