import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, AppState, Platform, Share, View } from 'react-native';
import { WebView } from 'react-native-webview';

import { Button, T } from '@/components/ui';
import { Brand, Spacing } from '@/constants/theme';
import { useAuth } from '@/lib/auth';
import { openLink } from '@/lib/links';
import { WEB_URL } from '@/lib/referral';
import { supabase } from '@/lib/supabase';

/** What a game page sends when the player taps "Challenge a friend". */
export type GameShare = { text: string; url: string; [key: string]: unknown };

/**
 * One of the members-only games on the website (Wichita Mini Golf at /golf, Air Capital Pinball at /pinball,
 * Troll Patrol at /troll-patrol)
 * inside the app. They need a sign-in, so the app hands over the member's current access token in the
 * address's #fragment (never sent to a server). The game uses it for the leaderboard and never refreshes it,
 * so the app's own sign-in is left alone. Tokens last an hour, so while the game is open the app passes in a
 * fresh one (window.WL_APP_TOKEN, which every game reads) whenever it renews its sign-in or comes back to the
 * front; otherwise scores posted after an hour were quietly lost. Links that leave the game open in the browser, and "Challenge a
 * friend" opens the phone's share sheet.
 *
 * `base` is the game's folder on the website; `path` is the page to open inside it (a shared challenge, say).
 */
export function MemberGameFrame({
  base,
  path,
  name,
  background,
  onShare,
}: {
  base: '/golf' | '/pinball' | '/troll-patrol' | '/seneca-street-liquor';
  path?: string;
  /** "Wichita Mini Golf", for the signed-out message. */
  name: string;
  /** The game's own background, shown while it loads. */
  background: string;
  onShare?: (msg: GameShare) => void;
}) {
  const { session } = useAuth();
  const [token, setToken] = useState<string | null>();
  const web = useRef<WebView<object>>(null);

  // Keep the open game's sign-in fresh.
  useEffect(() => {
    if (!supabase || !token) return;
    const sb = supabase;
    let last = token;
    const give = (t: string | undefined) => {
      if (!t || t === last) return;
      last = t;
      web.current?.injectJavaScript(
        `(function(){var t=${JSON.stringify(t)};window.WL_APP_TOKEN=t;try{sessionStorage.setItem('wl:app-token',t)}catch(e){}})();true;`,
      );
    };
    const check = async () => {
      let { data } = await sb.auth.getSession();
      if (data.session && (data.session.expires_at ?? 0) * 1000 - Date.now() < 15 * 60 * 1000) {
        ({ data } = await sb.auth.refreshSession());
      }
      give(data.session?.access_token);
    };
    const auth = sb.auth.onAuthStateChange((_e, s) => give(s?.access_token));
    const app = AppState.addEventListener('change', (st) => {
      if (st === 'active') check().catch(() => {});
    });
    const timer = setInterval(() => check().catch(() => {}), 5 * 60 * 1000);
    return () => {
      auth.data.subscription.unsubscribe();
      app.remove();
      clearInterval(timer);
    };
  }, [token]);

  useEffect(() => {
    let live = true;
    (async () => {
      if (!supabase) return setToken(null);
      let { data } = await supabase.auth.getSession();
      let current = data.session;
      // Hand over a token with plenty of time left on it (they last an hour).
      if (current && (current.expires_at ?? 0) * 1000 - Date.now() < 20 * 60 * 1000) {
        ({ data } = await supabase.auth.refreshSession());
        current = data.session ?? current;
      }
      if (live) setToken(current?.access_token ?? null);
    })().catch(() => live && setToken(null));
    return () => {
      live = false;
    };
  }, [session?.user.id]);

  if (token === undefined) {
    return (
      <View style={{ flex: 1, justifyContent: 'center' }}>
        <ActivityIndicator color={Brand.blue} />
      </View>
    );
  }
  if (!token) {
    return (
      <View style={{ flex: 1, justifyContent: 'center', padding: Spacing.four, gap: Spacing.three }}>
        <T style={{ textAlign: 'center' }} color={Brand.white}>
          {name} is free for Wichita Life members. Sign in to play.
        </T>
        <Button
          tone="orange"
          label="Sign in to play"
          onPress={() => router.push({ pathname: '/sign-in', params: { reason: `Sign in to play ${name}` } })}
        />
      </View>
    );
  }
  const page = path?.startsWith(base) ? path : `${base}/`;
  return (
    <WebView
      ref={web}
      source={{ uri: `${WEB_URL}${page}#app=${encodeURIComponent(token)}` }}
      style={{ flex: 1, backgroundColor: background }}
      javaScriptEnabled
      domStorageEnabled
      scrollEnabled={false}
      bounces={false}
      overScrollMode="never"
      startInLoadingState
      renderLoading={() => (
        <View style={{ flex: 1, justifyContent: 'center', backgroundColor: background }}>
          <ActivityIndicator color={Brand.white} />
        </View>
      )}
      setSupportMultipleWindows={false}
      onShouldStartLoadWithRequest={(req) => {
        if (req.url.startsWith(`${WEB_URL}${base}`) || req.url === 'about:blank') return true;
        openLink(req.url);
        return false;
      }}
      onMessage={(e) => {
        let msg: Partial<GameShare> & { type?: string };
        try {
          msg = JSON.parse(e.nativeEvent.data);
        } catch {
          return;
        }
        // Only this game's own share links, and only to this game's pages.
        if (msg.type !== 'share' || typeof msg.text !== 'string' || typeof msg.url !== 'string') return;
        if (!msg.url.startsWith(`${WEB_URL}${base}`)) return;
        onShare?.(msg as GameShare);
        Share.share(Platform.OS === 'ios' ? { message: msg.text, url: msg.url } : { message: `${msg.text} ${msg.url}` }).catch(() => {});
      }}
    />
  );
}
