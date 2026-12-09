import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { BackBar, Button, Card, Field, LoadState, Screen, T } from '@/components/ui';
import { LinkedText } from '@/components/linked-text';
import { Brand, Spacing } from '@/constants/theme';
import { useQuery } from '@/hooks/use-query';
import { useTheme } from '@/hooks/use-theme';
import { useTrack } from '@/lib/analytics';
import { useAuth } from '@/lib/auth';
import { getPushMessage, pushTarget, replyToPush } from '@/lib/feedback';
import { errorMessage, relativeTime } from '@/lib/format';
import { openPushTarget } from '@/lib/push';

/**
 * A notification from Wichita Life that takes replies: the message, a button to where it points (if
 * anywhere), and a reply box. Replies go only to the Wichita Life team (Staff tools → Feedback); staff
 * answers come back as a notification and show under Account → Your feedback & replies.
 */
export default function PushMessageScreen() {
  const theme = useTheme();
  const track = useTrack();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { session } = useAuth();
  const q = useQuery(() => (session && id ? getPushMessage(id) : Promise.resolve(null)), [id, session?.user.id]);
  const [reply, setReply] = useState('');
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(0);
  const [error, setError] = useState<string>();
  const back = () => (router.canGoBack() ? router.back() : router.replace('/'));
  const m = q.data;
  const target = m ? pushTarget(m.opens, m.group_slug) : {};

  const send = async () => {
    if (!m || sending) return;
    setSending(true);
    setError(undefined);
    try {
      await replyToPush(m.id, reply);
      track('push_replied', { push: m.id });
      setReply('');
      setSent((n) => n + 1);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setSending(false);
    }
  };

  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: theme.background }}>
      <BackBar onPress={back} />
      <Screen refreshing={q.refreshing} onRefresh={q.refresh}>
        <T variant="heading">From Wichita Life</T>
        {!session ? (
          <Card style={{ gap: Spacing.two }}>
            <T>Sign in to see this message.</T>
            <Button
              tone="red"
              label="Sign in"
              onPress={() => router.push({ pathname: '/sign-in', params: { reason: 'Sign in to see this message' } })}
            />
          </Card>
        ) : (
          <>
            <LoadState
              loading={q.loading}
              error={q.error}
              empty={q.data === null && !q.loading ? 'This message isn’t available anymore.' : undefined}
            />
            {m ? (
              <>
                <Card style={{ gap: Spacing.two }}>
                  <T variant="cardTitle">{m.title}</T>
                  <LinkedText selectable>{m.body}</LinkedText>
                  {m.sent_at ? <T variant="small">{relativeTime(m.sent_at)}</T> : null}
                  {target.path || target.url ? (
                    <Button tone="navy" label={target.url ? 'Open the link' : 'Take a look'} onPress={() => openPushTarget(target)} />
                  ) : null}
                </Card>

                {/* A test staff sent to their own phone, before it goes out: replies only work once it's sent. */}
                {m.allow_replies && !m.sent_at ? (
                  <Card style={{ gap: Spacing.one }}>
                    <T variant="cardTitle">🧪 Test preview</T>
                    <T variant="small">
                      Members will see a reply box here. Replies open once you send it for real; they’ll come to Staff
                      tools → Feedback.
                    </T>
                  </Card>
                ) : m.allow_replies ? (
                  <Card style={{ gap: Spacing.two }}>
                    {sent ? (
                      <View style={{ gap: Spacing.one }}>
                        <T color={Brand.blue}>Sent! Thanks for writing back.</T>
                        <T variant="small">
                          If we answer, you’ll get a notification, and it shows under Account → Your feedback & replies.
                        </T>
                        <Button small tone="ghost" label="See your replies" onPress={() => router.push('/my-feedback')} />
                      </View>
                    ) : null}
                    <Field
                      label={sent ? 'Add something' : 'Reply to Wichita Life'}
                      value={reply}
                      onChangeText={setReply}
                      placeholder="Write your reply…"
                      multiline
                      maxLength={1000}
                      style={{ minHeight: 80, textAlignVertical: 'top' }}
                    />
                    <T variant="small">Only the Wichita Life team sees replies.</T>
                    {error ? (
                      <T variant="small" color={Brand.redText}>
                        {error}
                      </T>
                    ) : null}
                    <Button
                      tone="red"
                      label={sending ? 'Sending…' : 'Send reply'}
                      disabled={sending || !reply.trim()}
                      onPress={send}
                    />
                  </Card>
                ) : null}
              </>
            ) : null}
          </>
        )}
      </Screen>
    </SafeAreaView>
  );
}
