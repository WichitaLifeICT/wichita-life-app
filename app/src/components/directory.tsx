import { router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button, Card, Chip, ChipRow, LoadState, PressableCard, Sticker, T, Tag } from '@/components/ui';
import { Brand, Fonts, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { useTrack } from '@/lib/analytics';
import { useAuth } from '@/lib/auth';
import { shareLink } from '@/lib/share';
import { useQuery } from '@/hooks/use-query';
import { type DirCard, type DirHome, listDirectory } from '@/lib/directory';

/** One business in a list: name, what and where, and a Featured tag. Opens its page. */
export function BusinessRow({ b, from }: { b: DirCard; from: string }) {
  const theme = useTheme();
  const track = useTrack();
  // A bank with branches shows how many locations instead of one branch's neighborhood.
  const where = [b.category, b.locations ? `${b.locations} locations` : b.neighborhood].filter(Boolean).join(' · ');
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
        {b.reviews ? (
          <T variant="small" style={{ fontFamily: Fonts.display, color: theme.text }}>
            <T variant="small" style={{ color: Brand.orange, fontFamily: Fonts.display }}>★</T> {Number(b.rating).toFixed(1)} · {b.reviews}{' '}
            {b.reviews === 1 ? 'review' : 'reviews'}
            {b.price ? ` · ${'$'.repeat(b.price)}` : ''}
          </T>
        ) : null}
        {b.blurb ? (
          <T variant="small" numberOfLines={2} style={{ color: theme.text }}>
            {b.blurb}
          </T>
        ) : b.address && !b.locations ? (
          <T variant="small" numberOfLines={1}>
            {b.address}
          </T>
        ) : null}
      </View>
      <T variant="cardTitle">›</T>
    </PressableCard>
  );
}

/** Category tiles, two to a row (three on wide screens). */
export function TileGrid({ children }: { children: React.ReactNode }) {
  return <View style={styles.grid}>{children}</View>;
}

/** A category as a card: its emoji, name and how many places. */
export function CategoryTile({ icon, label, count, onPress }: { icon?: string | null; label: string; count: number; onPress: () => void }) {
  return (
    <PressableCard accessibilityRole="link" accessibilityLabel={`${label}, ${count} places`} onPress={onPress} style={styles.tile}>
      <T style={{ fontSize: 26, lineHeight: 32 }}>{icon || '📍'}</T>
      <T variant="cardTitle" numberOfLines={2}>
        {label}
      </T>
      <T variant="small">
        {count.toLocaleString()} {count === 1 ? 'place' : 'places'}
      </T>
    </PressableCard>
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
      <Tag label="Preview" tone="blue" />
      <T variant="small" style={{ color: Brand.navy, flex: 1 }}>
        Sneak peek: the directory isn’t public yet. Something wrong or missing? Tap Tell us on any listing.
      </T>
    </View>
  );
}

/**
 * The sticker at the end of directory pages: "Own a Wichita business? Claim your listing", or "Is this your business?".
 * Claiming is free for now (Featured pricing is hidden until it launches).
 */
export function GetFeatured({ from, name }: { from: string; name?: string }) {
  const track = useTrack();
  return (
    <Sticker color={Brand.navy} shadow={Brand.orange}>
      <T variant="title" color={Brand.white}>
        {name ? 'Is this your business?' : 'Own a Wichita business?'}
      </T>
      <T color="#EAF0FA">
        {name
          ? `Claim ${name}’s listing for free to keep its hours, photos and details right.`
          : 'Claim your listing for free to keep your hours, photos and details right.'}
      </T>
      <Button
        tone="orange"
        label={name ? 'Claim this listing' : 'Claim your listing'}
        onPress={() => {
          track('directory_get_featured', { from });
          router.push({
            pathname: '/feedback',
            params: {
              from: `directory:${from}`,
              ask: name
                ? `Is ${name} your business? Tell us your name and role there, and the best way to reach you, and we’ll help you claim the listing. It’s free.`
                : 'Tell us your business’s name, and the best way to reach you, and we’ll help you claim your listing. It’s free.',
            },
          });
        }}
      />
    </Sticker>
  );
}

/** The map screen's filters and title for what a list is showing: "Coffee Shops in Delano", "Old Town · Locally owned". */
function mapParams(home: DirHome, category: string | undefined, hood: string | undefined, local: boolean) {
  const c = home.categories.find((x) => x.slug === category)?.name;
  const n = home.neighborhoods.find((x) => x.slug === hood)?.name;
  const title = [c && n ? `${c} in ${n}` : c || n || 'Wichita businesses', local ? 'Locally owned' : null].filter(Boolean).join(' · ');
  return { ...(category ? { category } : {}), ...(hood ? { neighborhood: hood } : {}), ...(local ? { local: '1' } : {}), title };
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
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two }}>
        <Chip
          label={local ? '✓ Locally owned' : 'Locally owned'}
          active={local}
          onPress={() => {
            track('directory_filter', { from, local: !local });
            setLocal(!local);
          }}
        />
        <Chip
          label="🗺️ Map"
          onPress={() => {
            track('directory_filter', { from, map: true });
            router.push({ pathname: '/directory/map', params: mapParams(home, category, hood, local) });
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
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  tile: { width: '48.5%', gap: 2, padding: Spacing.three - 2 },
  beta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    backgroundColor: '#FCE7C2',
    borderRadius: 10,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two,
  },
});

/** "Share" at the top right of a directory page: the share sheet on phones, a copied link on the web. */
export function ShareButton({ url, message }: { url: string; message: string }) {
  const [note, setNote] = useState<string>();
  return <Button small tone="ghost" label={note ?? 'Share'} onPress={async () => setNote(await shareLink(url, message))} />;
}
