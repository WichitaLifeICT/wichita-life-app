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
import { getDirectoryHome, HOOD_KIND } from '@/lib/directory';
import { useWebTitle } from '@/lib/web-title';

/** Everything in one neighborhood (Old Town, Delano, Derby…), narrowed by category and Locally owned. */
export default function DirectoryNeighborhoodScreen() {
  const { slug } = useLocalSearchParams<{ slug: string }>();
  const theme = useTheme();
  const track = useTrack();
  const { session } = useAuth();
  const q = useQuery(() => getDirectoryHome(), [session?.user.id]);
  const home = q.data;
  const hood = home?.neighborhoods.find((n) => n.slug === slug);
  useWebTitle(hood ? `${hood.name} businesses` : 'Wichita business directory');
  const back = () => (router.canGoBack() ? router.back() : router.replace('/directory'));

  useEffect(() => {
    track('directory_neighborhood_opened', { slug });
  }, [track, slug]);

  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: theme.background }}>
      <BackBar onPress={back} />
      <Screen refreshing={q.refreshing} onRefresh={q.refresh}>
        <LoadState loading={q.loading} error={q.error} />
        {!q.loading && !q.error && !home ? <DirectoryClosed /> : null}
        {home && !hood ? <T>That neighborhood isn’t in the directory.</T> : null}
        {home && hood ? (
          <View style={{ gap: Spacing.three }}>
            <BetaNote live={home.settings.live} />
            <View style={{ gap: Spacing.one }}>
              <T variant="label">{HOOD_KIND[hood.kind]}</T>
              <T variant="heading">{hood.name}</T>
            </View>
            <DirectoryBrowse key={hood.slug} home={home} neighborhood={hood.slug} />
          </View>
        ) : null}
      </Screen>
      {home ? <GetFeaturedBar price={home.settings.price_monthly} from={`neighborhood:${slug}`} /> : null}
    </SafeAreaView>
  );
}
