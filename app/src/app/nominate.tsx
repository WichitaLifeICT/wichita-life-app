import { router } from 'expo-router';
import { useState } from 'react';
import { KeyboardAvoidingView, Platform, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { errorMessage } from '@/lib/format';
import { Button, Card, Chip, ClosePill, Field, Screen, T } from '@/components/ui';
import { Brand, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { useTrack } from '@/lib/analytics';
import { useAuth } from '@/lib/auth';
import { nominateSpotlight } from '@/lib/feedback';

export default function Nominate() {
  const theme = useTheme();
  const track = useTrack();
  const { session } = useAuth();
  const [who, setWho] = useState('');
  const [why, setWhy] = useState('');
  const [link, setLink] = useState('');
  // Their favorite Wichita spots: every Spotlight shares the person's top picks.
  const [picks, setPicks] = useState('');
  const [self, setSelf] = useState(false);
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string>();

  const submit = async () => {
    setBusy(true);
    setError(undefined);
    try {
      await nominateSpotlight({ who, why, link, picks, self, contactEmail: session ? undefined : email });
      track('spotlight_nominated', { signed_in: !!session, self, picks: !!picks.trim() });
      setSent(true);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  const reset = () => {
    setWho('');
    setWhy('');
    setLink('');
    setPicks('');
    setSelf(false);
    setSent(false);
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
        <T variant="title">Nominate a Spotlight</T>
        <ClosePill label={sent ? 'Done' : 'Cancel'} onPress={() => router.back()} />
      </View>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <Screen>
          {sent ? (
            <Card style={{ gap: Spacing.two }}>
              <T variant="cardTitle">Thanks for the nomination!</T>
              <T variant="small">
                The Wichita Life team reads every one.{' '}
                {session || email ? (self ? 'If we feature you, we’ll be in touch.' : 'If we feature them, we’ll let you know.') : ''}
              </T>
              <Button tone="red" label="Back to the app" onPress={() => router.back()} />
              <Button tone="ghost" label="Nominate someone else" onPress={reset} />
            </Card>
          ) : (
            <View style={{ gap: Spacing.three }}>
              <T>
                Spotlights feature Wichitans, small businesses and groups doing good, along with their favorite local
                spots. Nominate yourself or someone you know.
              </T>
              <View style={{ gap: Spacing.one }}>
                <T variant="label">Who’s it for?</T>
                <View style={{ flexDirection: 'row', gap: Spacing.two }}>
                  <Chip label="Someone else" active={!self} onPress={() => setSelf(false)} />
                  <Chip label="Me" active={self} onPress={() => setSelf(true)} />
                </View>
              </View>
              <Field
                label={self ? 'Your name (or your business or group)' : 'Who are you nominating?'}
                value={who}
                onChangeText={setWho}
                placeholder="A person, business, or group"
                maxLength={200}
              />
              <Field
                label={self ? 'Tell us about you' : 'Why should we feature them?'}
                value={why}
                onChangeText={setWhy}
                placeholder={self ? 'What you do and why it matters to you' : 'What they do, what makes them special, how you know them'}
                multiline
                maxLength={3000}
                style={{ minHeight: 140, textAlignVertical: 'top' }}
              />
              <Field
                label={self ? 'Your favorite Wichita spots (optional)' : 'Their favorite Wichita spots, if you know them (optional)'}
                value={picks}
                onChangeText={setPicks}
                placeholder="Places to eat, shop or hang out, like: Red Bird, Sabor, Meddy’s"
                multiline
                maxLength={1000}
                style={{ minHeight: 80, textAlignVertical: 'top' }}
              />
              <Field
                label={self ? 'Your website or social (optional)' : 'Their website or social (optional)'}
                value={link}
                onChangeText={setLink}
                autoCapitalize="none"
                inputMode="url"
                placeholder="instagram.com/…"
                maxLength={300}
              />
              {session ? (
                <T variant="small">Sent from your account, so we can follow up if needed.</T>
              ) : (
                <Field
                  label="Your email (optional, so we can follow up)"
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
                label={busy ? 'Sending…' : 'Send nomination'}
                disabled={busy || who.trim().length < 2 || why.trim().length < 3}
                onPress={submit}
              />
            </View>
          )}
        </Screen>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
