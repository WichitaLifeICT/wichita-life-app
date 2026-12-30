import { router, useLocalSearchParams } from 'expo-router';
import { useEffect } from 'react';
import { View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { DirectoryClosed } from '@/components/directory';
import { DirectoryMap } from '@/components/directory-map';
import { BackBar, LoadState, T } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useQuery } from '@/hooks/use-query';
import { useTheme } from '@/hooks/use-theme';
import { useTrack } from '@/lib/analytics';
import { useAuth } from '@/lib/auth';
import { getDirectoryMap } from '@/lib/directory';
import { runMapAction } from '@/lib/directory-map';
import { useWebTitle } from '@/lib/web-title';

/**
 * The directory on a map, full screen: what a category or neighborhood page was showing (with its filters), or
 * all of one business's locations. Every location gets a pin; Details opens the business, Directions opens maps.
 */
export default function DirectoryMapScreen() {
  const { category, neighborhood, local, business, title } = useLocalSearchParams<{
    category?: string;
    neighborhood?: string;
    local?: string;
    business?: string;
    title?: string;
  }>();
  const theme = useTheme();
  const track = useTrack();
  const { session } = useAuth();
  const q = useQuery(
    () => getDirectoryMap({ category, neighborhood, local: local === '1', business }),
    [category, neighborhood, local, business, session?.user.id],
  );
  const pins = q.data?.items;
  const name = title || 'Wichita businesses';
  useWebTitle(`${name} · Map`);
  const back = () => (router.canGoBack() ? router.back() : router.replace('/directory'));
  const from = business ? `business:${business}` : `map:${category ?? ''}|${neighborhood ?? ''}`;

  const count = pins?.length;
  useEffect(() => {
    if (count !== undefined)
      track('directory_map_opened', { category: category ?? null, neighborhood: neighborhood ?? null, business: business ?? null, pins: count });
  }, [track, count, category, neighborhood, business]);

  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: theme.background }}>
      <BackBar onPress={back} />
      <View style={{ paddingHorizontal: Spacing.four, paddingBottom: Spacing.two, gap: 2 }}>
        <T variant="title" numberOfLines={2}>
          {name}
        </T>
        <T variant="small">{pins ? `${pins.length.toLocaleString()} ${pins.length === 1 ? 'place' : 'places'} on the map` : ' '}</T>
      </View>
      {q.loading || q.error ? (
        <View style={{ paddingHorizontal: Spacing.four }}>
          <LoadState loading={q.loading} error={q.error} />
        </View>
      ) : null}
      {!q.loading && !q.error && q.data === null ? (
        <View style={{ paddingHorizontal: Spacing.four }}>
          <DirectoryClosed />
        </View>
      ) : null}
      {pins ? (
        <DirectoryMap
          pins={pins}
          onAction={(a) => {
            if (a.slug && a.action !== 'pin') track('directory_map_action', { slug: a.slug, action: a.action, from });
            runMapAction(a, pins);
          }}
        />
      ) : null}
    </SafeAreaView>
  );
}
