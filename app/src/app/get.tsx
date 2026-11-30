import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Platform, View } from 'react-native';
import QRCode from 'react-native-qrcode-svg';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button, Card, Screen, Sticker, T } from '@/components/ui';
import { Brand, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { posthog, track } from '@/lib/analytics';
import { appStoreUrl, getAppLink, ON_GOOGLE_PLAY, playUrl, webDevice, type Device } from '@/lib/app-stores';

/**
 * The one link to share for the app: app.wichitalifeict.com/get?from=newsletter (or instagram, flyer…).
 * Counts the tap by source, then sends iPhones to the App Store and Android phones to Google Play, each
 * tagged with the source so App Store Connect and the Play Console can count installs by it. Computers
 * get both store buttons and a QR code. On a phone that already has the app, the link opens the app.
 * The store links and IDs live in lib/app-stores.ts.
 */

/** Letters, numbers, - and _ only, so the source can't break a store link. */
const cleanSource = (raw?: string | string[]) =>
  (Array.isArray(raw) ? raw[0] : raw ?? '').toLowerCase().replace(/[^a-z0-9_-]/g, '').slice(0, 40) || 'direct';

/** Gives PostHog a moment to send the tap before the page leaves for the store. */
const sendNow = () => Promise.race([posthog?.flush(), new Promise((r) => setTimeout(r, 800))]);

export default function GetTheApp() {
  const theme = useTheme();
  const params = useLocalSearchParams<{ from?: string }>();
  const from = cleanSource(params.from);
  // The website is a single page drawn in the browser, so the browser is known from the first draw.
  const [device] = useState<Device | undefined>(() => (Platform.OS === 'web' ? webDevice() : undefined));

  useEffect(() => {
    if (!device) {
      // The link opened the app itself (it's already installed): count it and go home.
      track('app_link_opened', { from, device: Platform.OS === 'ios' ? 'ios' : 'android' });
      router.replace('/');
      return;
    }
    track('app_link_opened', { from, device });
    if (device === 'ios' || (device === 'android' && ON_GOOGLE_PLAY)) {
      sendNow().then(() => window.location.replace(device === 'ios' ? appStoreUrl(from) : playUrl(from)));
    }
  }, [from, device]);

  const goStore = (store: 'app_store' | 'google_play') => {
    track('app_store_tapped', { from, store });
    sendNow().then(() => (window.location.href = store === 'app_store' ? appStoreUrl(from) : playUrl(from)));
  };
  const leaving = device === 'ios' || (device === 'android' && ON_GOOGLE_PLAY);

  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: theme.background }}>
      <Screen>
        <Sticker color={Brand.orange} shadow={Brand.blue}>
          <T variant="script" color={Brand.navy}>
            Hey, Wichita.
          </T>
          <T variant="heading" color={Brand.navy}>
            Get the Wichita Life app
          </T>
          <T color={Brand.navy}>
            Every event and live show in town, giveaways from local spots, and plans with friends. Free.
          </T>
        </Sticker>

        {!device || leaving ? (
          <T>{device === 'ios' ? 'Opening the App Store…' : device ? 'Opening Google Play…' : ''}</T>
        ) : null}

        {device === 'ios' ? (
          <Button tone="red" label="Open the App Store" onPress={() => goStore('app_store')} />
        ) : null}

        {device === 'android' ? (
          ON_GOOGLE_PLAY ? (
            <Button tone="red" label="Open Google Play" onPress={() => goStore('google_play')} />
          ) : (
            <Card style={{ gap: Spacing.two }}>
              <T variant="cardTitle">Coming soon to Google Play</T>
              <T>The Android app is almost here. In the meantime, everything works right here in your browser.</T>
              <Button tone="red" label="Use Wichita Life in my browser" onPress={() => router.replace('/')} />
            </Card>
          )
        ) : null}

        {device === 'desktop' ? (
          <>
            <View style={{ gap: Spacing.two }}>
              <Button tone="red" label="Download on the App Store" onPress={() => goStore('app_store')} />
              {ON_GOOGLE_PLAY ? (
                <Button tone="navy" label="Get it on Google Play" onPress={() => goStore('google_play')} />
              ) : (
                <T variant="small">Android: coming soon to Google Play.</T>
              )}
            </View>
            <Card style={{ alignItems: 'center', gap: Spacing.two }}>
              <T variant="cardTitle">On your phone? Scan this</T>
              <QRCode
                value={getAppLink(from)}
                size={180}
                color={Brand.navy}
                backgroundColor={Brand.white}
              />
            </Card>
            <Button tone="ghost" label="Or use it here in your browser" onPress={() => router.replace('/')} />
          </>
        ) : null}
      </Screen>
    </SafeAreaView>
  );
}
