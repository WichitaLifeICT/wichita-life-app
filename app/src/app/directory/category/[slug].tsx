import { router, useLocalSearchParams } from 'expo-router';
import { useEffect } from 'react';
import { View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { BetaNote, DirectoryBrowse, DirectoryClosed, GetFeaturedBar } from '@/components/directory';
import { BackBar, LoadState, Screen, T } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useQuery } from '@/hooks/use-query';
import { useTheme } from '@/hooks/use-theme';
import { useTrack } from '@/lib/analytics';
import { useAuth } from '@/lib/auth';
import { getDirectoryHome } from '@/lib/directory';
import { useWebTitle } from '@/lib/web-title';

/** One category of the directory (Restaurants, Dentists…), narrowed by kind, neighborhood and Locally owned. `?hood=` starts in a neighborhood. */
export default function DirectoryCategoryScreen() {
  const { slug, hood } = useLocalSearchParams<{ slug: string; hood?: string }>();
  const theme = useTheme();
  const track = useTrack();
  const { session } = useAuth();
  const q = useQuery(() => getDirectoryHome(), [session?.user.id]);
  const home = q.data;
  const cat = home?.categories.find((c) => c.slug === slug);
  // A cuisine opens as its parent (Restaurants) with that cuisine picked, so the other cuisines are one tap away.
  const parent = cat?.parent ? home?.categories.find((c) => c.slug === cat.parent) : undefined;
  const page = parent ?? cat;
  const hoodName = hood ? home?.neighborhoods.find((n) => n.slug === hood)?.name : undefined;
  useWebTitle(page ? `${page.name}${hoodName ? ` in ${hoodName}` : ''} in Wichita` : 'Wichita business directory');
  const back = () => (router.canGoBack() ? router.back() : router.replace('/directory'));

  useEffect(() => {
    track('directory_category_opened', { slug, hood: hood ?? null });
  }, [track, slug, hood]);

  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: theme.background }}>
      <BackBar onPress={back} />
      <Screen refreshing={q.refreshing} onRefresh={q.refresh}>
        <LoadState loading={q.loading} error={q.error} />
        {!q.loading && !q.error && !home ? <DirectoryClosed /> : null}
        {home && !page ? <T>That category isn’t in the directory.</T> : null}
        {home && page ? (
          <View style={{ gap: Spacing.three }}>
            <BetaNote live={home.settings.live} />
            <View style={{ gap: Spacing.one }}>
              <T variant="label">Business directory</T>
              <T variant="heading">
                {page.icon ? `${page.icon} ` : ''}
                {page.name}
              </T>
            </View>
            <DirectoryBrowse
              key={`${page.slug}:${slug}:${hood ?? ''}`}
              home={home}
              category={page.slug}
              initialCategory={parent ? slug : undefined}
              initialNeighborhood={hood}
            />
          </View>
        ) : null}
      </Screen>
      {home ? <GetFeaturedBar price={home.settings.price_monthly} from={`category:${slug}`} /> : null}
    </SafeAreaView>
  );
}
