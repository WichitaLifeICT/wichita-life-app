import { router, useLocalSearchParams } from 'expo-router';
import { useEffect } from 'react';
import { View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { BetaNote, DirectoryBrowse, DirectoryClosed, GetFeatured, ShareButton } from '@/components/directory';
import { BackBar, LoadState, Screen, Sticker, T } from '@/components/ui';
import { Brand, Fonts, Spacing } from '@/constants/theme';
import { useQuery } from '@/hooks/use-query';
import { useTheme } from '@/hooks/use-theme';
import { useTrack } from '@/lib/analytics';
import { useAuth } from '@/lib/auth';
import { directoryUrl, getDirectoryHome, HOOD_KIND } from '@/lib/directory';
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
  // Clifton Square sits inside College Hill: each page points to the other.
  const partOf = hood?.parent ? home?.neighborhoods.find((n) => n.slug === hood.parent) : undefined;
  const inside = home?.neighborhoods.filter((n) => hood && n.parent === hood.slug) ?? [];
  const open = (to: string) => router.push({ pathname: '/directory/neighborhood/[slug]', params: { slug: to } });
  useWebTitle(hood ? `${hood.name} businesses in Wichita, KS` : 'Wichita Business Directory');
  const back = () => (router.canGoBack() ? router.back() : router.replace('/directory'));

  useEffect(() => {
    track('directory_neighborhood_opened', { slug });
  }, [track, slug]);

  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: theme.background }}>
      <BackBar
        onPress={back}
        right={hood ? <ShareButton url={directoryUrl(`/neighborhood/${hood.slug}`)} message={`${hood.name} businesses in Wichita`} page={`neighborhood:${hood.slug}`} /> : undefined}
      />
      <Screen refreshing={q.refreshing} onRefresh={q.refresh}>
        <LoadState loading={q.loading} error={q.error} />
        {!q.loading && !q.error && !home ? <DirectoryClosed /> : null}
        {home && !hood ? <T>That neighborhood isn’t in the directory.</T> : null}
        {home && hood ? (
          <View style={{ gap: Spacing.three }}>
            <BetaNote live={home.settings.live} />
            <Sticker color={Brand.blue} shadow={Brand.orange}>
              <T variant="label" color="#EAF0FA">
                {HOOD_KIND[hood.kind]}
              </T>
              <T variant="heading" color={Brand.white}>
                {hood.name}
              </T>
              <T color="#EAF0FA">
                {hood.count.toLocaleString()} {hood.count === 1 ? 'place' : 'places'} in the directory
              </T>
            </Sticker>
            {partOf ? (
              <T variant="small">
                Part of{' '}
                <T variant="small" accessibilityRole="link" style={{ color: theme.link, fontFamily: Fonts.display }} onPress={() => open(partOf.slug)}>
                  {partOf.name} ›
                </T>
              </T>
            ) : null}
            {inside.length ? (
              <T variant="small">
                Includes{' '}
                {inside.map((n, i) => (
                  <T key={n.slug} variant="small">
                    {i ? ', ' : ''}
                    <T variant="small" accessibilityRole="link" style={{ color: theme.link, fontFamily: Fonts.display }} onPress={() => open(n.slug)}>
                      {n.name} ({n.count}) ›
                    </T>
                  </T>
                ))}
              </T>
            ) : null}
            <DirectoryBrowse key={hood.slug} home={home} neighborhood={hood.slug} />
          </View>
        ) : null}
        {home ? <GetFeatured from={`neighborhood:${slug}`} /> : null}
      </Screen>
    </SafeAreaView>
  );
}
