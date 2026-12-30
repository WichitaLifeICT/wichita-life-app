import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Button, Card, Chip, ChipRow, LoadState, PressableCard, T, Tag } from '@/components/ui';
import { Brand, MaxContentWidth, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { useTrack } from '@/lib/analytics';
import { useAuth } from '@/lib/auth';
import { useQuery } from '@/hooks/use-query';
import { type DirCard, type DirHome, listDirectory } from '@/lib/directory';

/** One business in a list: name, what and where, and a Featured tag. Opens its page. */
export function BusinessRow({ b, from }: { b: DirCard; from: string }) {
  const theme = useTheme();
  const track = useTrack();
  const where = [b.category, b.neighborhood].filter(Boolean).join(' · ');
  return (
    <PressableCard
      accessibilityRole="link"
      style={[styles.row, b.featured && { borderColor: Brand.orange, borderWidth: 2 }]}
      onPress={() => {
        track('directory_business_opened', { slug: b.slug, from, featured: b.featured });
        router.push({ pathname: '/biz/[slug]', params: { slug: b.slug } });
      }}>
      <View style={{ flex: 1, gap: 2 }}>
        <View style={styles.rowTop}>
          <T variant="cardTitle" style={{ flexShrink: 1 }} numberOfLines={2}>
            {b.name}
          </T>
          {b.featured ? <Tag label="Featured" /> : null}
        </View>
        {where ? <T variant="small">{where}</T> : null}
        {b.blurb ? (
          <T variant="small" numberOfLines={2} style={{ color: theme.text }}>
            {b.blurb}
          </T>
        ) : b.address ? (
          <T variant="small" numberOfLines={1}>
            {b.address}
          </T>
        ) : null}
      </View>
      <T variant="cardTitle">›</T>
    </PressableCard>
  );
}

/** A category or neighborhood row with its count. */
export function CountRow({ icon, label, count, onPress }: { icon?: string | null; label: string; count: number; onPress: () => void }) {
  const theme = useTheme();
  return (
    <Pressable accessibilityRole="link" onPress={onPress} style={[styles.countRow, { borderColor: theme.outline }]}>
      <T style={{ flex: 1 }} numberOfLines={1}>
        {icon ? `${icon}  ` : ''}
        {label}
      </T>
      <T variant="cardTitle">{count}</T>
    </Pressable>
  );
}

/** Shown in place of the directory to anyone it isn't open to yet. */
export function DirectoryClosed() {
  const { session } = useAuth();
  return (
    <Card style={{ gap: Spacing.two }}>
      <T variant="cardTitle">The business directory is coming soon</T>
      <T variant="small">
        Every Wichita business by category and neighborhood. It’s in a private preview for now
        {session ? '.' : '; staff and beta testers can sign in to see it.'}
      </T>
      {session ? null : <Button tone="navy" label="Sign in" onPress={() => router.push('/account')} />}
    </Card>
  );
}

/** A reminder at the top of directory pages while only staff and beta testers can see them. */
export function BetaNote({ live }: { live: boolean }) {
  if (live) return null;
  return (
    <View style={styles.beta}>
      <T variant="small" style={{ color: Brand.navy }}>
        Preview: only staff and beta testers can see the directory until it launches.
      </T>
    </View>
  );
}

/** The bar along the bottom of directory pages: "Own a business here? Featured from $29/mo". */
export function GetFeaturedBar({ price, from, name }: { price?: number | null; from: string; name?: string }) {
  const track = useTrack();
  const insets = useSafeAreaInsets();
  return (
    <View style={[styles.bar, { paddingBottom: Spacing.two + insets.bottom }]}>
      <View style={styles.barInner}>
        <View style={{ flex: 1 }}>
          <T variant="cardTitle" style={{ color: Brand.white }}>
            {name ? 'Is this your business?' : 'Own a business here?'}
          </T>
          {price ? <T variant="small" style={{ color: '#D6E2F5' }}>{`Featured from $${price}/mo`}</T> : null}
        </View>
        <Button
          small
          tone="orange"
          label={name ? 'Claim it' : 'Get featured'}
          onPress={() => {
            track('directory_get_featured', { from });
            router.push({
              pathname: '/feedback',
              params: {
                from: `directory:${from}`,
                ask: name
                  ? `Is ${name} your business? Tell us your name and role there, and the best way to reach you, and we’ll help you claim the listing and get Featured.`
                  : 'Tell us your business’s name, and the best way to reach you, and we’ll help you get Featured in the directory.',
              },
            });
          }}
        />
      </View>
    </View>
  );
}

/**
 * The list behind a category page or a neighborhood page: chips to narrow it (the other filter, plus
 * Locally owned), then the businesses, Featured first, with "Show more".
 */
export function DirectoryBrowse({
  home,
  category: fixedCategory,
  neighborhood: fixedHood,
  initialCategory,
  initialNeighborhood,
}: {
  home: DirHome;
  category?: string;
  neighborhood?: string;
  initialCategory?: string;
  initialNeighborhood?: string;
}) {
  const track = useTrack();
  const [category, setCategory] = useState(fixedCategory ?? initialCategory);
  const [hood, setHood] = useState(fixedHood ?? initialNeighborhood);
  const [local, setLocal] = useState(false);
  const from = fixedCategory ? `category:${fixedCategory}` : `neighborhood:${fixedHood}`;
  // Each load remembers which filters it was for, so a list never shows under the wrong chips.
  const key = `${category ?? ''}|${hood ?? ''}|${local}`;
  const first = useQuery(async () => ({ key, list: await listDirectory({ category, neighborhood: hood, local }) }), [key]);
  const [extra, setExtra] = useState<{ key: string; items: DirCard[] }>();
  const [more, setMore] = useState(false);
  const loading = !first.error && (first.loading || first.data?.key !== key);
  const items = loading ? [] : [...(first.data?.list?.items ?? []), ...(extra?.key === key ? extra.items : [])];
  const total = loading ? 0 : (first.data?.list?.total ?? 0);

  const loadMore = async () => {
    setMore(true);
    try {
      const r = await listDirectory({ category, neighborhood: hood, local, offset: items.length });
      setExtra((old) => ({ key, items: [...(old?.key === key ? old.items : []), ...(r?.items ?? [])] }));
    } catch {
      // The button stays, so another tap tries again.
    } finally {
      setMore(false);
    }
  };

  // On a category page: its kinds (cuisines under Restaurants), then neighborhoods. On a neighborhood page: categories.
  const parent = fixedCategory ? home.categories.find((c) => c.slug === fixedCategory) : undefined;
  const subs = parent ? home.categories.filter((c) => c.parent === parent.slug && c.count > 0) : [];
  const hoods = home.neighborhoods.filter((n) => n.count >= home.settings.neighborhood_min);
  const tops = home.categories.filter((c) => !c.parent && c.count > 0).sort((a, b) => b.count - a.count);

  return (
    <View style={{ gap: Spacing.three }}>
      {subs.length ? (
        <ChipRow>
          <Chip label="All" active={category === fixedCategory} onPress={() => setCategory(fixedCategory)} />
          {subs.map((c) => (
            <Chip
              key={c.slug}
              label={c.name}
              active={category === c.slug}
              onPress={() => {
                track('directory_filter', { from, category: c.slug });
                setCategory(category === c.slug ? fixedCategory : c.slug);
              }}
            />
          ))}
        </ChipRow>
      ) : null}
      {fixedCategory ? (
        <ChipRow>
          <Chip label="All of Wichita" active={!hood} onPress={() => setHood(undefined)} />
          {hoods.map((n) => (
            <Chip
              key={n.slug}
              label={n.name}
              active={hood === n.slug}
              onPress={() => {
                track('directory_filter', { from, neighborhood: n.slug });
                setHood(hood === n.slug ? undefined : n.slug);
              }}
            />
          ))}
        </ChipRow>
      ) : (
        <ChipRow>
          <Chip label="Everything" active={!category} onPress={() => setCategory(undefined)} />
          {tops.map((c) => (
            <Chip
              key={c.slug}
              label={`${c.icon ?? ''} ${c.name}`.trim()}
              active={category === c.slug}
              onPress={() => {
                track('directory_filter', { from, category: c.slug });
                setCategory(category === c.slug ? undefined : c.slug);
              }}
            />
          ))}
        </ChipRow>
      )}
      <View style={{ flexDirection: 'row' }}>
        <Chip
          label={local ? '✓ Locally owned' : 'Locally owned'}
          active={local}
          onPress={() => {
            track('directory_filter', { from, local: !local });
            setLocal(!local);
          }}
        />
      </View>

      <T variant="label">{loading ? ' ' : `${total} ${total === 1 ? 'place' : 'places'}`}</T>
      <LoadState loading={loading} error={first.error} empty={!loading && !items.length ? 'Nothing here yet.' : undefined} />
      {loading ? null : (
        <View style={{ gap: Spacing.two }}>
          {items.map((b) => (
            <BusinessRow key={b.slug} b={b} from={from} />
          ))}
          {items.length < total ? (
            <Button tone="ghost" label={more ? 'Loading…' : `Show more (${total - items.length} left)`} onPress={loadMore} />
          ) : null}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two, padding: Spacing.two + 4 },
  rowTop: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two, flexWrap: 'wrap' },
  countRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two, paddingVertical: Spacing.two + 4, borderBottomWidth: StyleSheet.hairlineWidth },
  beta: { backgroundColor: '#FCE7C2', borderRadius: 10, paddingHorizontal: Spacing.three, paddingVertical: Spacing.two },
  bar: { backgroundColor: Brand.navy, paddingTop: Spacing.two + 2, paddingHorizontal: Spacing.three },
  barInner: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three, width: '100%', maxWidth: MaxContentWidth, alignSelf: 'center' },
});
