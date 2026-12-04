import AsyncStorage from '@react-native-async-storage/async-storage';
import { router, usePathname } from 'expo-router';
import { useEffect, useRef } from 'react';
import { Platform } from 'react-native';

import { useAuth } from '@/lib/auth';

// Don't interrupt signing in or a game in progress; the welcome waits until they're back.
const NOT_NOW = ['/welcome', '/sign-in', '/auth-callback'];

/** Opens the welcome screens once for members who have a name but haven't been through them. */
export function useOnboardingPrompt() {
  const { session, profile } = useAuth();
  const pathname = usePathname();
  const shown = useRef(false);
  const due = Boolean(session && profile?.display_name && !profile.onboarded_at);
  const wait = NOT_NOW.includes(pathname) || pathname.startsWith('/game');

  useEffect(() => {
    if (!due || wait || shown.current) return;
    // A moment's pause lets the sign-in sheet finish closing first.
    const t = setTimeout(() => {
      shown.current = true;
      router.push('/welcome');
    }, 600);
    return () => clearTimeout(t);
  }, [due, wait]);
}

const INTRO_KEY = 'wl:signup-intro-shown';

/**
 * On a phone's first open while signed out, shows "Sign up to enter this week's giveaway" (app/hello.tsx)
 * once, from Today only: never over a link someone opened, a game or signing in. Phones that already had
 * the app signed out see it once after updating too.
 */
export function useSignUpIntro() {
  const { session, loading } = useAuth();
  const pathname = usePathname();
  const shown = useRef(false);

  useEffect(() => {
    if (Platform.OS === 'web' || loading || session || pathname !== '/' || shown.current) return;
    let live = true;
    let t: ReturnType<typeof setTimeout> | undefined;
    AsyncStorage.getItem(INTRO_KEY).then(
      (seen) => {
        if (seen || !live) return;
        // A moment on Today first, so it doesn't fight the launch screen.
        t = setTimeout(() => {
          shown.current = true;
          AsyncStorage.setItem(INTRO_KEY, new Date().toISOString()).catch(() => {});
          router.push('/hello');
        }, 1200);
      },
      () => {},
    );
    return () => {
      live = false;
      if (t) clearTimeout(t);
    };
  }, [loading, session, pathname]);
}
