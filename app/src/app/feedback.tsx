import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { KeyboardAvoidingView, Platform, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { errorMessage } from '@/lib/format';
import { Button, Card, Chip, ClosePill, Field, Screen, T } from '@/components/ui';
import { Brand, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { useTrack } from '@/lib/analytics';
import { useAuth } from '@/lib/auth';
import { sendFeedback, type FeedbackKind } from '@/lib/feedback';

const KINDS: { id: FeedbackKind; label: string; hint: string }[] = [
  { id: 'idea', label: 'Idea', hint: 'What would make Wichita Life better for you?' },
  { id: 'bug', label: 'Something’s broken', hint: 'What happened, and where in the app?' },
  { id: 'love', label: 'I love…', hint: 'What’s working for you? We’ll do more of it.' },
  { id: 'other', label: 'Other', hint: 'What’s on your mind?' },
];

export default function Feedback() {
  // `ask`: a question to answer instead of general feedback, like a guide's "What did we miss?".
  const { from, ask } = useLocalSearchParams<{ from?: string; ask?: string }>();
  const theme = useTheme();
  const track = useTrack();
  const { session } = useAuth();
  const [kind, setKind] = useState<FeedbackKind>('idea');
  const [message, setMessage] = useState('');
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string>();
  const hint = KINDS.find((k) => k.id === kind)!.hint;

  const submit = async () => {
    setBusy(true);
    setError(undefined);
    try {
      await sendFeedback({ kind, message, contactEmail: session ? undefined : email, screen: from });
      track('feedback_sent', { kind });
      setSent(true);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: theme.background }}>
      <View
        style={{
          paddingHorizontal: Spacing.three,
          paddingTop: Spacing.three,
          paddingBottom: Spacing.one,
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: Spacing.two,
        }}>
        <T variant="title">{ask ? 'Tell us' : 'Send feedback'}</T>
        <ClosePill label={sent ? 'Done' : 'Cancel'} onPress={() => router.back()} />
      </View>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <Screen>
          {sent ? (
            <Card style={{ gap: Spacing.two }}>
              <T variant="cardTitle">Thank you!</T>
              <T variant="small">
                The Wichita Life team reads every note.{' '}
                {session
                  ? 'If we reply, you’ll get a notification, and our reply shows under Your feedback & replies on your Account page.'
                  : email
                    ? 'If we have a question, we’ll get back to you.'
                    : ''}
              </T>
              <Button tone="red" label="Back to the app" onPress={() => router.back()} />
            </Card>
          ) : (
            <View style={{ gap: Spacing.three }}>
              {ask ? (
                <T>{ask}</T>
              ) : (
                <>
                  <T>We’re building this for Wichita, so tell us what you think. Every note gets read.</T>
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two }}>
                    {KINDS.map((k) => (
                      <Chip key={k.id} label={k.label} active={kind === k.id} onPress={() => setKind(k.id)} />
                    ))}
                  </View>
                </>
              )}
              <Field
                label={ask ? 'Your answer' : 'Your feedback'}
                value={message}
                onChangeText={setMessage}
                placeholder={ask ? 'The place, and why it belongs' : hint}
                multiline
                maxLength={4000}
                style={{ minHeight: 140, textAlignVertical: 'top' }}
              />
              {session ? (
                <T variant="small">Sent from your account, so we can follow up if needed.</T>
              ) : (
                <Field
                  label="Email (optional, if you’d like a reply)"
                  value={email}
                  onChangeText={setEmail}
                  autoCapitalize="none"
                  keyboardType="email-address"
                  inputMode="email"
                  placeholder="you@example.com"
                />
              )}
              {error ? (
                <T variant="small" color={Brand.redText}>
                  {error}
                </T>
              ) : null}
              <Button
                tone="red"
                label={busy ? 'Sending…' : ask ? 'Send' : 'Send feedback'}
                disabled={busy || message.trim().length < 3}
                onPress={submit}
              />
            </View>
          )}
        </Screen>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
