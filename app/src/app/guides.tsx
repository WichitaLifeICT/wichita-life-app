import { Image } from 'expo-image';
import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { BackBar, LoadState, PressableCard, Screen, T } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useQuery } from '@/hooks/use-query';
import { useTheme } from '@/hooks/use-theme';
import { useTrack } from '@/lib/analytics';
import { getGuides } from '@/lib/api';
import { useWebTitle } from '@/lib/web-title';

/** Every Wichita Life guide in the app (Explore shows the first few). Each opens on its own screen. */
export default function GuidesScreen() {
  const theme = useTheme();
  const track = useTrack();
  const q = useQuery(() => getGuides());
  useWebTitle('Wichita local guides');
  const back = () => (router.canGoBack() ? router.back() : router.replace('/explore'));

  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: theme.background }}>
      <BackBar onPress={back} />
      <Screen refreshing={q.refreshing} onRefresh={q.refresh}>
        <View style={{ gap: Spacing.one }}>
          <T variant="script">Local guides</T>
          <T variant="small">Where to eat, play and shop in Wichita, checked and kept up to date.</T>
        </View>

        <LoadState loading={q.loading} error={q.error} empty={q.data && !q.data.length ? 'No guides yet.' : undefined} />

        <View style={{ gap: Spacing.two + 2 }}>
          {q.data?.map((g) => (
            <PressableCard
              key={g.id}
              accessibilityRole="link"
              style={styles.card}
              onPress={() => {
                track('guide_opened', { slug: g.slug });
                router.push({ pathname: '/guide/[slug]', params: { slug: g.slug } });
              }}>
              {g.image_url ? <Image source={g.image_url} style={styles.image} contentFit="cover" /> : null}
              <View style={{ flex: 1, gap: 2 }}>
                <T variant="cardTitle" numberOfLines={2}>
                  {g.title}
                </T>
                {g.summary ? (
                  <T variant="small" numberOfLines={3}>
                    {g.summary}
                  </T>
                ) : null}
              </View>
            </PressableCard>
          ))}
        </View>
      </Screen>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  card: { flexDirection: 'row', gap: Spacing.two + 2, alignItems: 'center', padding: Spacing.two + 2 },
  image: { width: 92, height: 92, borderRadius: 10 },
});
