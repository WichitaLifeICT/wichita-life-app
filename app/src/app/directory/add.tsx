import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ClaimForm, ClaimPerks, ClaimSignIn, ClaimSteps } from '@/components/claim-form';
import { BackBar, Button, Card, Field, PressableCard, Screen, Sticker, T } from '@/components/ui';
import { Brand, Spacing } from '@/constants/theme';
import { useQuery } from '@/hooks/use-query';
import { useTheme } from '@/hooks/use-theme';
import { useTrack } from '@/lib/analytics';
import { useAuth } from '@/lib/auth';
import { listDirectory } from '@/lib/directory';
import { useWebTitle } from '@/lib/web-title';

/**
 * For business owners: find your listing and claim it, or add your business if it isn't listed. Both are free and
 * go to staff to approve.
 */
export default function AddBusinessScreen() {
  const theme = useTheme();
  const track = useTrack();
  const { session } = useAuth();
  useWebTitle('Add or claim your business');
  const [query, setQuery] = useState('');
  const [debounced, setDebounced] = useState('');
  const [adding, setAdding] = useState(false);
  const [sent, setSent] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setDebounced(query.trim()), 350);
    return () => clearTimeout(t);
  }, [query]);
  const found = useQuery(
    () => (debounced.length < 2 ? Promise.resolve(null) : listDirectory({ query: debounced, limit: 8 }).catch(() => null)),
    [debounced],
  );
  const results = debounced.length >= 2 ? (found.data?.items ?? []) : [];
  const back = () => (router.canGoBack() ? router.back() : router.replace('/directory'));

  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: theme.background }}>
      <BackBar onPress={back} />
      <Screen>
        <Sticker color={Brand.navy} shadow={Brand.orange}>
          <T variant="label" color="#EAF0FA">
            For business owners · free
          </T>
          <T variant="title" color={Brand.white}>
            Add or claim your business
          </T>
          <T color="#EAF0FA">Most Wichita businesses are already listed. Find yours and claim it, or add it if it’s missing.</T>
        </Sticker>

        {sent ? (
          <Card style={{ gap: 6 }}>
            <T variant="cardTitle">✓ Got it</T>
            <T>We’ll check the details and add your business, usually within two business days, then let you know.</T>
            <Button tone="ghost" label="Back to the directory" onPress={() => router.replace('/directory')} />
          </Card>
        ) : (
          <>
            <View style={{ gap: Spacing.two }}>
              <T variant="title">1. Find your business</T>
              <Field label="Business name" value={query} onChangeText={setQuery} placeholder="Start typing its name" autoCorrect={false} />
              {results.map((b) => (
                <PressableCard
                  key={b.id}
                  accessibilityRole="button"
                  onPress={() => {
                    track('directory_claim_found', { slug: b.slug });
                    router.push({ pathname: '/directory/claim/[slug]', params: { slug: b.slug } });
                  }}
                  style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.two }}>
                  <View style={{ flex: 1, gap: 2 }}>
                    <T variant="cardTitle">{b.name}</T>
                    <T variant="small">
                      {[b.category, b.locations ? `${b.locations} locations` : (b.address ?? b.neighborhood)].filter(Boolean).join(' · ')}
                    </T>
                  </View>
                  <T variant="cardTitle" color={Brand.redText}>
                    Claim ›
                  </T>
                </PressableCard>
              ))}
              {debounced.length >= 2 && !found.loading && !results.length ? (
                <T variant="small">No listing matches “{debounced}”. Add it below.</T>
              ) : null}
            </View>

            <View style={{ gap: Spacing.two }}>
              <T variant="title">2. Not listed? Add it</T>
              {adding ? (
                session ? (
                  <ClaimForm kind="add" from="directory:add" onSent={() => setSent(true)} />
                ) : (
                  <ClaimSignIn next="/directory/add" what="add your business" />
                )
              ) : (
                <Button
                  tone="orange"
                  label="Add my business"
                  onPress={() => {
                    track('directory_add_started', {});
                    setAdding(true);
                  }}
                />
              )}
            </View>
            <ClaimPerks />
            <ClaimSteps />
          </>
        )}
      </Screen>
    </SafeAreaView>
  );
}
