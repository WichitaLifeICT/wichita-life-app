import { usePathname } from 'expo-router';
import { useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import QRCode from 'react-native-qrcode-svg';

import { Brand, Fonts, Radius, Spacing } from '@/constants/theme';
import { track } from '@/lib/analytics';
import { appStoreUrl, getAppLink, ON_GOOGLE_PLAY, playUrl, webDevice } from '@/lib/app-stores';

/**
 * The website's slim "Get the free app" bar, on computers only: a code to scan with a phone, both store
 * links, and a close button that hides it for 30 days. iPhones already get Safari's own App Store banner
 * (the apple-itunes-app tag in public/index.html). Hidden on full-screen games, sign-in and /get itself.
 */
const FROM = 'web_bar';
const CLOSED_KEY = 'wl_app_bar_closed';
const HIDE_FOR_MS = 30 * 24 * 60 * 60 * 1000;
const HIDDEN_ON = ['/get', '/mini-golf', '/air-pinball', '/auth-callback', '/sign-in', '/welcome', '/hello'];
const HIDDEN_UNDER = ['/admin', '/game/', '/golf', '/pinball', '/troll-patrol'];

function closedRecently() {
  try {
    const at = Number(globalThis.localStorage?.getItem(CLOSED_KEY));
    return at > 0 && Date.now() - at < HIDE_FOR_MS;
  } catch {
    return false;
  }
}

export function GetAppBar() {
  const pathname = usePathname();
  // The website is drawn in the browser, so the device and the saved choice are known from the first draw.
  const { width } = useWindowDimensions();
  const [show, setShow] = useState(() => Platform.OS === 'web' && webDevice() === 'desktop' && !closedRecently());
  // A narrow window (a computer's browser squeezed small) has no room for the bar.
  if (!show || width < 760 || HIDDEN_ON.includes(pathname) || HIDDEN_UNDER.some((p) => pathname.startsWith(p))) return null;

  const open = (store: 'app_store' | 'google_play') => {
    track('app_store_tapped', { from: FROM, store });
    window.open(store === 'app_store' ? appStoreUrl(FROM) : playUrl(FROM), '_blank', 'noopener');
  };
  const close = () => {
    track('app_bar_closed', {});
    try {
      globalThis.localStorage?.setItem(CLOSED_KEY, String(Date.now()));
    } catch {}
    setShow(false);
  };

  return (
    <View style={styles.bar} accessibilityRole="banner">
      <View style={styles.row}>
        <View style={styles.qr}>
          <QRCode value={getAppLink(FROM)} size={56} color={Brand.navy} backgroundColor={Brand.white} />
        </View>
        <View style={styles.words}>
          <Text style={styles.title}>Get the free Wichita Life app</Text>
          <Text style={styles.sub}>
            Scan with your phone’s camera. Giveaway alerts, event reminders and plans with friends work best there.
          </Text>
        </View>
        <View style={styles.stores}>
          <Pressable onPress={() => open('app_store')} style={styles.store} accessibilityRole="link">
            <Text style={styles.storeText}>App Store</Text>
          </Pressable>
          {ON_GOOGLE_PLAY ? (
            <Pressable onPress={() => open('google_play')} style={styles.store} accessibilityRole="link">
              <Text style={styles.storeText}>Google Play</Text>
            </Pressable>
          ) : null}
        </View>
        <Pressable onPress={close} style={styles.close} accessibilityRole="button" accessibilityLabel="Close">
          <Text style={styles.closeText}>×</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  // Navy, so it reads apart from the orange page header right under it.
  bar: { backgroundColor: Brand.navy },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
    width: '100%',
    maxWidth: 820,
    alignSelf: 'center',
    paddingVertical: Spacing.two,
    paddingHorizontal: Spacing.three,
  },
  qr: { padding: 4, backgroundColor: Brand.white, borderRadius: 6 },
  words: { flex: 1, minWidth: 0, gap: 1 },
  title: { fontFamily: Fonts.display, fontSize: 16, color: Brand.white },
  sub: { fontFamily: Fonts.bodySemi, fontSize: 12.5, lineHeight: 17, color: Brand.white },
  stores: { flexDirection: 'row', gap: Spacing.two },
  store: {
    backgroundColor: Brand.orange,
    borderRadius: Radius.button,
    paddingVertical: 7,
    paddingHorizontal: 12,
  },
  storeText: { fontFamily: Fonts.displaySemi, fontSize: 12.5, color: Brand.navy },
  close: { width: 32, height: 32, alignItems: 'center', justifyContent: 'center', borderRadius: Radius.pill },
  closeText: { fontFamily: Fonts.display, fontSize: 22, lineHeight: 24, color: Brand.white },
});
