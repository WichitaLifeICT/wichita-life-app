import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { MusicianCard, useSubmitMusician } from '@/components/musicians';
import { BackBar, Button, LoadState, Screen, T } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useQuery } from '@/hooks/use-query';
import { useTheme } from '@/hooks/use-theme';
import { useTrack } from '@/lib/analytics';
import { useAuth } from '@/lib/auth';
import { getLocalMusicians, shareMusician } from '@/lib/musicians';
import { useWebTitle } from '@/lib/web-title';

/**
 * One local musician: what they play, where they're from, their links and their next show. This is the page shared
 * links and search engines open (the web version is filled in for crawlers by netlify/edge-functions/seo.ts).
 */
export default function MusicianScreen() {
  const { slug, from } = useLocalSearchParams<{ slug: string; from?: string }>();
  const theme = useTheme();
  const track = useTrack();
  const submit = useSubmitMusician();
  const { session } = useAuth();
  const q = useQuery(getLocalMusicians, [session?.user.id]);
  const m = q.data?.find((x) => x.slug === slug);
  const [notice, setNotice] = useState<string>();
  useWebTitle(m ? `${m.name}, ${m.genre ?? 'music'} from ${m.hometown ?? 'Wichita'}` : 'Wichita local musicians');

  useEffect(() => {
    if (slug) track('musicians_opened', { from: from ?? `musician:${slug}` });
  }, [track, slug, from]);

  const back = () => (router.canGoBack() ? router.back() : router.replace('/musicians'));

  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: theme.background }}>
      <BackBar label="Local musicians" onPress={back} />
      <Screen refreshing={q.refreshing} onRefresh={q.refresh}>
        <LoadState
          loading={q.loading}
          error={q.error}
          empty={q.data && !m ? 'This musician isn’t on our list anymore.' : undefined}
        />
        {m ? (
          <>
            <MusicianCard m={m} />
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two }}>
              <Button
                small
                tone="ghost"
                label="Share"
                onPress={async () => {
                  track('musician_link_opened', { slug: m.slug, kind: 'share' });
                  setNotice(await shareMusician(m));
                }}
              />
              <Button small tone="ghost" label="All local musicians" onPress={() => router.replace('/musicians')} />
            </View>
            {notice ? <T variant="small">{notice}</T> : null}
          </>
        ) : null}
        {q.data ? (
          <T variant="small" style={{ marginTop: Spacing.two }}>
            Something wrong or missing here? Musicians can send us updates too.{' '}
            <T variant="small" color={theme.link} onPress={() => submit(`musician:${slug}`, m?.name ?? slug)}>
              Send an update
            </T>
          </T>
        ) : null}
      </Screen>
    </SafeAreaView>
  );
}
