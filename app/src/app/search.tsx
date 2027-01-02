import { router } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { KeyboardAvoidingView, Platform, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Card, Chip, ChipRow, Field, ModalClose, PressableCard, Screen, T } from '@/components/ui';
import { Brand, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { useTrack } from '@/lib/analytics';
import { openDirections } from '@/lib/event-actions';
import { shortDay, timeLabel } from '@/lib/format';
import { openLink, openStory } from '@/lib/links';
import { KIND_HEADINGS, searchAll, type SearchHit, type SearchKind } from '@/lib/search';

const IDEAS = ['live music', 'trivia', 'tacos', 'coffee', 'pizza', 'brunch', 'free', 'dentist'];
/** Short names for the filter chips. */
const FILTER_LABELS: Record<SearchKind, string> = { event: 'Events', place: 'Places', weekly: 'Deals', story: 'Stories', guide: 'Guides', job: 'Jobs' };
const STORY_KIND: Record<string, string> = { daily: 'Daily', deep: 'Deep dive', weekend: 'Weekend guide', guide: 'Guide' };

/** Search the whole app as you type. */
export default function Search() {
  const theme = useTheme();
  const track = useTrack();
  const [q, setQ] = useState('');
  const [hits, setHits] = useState<SearchHit[]>();
  const [error, setError] = useState<string>();
  // Only one kind of result (a filter chip), or all of them.
  const [only, setOnly] = useState<SearchKind | null>(null);

  // Wait for a pause in typing before searching.
  useEffect(() => {
    const text = q.trim();
    if (text.length < 2) return;
    let live = true;
    const t = setTimeout(() => {
      searchAll(text).then(
        (r) => {
          if (!live) return;
          setHits(r);
          setError(undefined);
          track('search_used', { query: text.toLowerCase().slice(0, 60), results: r.length });
        },
        (e: Error) => live && setError(e.message),
      );
    }, 300);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [q, track]);

  // Groups in the order their best match came back (the database returns the best matches first).
  const groups = useMemo(() => {
    if (q.trim().length < 2 || !hits) return [];
    const kinds = [...new Set(hits.map((h) => h.kind))];
    return kinds.map((kind) => ({ kind, items: hits.filter((h) => h.kind === kind) }));
  }, [hits, q]);
  const shown = only && groups.some((g) => g.kind === only) ? groups.filter((g) => g.kind === only) : groups;

  const open = (h: SearchHit) => {
    track('search_opened', { kind: h.kind });
    if (h.kind === 'event') {
      track('event_clicked', { event_id: h.id, title: h.title, from: 'search' });
      return router.push({ pathname: '/event/[id]', params: { id: h.id } });
    }
    // A happy hour or trivia night opens its own page (which links back to Daily deals or Weekly).
    if (h.kind === 'weekly') return router.push({ pathname: '/special/[id]', params: { id: h.id } });
    // A business opens its directory page.
    if (h.kind === 'place') {
      if (/^https:\/\/app\.wichitalifeict\.com\/biz\//.test(h.url ?? '')) return router.push({ pathname: '/biz/[slug]', params: { slug: h.id } });
      return h.url ? openLink(h.url) : openDirections({ title: h.title, venue: h.title, address: h.detail || null });
    }
    if (h.kind === 'story') return openStory({ id: h.id });
    // The app's own guides open on their screen in the app.
    const guide = h.kind === 'guide' ? /^https:\/\/app\.wichitalifeict\.com\/guide\/([a-z0-9-]+)/.exec(h.url ?? '') : null;
    if (guide) return router.push({ pathname: '/guide/[slug]', params: { slug: guide[1] } });
    if (h.url) openLink(h.url);
  };

  const detailFor = (h: SearchHit) => {
    if (h.kind === 'event' && h.starts_at) return `${shortDay(h.starts_at)} · ${timeLabel(h.starts_at)}${h.detail ? ` · ${h.detail}` : ''}`;
    if (h.kind === 'story') return `${STORY_KIND[h.detail] ?? 'Story'}${h.starts_at ? ` · ${shortDay(h.starts_at)}` : ''}`;
    return h.detail;
  };

  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: theme.background }}>
      <ModalClose />
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <Screen>
          <Field
            label="Search Wichita Life"
            value={q}
            onChangeText={setQ}
            placeholder="Events, restaurants, plumbers, trivia…"
            autoFocus
            autoCorrect={false}
            returnKeyType="search"
            clearButtonMode="while-editing"
          />

          {q.trim().length < 2 ? (
            <View style={{ gap: Spacing.two }}>
              <T variant="small">Try</T>
              <ChipRow>
                {IDEAS.map((idea) => (
                  <Chip key={idea} label={idea} onPress={() => setQ(idea)} />
                ))}
              </ChipRow>
            </View>
          ) : null}

          {error ? <T color={Brand.redText}>{error}</T> : null}

          {q.trim().length >= 2 && hits && !groups.length ? (
            <Card>
              <T>Nothing for “{q.trim()}” yet. Try fewer or different words.</T>
            </Card>
          ) : null}

          {groups.length > 1 ? (
            <ChipRow>
              <Chip label="All" active={!only || !groups.some((g) => g.kind === only)} onPress={() => setOnly(null)} />
              {groups.map((g) => (
                <Chip key={g.kind} label={FILTER_LABELS[g.kind]} active={only === g.kind} onPress={() => setOnly(g.kind)} />
              ))}
            </ChipRow>
          ) : null}

          {shown.map((g) => (
            <View key={g.kind} style={{ gap: Spacing.two }}>
              <T variant="cardTitle" style={{ fontSize: 16 }}>
                {KIND_HEADINGS[g.kind]}
              </T>
              {g.items.map((h) => (
                <PressableCard key={`${h.kind}-${h.id}`} accessibilityRole="button" onPress={() => open(h)}>
                  <T variant="cardTitle" numberOfLines={2}>
                    {h.title}
                  </T>
                  {detailFor(h) ? (
                    <T variant="small" numberOfLines={1}>
                      {detailFor(h)}
                    </T>
                  ) : null}
                </PressableCard>
              ))}
            </View>
          ))}
        </Screen>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
