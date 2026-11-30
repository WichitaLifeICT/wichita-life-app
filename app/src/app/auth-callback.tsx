import * as Linking from 'expo-linking';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Platform, View } from 'react-native';

import { Button, T } from '@/components/ui';
import { Brand, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { finishSignIn, linkSignInError, trackSignIn, useAuth, verifyEmailLink } from '@/lib/auth';
import { goToNextPage } from '@/lib/next-page';

// On web, a failed link comes back with the reason in the URL.
function webError() {
  if (Platform.OS !== 'web') return undefined;
  const params = new URLSearchParams(window.location.search + '&' + window.location.hash.slice(1));
  return params.get('error_description') ?? undefined;
}

// Plain-English reasons. The common one: Gmail (or another app) opened the link in its own browser,
// which isn't the app or browser that asked for it, so it can't finish there.
function friendly(message: string) {
  if (/code verifier|code_verifier|flow state/i.test(message)) {
    return 'The link opened in a different app or browser than the one you signed in from (Gmail often does this).';
  }
  return message.replace(/\.$/, '') + '.';
}

const STUCK_AFTER_MS = 12000;

/**
 * The sign-in email's link: app.wichitalifeict.com/auth-callback?token_hash=…&to=<where sign-in started>.
 * `forApp` when they asked from the app: a phone that opens the link in its browser instead of the app
 * (some mail apps do) hands it over to the app.
 */
function webEmailLink() {
  if (Platform.OS !== 'web') return null;
  const q = new URLSearchParams(window.location.search);
  const hash = q.get('token_hash');
  if (!hash) return null;
  return {
    hash,
    forApp: /^wichitalife:/i.test(q.get('to') ?? ''),
    appUrl: `wichitalife://auth-callback?token_hash=${encodeURIComponent(hash)}&type=email`,
  };
}

/** Sign-in links and Google land here. Web finishes on its own; phones exchange the code. */
export default function AuthCallback() {
  const theme = useTheme();
  const url = Linking.useLinkingURL();
  const { session, profile } = useAuth();
  const [error, setError] = useState<string | undefined>(() => {
    const e = webError();
    return e ? friendly(e) : undefined;
  });
  const [emailLink] = useState(webEmailLink);
  // Sign-ins started in the app go back to the app; the website signs in itself.
  const [handingToApp, setHandingToApp] = useState(Boolean(emailLink?.forApp));
  const signInHere = () => {
    if (!emailLink) return;
    setHandingToApp(false);
    verifyEmailLink(emailLink.hash).catch((e: Error) => setError(friendly(e.message)));
  };
  useEffect(() => {
    if (!emailLink) return;
    if (emailLink.forApp) window.location.href = emailLink.appUrl;
    else verifyEmailLink(emailLink.hash).catch((e: Error) => setError(friendly(e.message)));
    // Once, as the page opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (Platform.OS === 'web' || !url) return;
    finishSignIn(url).catch((e: Error) => setError(friendly(e.message)));
  }, [url]);

  // Web: the link is finished by the Supabase client as the page loads; surface it if that failed.
  const [linkHadCode] = useState(() => Platform.OS === 'web' && new URLSearchParams(window.location.search).has('code'));
  useEffect(() => {
    if (Platform.OS !== 'web') return;
    linkSignInError(linkHadCode)
      .then((m) => m && setError((prev) => prev ?? friendly(m)))
      .catch(() => {});
  }, [linkHadCode]);

  // Never spin forever (unless it's waiting on them to open the app).
  useEffect(() => {
    if (handingToApp) return;
    const t = setTimeout(
      () => setError((prev) => prev ?? 'Signing in is taking longer than it should.'),
      STUCK_AFTER_MS,
    );
    return () => clearTimeout(t);
  }, [handingToApp]);

  // On the website the session can arrive before the app is listening for sign-ins (Google and email
  // links finish as the page loads), so count it here too; trackSignIn counts each person once.
  useEffect(() => {
    if (Platform.OS === 'web' && session) trackSignIn(session);
  }, [session]);

  useEffect(() => {
    if (!session || !profile) return;
    if (!profile.display_name) router.replace('/sign-in');
    else if (!goToNextPage()) router.replace('/');
  }, [session, profile]);

  return (
    <View
      style={{
        flex: 1,
        alignItems: 'center',
        justifyContent: 'center',
        gap: Spacing.three,
        backgroundColor: theme.background,
        padding: Spacing.four,
      }}>
      {handingToApp && !session && !error ? (
        <>
          <T variant="title" style={{ textAlign: 'center' }}>
            Open the Wichita Life app to finish signing in
          </T>
          <Button tone="red" label="Open the app" onPress={() => (window.location.href = emailLink!.appUrl)} />
          <Button tone="ghost" label="Sign in on this website instead" onPress={signInHere} />
        </>
      ) : error ? (
        <>
          <T variant="title">That sign-in link didn&apos;t work</T>
          <T variant="small" style={{ textAlign: 'center' }}>
            {error} Go back to where you typed your email and enter the code from the email instead. The code works
            on any device.
          </T>
          <Button tone="red" label="Try again" onPress={() => router.replace('/sign-in')} />
        </>
      ) : (
        <>
          <ActivityIndicator color={Brand.blue} />
          <T variant="small">Signing you in…</T>
        </>
      )}
    </View>
  );
}
