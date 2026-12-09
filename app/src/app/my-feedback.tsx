import { router } from 'expo-router';
import { View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { BackBar, Button, Card, LoadState, Screen, T } from '@/components/ui';
import { LinkedText } from '@/components/linked-text';
import { Brand, Spacing } from '@/constants/theme';
import { useQuery } from '@/hooks/use-query';
import { useTheme } from '@/hooks/use-theme';
import { useAuth } from '@/lib/auth';
import { getMyFeedback } from '@/lib/feedback';
import { relativeTime } from '@/lib/format';

/**
 * Your feedback and Wichita Life's replies to it. Staff reply from Staff tools → Feedback, and the
 * "Wichita Life replied to your feedback" notification opens this screen.
 */
export default function MyFeedback() {
  const theme = useTheme();
  const { session } = useAuth();
  const q = useQuery(() => (session ? getMyFeedback() : Promise.resolve([])), [session?.user.id]);
  const back = () => (router.canGoBack() ? router.back() : router.replace('/'));
  const sendMore = () => router.push({ pathname: '/feedback', params: { from: 'my-feedback' } });

  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: theme.background }}>
      <BackBar onPress={back} />
      <Screen refreshing={q.refreshing} onRefresh={q.refresh}>
        <View style={{ gap: Spacing.one }}>
          <T variant="heading">Your feedback</T>
          <T variant="small">What you’ve sent us, and our replies. We read every note.</T>
        </View>

        {!session ? (
          <Card style={{ gap: Spacing.two }}>
            <T>Sign in to see your feedback and our replies.</T>
            <Button
              tone="red"
              label="Sign in"
              onPress={() => router.push({ pathname: '/sign-in', params: { reason: 'Sign in to see your feedback' } })}
            />
          </Card>
        ) : (
          <>
            <LoadState
              loading={q.loading}
              error={q.error}
              staleSince={q.staleSince}
              empty={q.data && !q.data.length ? 'You haven’t sent any feedback yet.' : undefined}
            />
            {q.data?.map((f) => (
              <Card key={f.id} style={{ gap: Spacing.two }}>
                <T variant="small">
                  {f.kind === 'push_reply' ? 'You replied to a notification' : 'You'} · {relativeTime(f.created_at)}
                </T>
                <LinkedText selectable>{f.message}</LinkedText>
                {f.replies.map((r) => (
                  <View
                    key={r.id}
                    style={{ backgroundColor: Brand.skyBlue, borderRadius: 12, padding: Spacing.two + 2, gap: 4, marginLeft: Spacing.three }}>
                    <T variant="small" color={Brand.navy}>
                      Wichita Life · {relativeTime(r.created_at)}
                    </T>
                    <LinkedText selectable color={Brand.navy}>
                      {r.body}
                    </LinkedText>
                  </View>
                ))}
                {!f.replies.length ? <T variant="small">No reply yet.</T> : null}
              </Card>
            ))}
            <Button tone="ghost" label="Send more feedback" onPress={sendMore} />
          </>
        )}
      </Screen>
    </SafeAreaView>
  );
}
