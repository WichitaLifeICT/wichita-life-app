import { router } from 'expo-router';
import { useState } from 'react';
import { ScrollView, StyleSheet, TextInput, View } from 'react-native';

import { Button, Chip, Sticker, T } from '@/components/ui';
import { Brand, Fonts, Radius, Spacing } from '@/constants/theme';
import { useQuery } from '@/hooks/use-query';
import { useTrack } from '@/lib/analytics';
import { type DirCategory, getDirectoryHome } from '@/lib/directory';

/** The categories offered first, in this order (any with nothing listed yet are skipped). */
const PICKS = [
  'restaurants',
  'coffee-shops',
  'bars-breweries',
  'bakeries-desserts',
  'food-trucks',
  'boutiques-clothing',
  'salons-barbershops',
  'auto-repair',
  'plumbing-hvac',
  'doctors-clinics',
  'veterinarians',
];

/**
 * The business directory, up front on Explore: how many businesses it has, a search box that opens the directory
 * with the search filled in, one tap into the most-used categories, and Browse all.
 */
export function DirectoryHero({ userId }: { userId?: string }) {
  const track = useTrack();
  const home = useQuery(() => getDirectoryHome().catch(() => null), [userId]);
  const [query, setQuery] = useState('');
  const cats = PICKS.map((slug) => home.data?.categories.find((c) => c.slug === slug)).filter(
    (c): c is DirCategory => !!c && c.count > 0,
  );
  const total = home.data?.total;
  const search = () => {
    const q = query.trim();
    track('directory_opened_from', { from: q ? 'explore_search' : 'explore' });
    router.push(q ? { pathname: '/directory', params: { q } } : '/directory');
  };

  return (
    <Sticker color={Brand.blue} shadow={Brand.orange}>
      <T variant="label" color="#EAF0FA">
        🏪 Wichita Business Directory
      </T>
      <T variant="title" color={Brand.white}>
        Find any Wichita business
      </T>
      <T color="#EAF0FA">
        {total ? `${total.toLocaleString('en-US')} local businesses` : 'Local businesses'} by category and neighborhood, from
        taco shops to plumbers, with hours, reviews and a map.
      </T>
      <View style={styles.searchRow}>
        <TextInput
          value={query}
          onChangeText={setQuery}
          onSubmitEditing={search}
          returnKeyType="search"
          placeholder="Pizza, a dentist, a plumber…"
          placeholderTextColor="#6B7280"
          accessibilityLabel="Search the business directory"
          autoCorrect={false}
          style={styles.input}
        />
        <Button small tone="navy" label="Search" onPress={search} />
      </View>
      {cats.length ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
          {cats.map((c) => (
            <Chip
              key={c.slug}
              label={`${c.icon ?? ''} ${c.name}`.trim()}
              onPress={() => {
                track('directory_opened_from', { from: 'explore_category' });
                router.push({ pathname: '/directory/category/[slug]', params: { slug: c.slug } });
              }}
            />
          ))}
        </ScrollView>
      ) : null}
      <Button
        tone="orange"
        label="Browse all businesses ›"
        onPress={() => {
          track('directory_opened_from', { from: 'explore' });
          router.push('/directory');
        }}
      />
    </Sticker>
  );
}

const styles = StyleSheet.create({
  searchRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  input: {
    flex: 1,
    borderWidth: 2,
    borderColor: Brand.navy,
    borderRadius: Radius.button,
    backgroundColor: Brand.white,
    color: Brand.navy,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontFamily: Fonts.body,
    fontSize: 16,
  },
  chips: { gap: Spacing.two, paddingRight: Spacing.two },
});
