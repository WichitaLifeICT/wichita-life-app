import { router } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { StyleSheet, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { BetaNote, BusinessRow, CountRow, DirectoryClosed, GetFeaturedBar } from '@/components/directory';
import { BackBar, Button, LoadState, Screen, T } from '@/components/ui';
import { Brand, Fonts, Spacing } from '@/constants/theme';
import { useQuery } from '@/hooks/use-query';
import { useTheme } from '@/hooks/use-theme';
import { useTrack } from '@/lib/analytics';
import { useAuth } from '@/lib/auth';
import { type DirCategory, getDirectoryHome, listDirectory, QUICK_FILTERS } from '@/lib/directory';
import { useWebTitle } from '@/lib/web-title';

/** Groups of categories, in the order the front page lists them. */
const GROUPS = ['Eat & drink', 'Things to do', 'Shopping', 'Beauty & wellness', 'Health', 'Pets', 'Auto', 'Home services', 'Professional services'];

/**
 * The business directory's front page: search, quick filters, the biggest categories, every category by group,
 * and neighborhoods, each with how many places it has. Staff and beta testers only until launch.
 */
export default function DirectoryScreen() {
  const theme = useTheme();
  const track = useTrack();
  const { session } = useAuth();
  const q = useQuery(() => getDirectoryHome(), [session?.user.id]);
  const home = q.data;
  const [query, setQuery] = useState('');
  // Search as you type, a moment after the last key.
  const [debounced, setDebounced] = useState('');
  useEffect(() => {
    const t = setTimeout(() => setDebounced(query.trim()), 350);
    return () => clearTimeout(t);
  }, [query]);
  const search = useQuery(async () => {
    if (debounced.length < 2) return { words: debounced, list: null };
    const list = await listDirectory({ query: debounced, limit: 30 }).catch(() => ({ total: 0, items: [] }));
    track('directory_search', { query: debounced, results: list?.total ?? 0 });
    return { words: debounced, list };
  }, [debounced]);
  const words = query.trim();
  const searchOn = words.length >= 2;
  const searching = searchOn && (words !== debounced || search.data?.words !== debounced);
  const results = searchOn && !searching ? (search.data?.list ?? null) : null;
  useWebTitle('Wichita business directory');
  const back = () => (router.canGoBack() ? router.back() : router.replace('/explore'));

  useEffect(() => {
    track('directory_opened', {});
  }, [track]);

  const bySlug = useMemo(() => new Map((home?.categories ?? []).map((c) => [c.slug, c])), [home]);
  const tops = (home?.categories ?? []).filter((c) => !c.parent && c.count > 0);
  const biggest = [...tops].sort((a, b) => b.count - a.count).slice(0, 6);
  const hoods = (home?.neighborhoods ?? []).filter((n) => n.count >= (home?.settings.neighborhood_min ?? 5));
  const openCategory = (c: Pick<DirCategory, 'slug'>, neighborhood?: string) =>
    router.push({ pathname: '/directory/category/[slug]', params: neighborhood ? { slug: c.slug, hood: neighborhood } : { slug: c.slug } });

  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: theme.background }}>
      <BackBar onPress={back} />
      <Screen refreshing={q.refreshing} onRefresh={q.refresh}>
        <View style={{ gap: Spacing.one }}>
          <T variant="script">Business directory</T>
          <T variant="small">
            {home ? `${home.total.toLocaleString()} Wichita businesses` : 'Wichita businesses'}, by category and neighborhood.
          </T>
        </View>

        <LoadState loading={q.loading} error={q.error} />
        {!q.loading && !q.error && !home ? <DirectoryClosed /> : null}

        {home ? (
          <View style={{ gap: Spacing.four }}>
            <BetaNote live={home.settings.live} />

            <View style={{ gap: Spacing.two }}>
              <View style={[styles.search, { borderColor: theme.ink, backgroundColor: theme.card }]}>
                <TextInput
                  value={query}
                  onChangeText={setQuery}
                  placeholder="Search businesses: tacos, dentist, Delano…"
                  placeholderTextColor={theme.textSecondary}
                  returnKeyType="search"
                  autoCorrect={false}
                  accessibilityLabel="Search businesses"
                  style={[styles.searchInput, { color: theme.text }]}
                />
                {query ? <Button small tone="ghost" label="Clear" onPress={() => setQuery('')} /> : null}
              </View>
            </View>

            {searchOn ? (
              <View style={{ gap: Spacing.two }}>
                <T variant="label">{searching ? 'Searching…' : `${results?.total ?? 0} found`}</T>
                {results?.items.map((b) => (
                  <BusinessRow key={b.slug} b={b} from="search" />
                ))}
                {results && !results.items.length && !searching ? (
                  <T variant="small">Nothing by that name yet. Try a kind of business, like “pizza” or “plumber”.</T>
                ) : null}
              </View>
            ) : (
              <>
                {/* Quick filters: popular categories with counts, and "eats" by neighborhood. */}
                <View style={styles.quick}>
                  {QUICK_FILTERS.map((f) => {
                    const c = f.category ? bySlug.get(f.category) : undefined;
                    if (!c || (!f.neighborhood && !c.count)) return null;
                    const label = f.label ?? c.name;
                    return (
                      <T
                        key={label}
                        accessibilityRole="link"
                        style={[styles.quickLink, { color: theme.heading, textDecorationColor: theme.heading }]}
                        onPress={() => {
                          track('directory_quick_filter', { label });
                          openCategory(c, f.neighborhood);
                        }}>
                        {label}
                        {f.neighborhood ? '' : `  ${c.count}`}
                      </T>
                    );
                  })}
                </View>

                <View>
                  <View style={[styles.rule, { backgroundColor: Brand.navy }]} />
                  <T variant="heading" style={{ marginTop: Spacing.three, marginBottom: Spacing.one }}>
                    Biggest categories
                  </T>
                  {biggest.map((c) => (
                    <CountRow key={c.slug} icon={c.icon} label={c.name} count={c.count} onPress={() => openCategory(c)} />
                  ))}
                </View>

                {GROUPS.map((g) => {
                  const cats = tops.filter((c) => c.group === g);
                  if (!cats.length) return null;
                  return (
                    <View key={g}>
                      <T variant="title" style={{ marginBottom: Spacing.one }}>
                        {g}
                      </T>
                      {cats.map((c) => (
                        <CountRow key={c.slug} icon={c.icon} label={c.name} count={c.count} onPress={() => openCategory(c)} />
                      ))}
                    </View>
                  );
                })}

                <View>
                  <View style={[styles.rule, { backgroundColor: Brand.navy }]} />
                  <T variant="heading" style={{ marginTop: Spacing.three, marginBottom: Spacing.one }}>
                    Neighborhoods
                  </T>
                  {(['district', 'suburb', 'area'] as const).map((kind) => {
                    const list = hoods.filter((n) => n.kind === kind);
                    if (!list.length) return null;
                    return (
                      <View key={kind} style={{ marginTop: Spacing.two }}>
                        <T variant="label">{{ district: 'Districts', suburb: 'Nearby towns', area: 'Around Wichita' }[kind]}</T>
                        {list.map((n) => (
                          <CountRow
                            key={n.slug}
                            label={n.name}
                            count={n.count}
                            onPress={() => router.push({ pathname: '/directory/neighborhood/[slug]', params: { slug: n.slug } })}
                          />
                        ))}
                      </View>
                    );
                  })}
                </View>

                <T
                  variant="small"
                  accessibilityRole="link"
                  style={{ color: theme.link, fontFamily: Fonts.display }}
                  onPress={() => router.push('/guides')}>
                  Wichita Life’s local guides ›
                </T>
              </>
            )}
          </View>
        ) : null}
      </Screen>
      {home ? <GetFeaturedBar price={home.settings.price_monthly} from="home" /> : null}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  search: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two, borderWidth: 2, borderRadius: 10, paddingHorizontal: Spacing.three },
  searchInput: { flex: 1, fontFamily: Fonts.body, fontSize: 16, paddingVertical: Spacing.three - 2 },
  quick: { flexDirection: 'row', flexWrap: 'wrap', columnGap: Spacing.four, rowGap: Spacing.three },
  quickLink: { fontFamily: Fonts.display, fontSize: 16, textDecorationLine: 'underline' },
  rule: { height: 5, borderRadius: 2 },
});
