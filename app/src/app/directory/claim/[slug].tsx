import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ClaimForm, ClaimPerks, ClaimSignIn, ClaimSteps } from '@/components/claim-form';
import { BackBar, Button, Card, LoadState, Screen, Sticker, T } from '@/components/ui';
import { Brand } from '@/constants/theme';
import { useQuery } from '@/hooks/use-query';
import { useTheme } from '@/hooks/use-theme';
import { useAuth } from '@/lib/auth';
import { getMyClaim } from '@/lib/claims';
import { getBusiness } from '@/lib/directory';
import { useWebTitle } from '@/lib/web-title';

const day = (iso: string) => new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'America/Chicago' });

/** Claim a listing: what you get, how it works, then a short form (signed in). Staff approve it. */
export default function ClaimListingScreen() {
  const { slug } = useLocalSearchParams<{ slug: string }>();
  const theme = useTheme();
  const { session } = useAuth();
  const [sent, setSent] = useState(false);
  const q = useQuery(async () => {
    const b = await getBusiness(slug);
    if (!b || 'redirect' in b) return { b: null, mine: null };
    return { b, mine: session ? await getMyClaim(b.id).catch(() => null) : null };
  }, [slug, session?.user.id]);
  const b = q.data?.b;
  const mine = q.data?.mine;
  useWebTitle(b ? `Claim ${b.name}` : 'Claim your listing');
  const back = () => (router.canGoBack() ? router.back() : router.replace({ pathname: '/biz/[slug]', params: { slug } }));
  // Every location, when it's a business with several (claim them all at once).
  const locations = b?.location_list?.length ?? b?.parent?.locations ?? 1;
  const where = locations > 1 ? `${locations} locations` : [b?.address, b?.neighborhood].filter(Boolean).join(' · ');

  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: theme.background }}>
      <BackBar onPress={back} />
      <Screen refreshing={q.refreshing} onRefresh={q.refresh}>
        <LoadState loading={q.loading} error={q.error} empty={q.data && !b ? 'We couldn’t find that listing.' : undefined} />
        {b ? (
          <>
            <Sticker color={Brand.navy} shadow={Brand.orange}>
              <T variant="label" color="#EAF0FA">
                Claim your listing · free
              </T>
              <T variant="title" color={Brand.white}>
                {b.name}
              </T>
              {where ? <T color="#EAF0FA">{where}</T> : null}
            </Sticker>
            {sent || mine?.status === 'pending' ? (
              <Card style={{ gap: 6 }}>
                <T variant="cardTitle">✓ Got it{mine ? ` (sent ${day(mine.created_at)})` : ''}</T>
                <T>
                  We’ll reach out by phone or email to confirm you’re with {b.name}, usually within two business days. Then
                  your listing shows ✓ Claimed.
                </T>
                <Button tone="ghost" label={`Back to ${b.name}`} onPress={back} />
              </Card>
            ) : b.claimed ? (
              <Card style={{ gap: 6 }}>
                <T variant="cardTitle">{mine?.status === 'approved' ? 'This listing is yours' : 'This listing is already claimed'}</T>
                <T>
                  {mine?.status === 'approved'
                    ? 'To change anything (hours, photos, your description, deals), message us and we’ll update it.'
                    : 'If that’s a mistake, or you’re the new owner, tell us and we’ll sort it out.'}
                </T>
                <Button
                  label="Message us"
                  onPress={() => router.push({ pathname: '/feedback', params: { from: `directory:claimed:${b.slug}` } })}
                />
              </Card>
            ) : (
              <>
                <ClaimPerks />
                <ClaimSteps />
                {mine?.status === 'rejected' ? (
                  <T variant="small">
                    We couldn’t confirm your last claim{mine.staff_note ? ` (${mine.staff_note})` : ''}. You can send another.
                  </T>
                ) : null}
                {session ? (
                  <ClaimForm
                    kind="claim"
                    placeId={b.id}
                    name={b.name}
                    locations={locations}
                    from={`business:${b.slug}`}
                    onSent={() => setSent(true)}
                  />
                ) : (
                  <ClaimSignIn next={`/directory/claim/${b.slug}`} what="claim this listing" />
                )}
              </>
            )}
          </>
        ) : null}
      </Screen>
    </SafeAreaView>
  );
}
