import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { BetaNote, BusinessRow, CategoryTile, DirectoryClosed, GetFeatured, ShareButton, TileGrid } from '@/components/directory';
import { BackBar, Button, Chip, ChipRow, Field, LoadState, PressableCard, Screen, SectionHeader, Sticker, T } from '@/components/ui';
import { Brand, Spacing } from '@/constants/theme';
import { useQuery } from '@/hooks/use-query';
import { useTheme } from '@/hooks/use-theme';
import { useTrack } from '@/lib/analytics';
import { useAuth } from '@/lib/auth';
import { type DirCategory, directoryUrl, getDirectoryHome, listDirectory, QUICK_FILTERS } from '@/lib/directory';
import { onDirectoryPreviewChanged } from '@/lib/directory-preview';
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
  const { refresh } = q;
  // Opened from a preview link while the app was already running: check again with the code.
  useEffect(() => onDirectoryPreviewChanged(refresh), [refresh]);
  const home = q.data;
  // Explore's search box opens this page with its search filled in.
  const params = useLocalSearchParams<{ q?: string }>();
  const [query, setQuery] = useState(typeof params.q === 'string' ? params.q : '');
  // Category groups fold to keep the page short; Eat & drink starts open.
  const [open, setOpen] = useState<Set<string>>(() => new Set(['Eat & drink']));
  const toggle = (g: string) =>
    setOpen((old) => {
      const next = new Set(old);
      if (next.has(g)) next.delete(g);
      else next.add(g);
      return next;
    });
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
  useWebTitle('Wichita Business Directory');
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
      <BackBar onPress={back} right={<ShareButton url={directoryUrl()} message="The Wichita Business Directory" page="home" />} />
      <Screen refreshing={q.refreshing} onRefresh={q.refresh}>
        <View style={{ gap: Spacing.one }}>
          <T variant="script">Wichita Business Directory</T>
          <T variant="small">
            {home ? `${home.total.toLocaleString()} Wichita businesses` : 'Wichita businesses'}, by category and neighborhood.
          </T>
        </View>

        <LoadState loading={q.loading} error={q.error} />
        {!q.loading && !q.error && !home ? <DirectoryClosed /> : null}

        {home ? (
          <View style={{ gap: Spacing.four }}>
            <BetaNote live={home.settings.live} />

            <Field
              label="Search the directory"
              value={query}
              onChangeText={setQuery}
              placeholder="Tacos, dentist, Delano…"
              returnKeyType="search"
              autoCorrect={false}
              clearButtonMode="while-editing"
            />

            {session && !searchOn ? (
              <PressableCard
                accessibilityRole="link"
                style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.two }}
                onPress={() => router.push({ pathname: '/my-spots', params: { from: 'directory' } })}>
                <T style={{ fontSize: 24 }}>⭐</T>
                <View style={{ flex: 1 }}>
                  <T variant="cardTitle">Your spots</T>
                  <T variant="small">Your To try list and the places you’ve reviewed</T>
                </View>
                <T variant="cardTitle">›</T>
              </PressableCard>
            ) : null}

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
                <View style={{ gap: Spacing.two }}>
                  <SectionHeader title="Popular" />
                  <ChipRow>
                    {QUICK_FILTERS.map((f) => {
                      const c = f.category ? bySlug.get(f.category) : undefined;
                      if (!c || (!f.neighborhood && !c.count)) return null;
                      const label = f.label ?? c.name;
                      return (
                        <Chip
                          key={label}
                          label={`${c.icon && !f.neighborhood ? `${c.icon} ` : ''}${label}${f.neighborhood ? '' : ` · ${c.count}`}`}
                          onPress={() => {
                            track('directory_quick_filter', { label });
                            openCategory(c, f.neighborhood);
                          }}
                        />
                      );
                    })}
                  </ChipRow>
                </View>

                <View style={{ gap: Spacing.two }}>
                  <SectionHeader title="Biggest categories" />
                  <TileGrid>
                    {biggest.map((c) => (
                      <CategoryTile key={c.slug} icon={c.icon} label={c.name} count={c.count} onPress={() => openCategory(c)} />
                    ))}
                  </TileGrid>
                </View>

                <View style={{ gap: Spacing.three }}>
                  <SectionHeader title="Every category" />
                  {GROUPS.map((g) => {
                    const cats = tops.filter((c) => c.group === g);
                    if (!cats.length) return null;
                    const total = cats.reduce((n, c) => n + c.count, 0);
                    return (
                      <View key={g} style={{ gap: Spacing.two }}>
                        <SectionHeader
                          title={`${g} (${total.toLocaleString()})`}
                          open={open.has(g)}
                          onToggle={() => toggle(g)}
                        />
                        {open.has(g) ? (
                          <TileGrid>
                            {cats.map((c) => (
                              <CategoryTile key={c.slug} icon={c.icon} label={c.name} count={c.count} onPress={() => openCategory(c)} />
                            ))}
                          </TileGrid>
                        ) : null}
                      </View>
                    );
                  })}
                </View>

                <View style={{ gap: Spacing.two }}>
                  <SectionHeader title="Neighborhoods" />
                  {(['district', 'suburb', 'area'] as const).map((kind) => {
                    const list = hoods.filter((n) => n.kind === kind);
                    if (!list.length) return null;
                    return (
                      <View key={kind} style={{ gap: Spacing.one }}>
                        <T variant="label">{{ district: 'Districts', suburb: 'Nearby towns', area: 'Around Wichita' }[kind]}</T>
                        <ChipRow>
                          {list.map((n) => (
                            <Chip
                              key={n.slug}
                              label={`${n.name} · ${n.count}`}
                              onPress={() => router.push({ pathname: '/directory/neighborhood/[slug]', params: { slug: n.slug } })}
                            />
                          ))}
                        </ChipRow>
                      </View>
                    );
                  })}
                </View>

                <Sticker color={Brand.blue} shadow={Brand.orange}>
                  <T variant="title" color={Brand.white}>
                    Not sure where to start?
                  </T>
                  <T color="#EAF0FA">Our local guides pick the best spots for brunch, date night, cocktails and more.</T>
                  <Button tone="orange" label="Browse local guides" onPress={() => router.push('/guides')} />
                </Sticker>
              </>
            )}
          </View>
        ) : null}
        {home && !searchOn ? <GetFeatured from="home" /> : null}
      </Screen>
    </SafeAreaView>
  );
}
