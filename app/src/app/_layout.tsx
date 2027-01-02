import { CaveatBrush_400Regular } from '@expo-google-fonts/caveat-brush';
import { OpenSans_400Regular, OpenSans_600SemiBold, OpenSans_700Bold } from '@expo-google-fonts/open-sans';
import { Poppins_600SemiBold, Poppins_700Bold, Poppins_800ExtraBold } from '@expo-google-fonts/poppins';
import { DarkTheme, DefaultTheme, Stack, ThemeProvider, useGlobalSearchParams, usePathname } from 'expo-router';
import { useFonts } from 'expo-font';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { PostHogProvider, PostHogSurveyProvider } from 'posthog-react-native';
import { useEffect, type ReactNode } from 'react';
import { Platform, View } from 'react-native';

import { CrashScreen } from '@/components/crash-screen';
import { GetAppBar } from '@/components/get-app-bar';
import '@/lib/stale-bundle';
import { Brand, Colors } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { posthog, useTeamDeviceFlag } from '@/lib/analytics';
import { useBackgroundUpdates } from '@/lib/app-updates';
import { AuthProvider } from '@/lib/auth';
import { useOnboardingPrompt, useSignUpIntro } from '@/lib/onboarding';
import { usePushNotifications } from '@/lib/push';
import { useReferralCapture } from '@/lib/referral';
import { addInstallTags } from '@/lib/web-install';

SplashScreen.preventAutoHideAsync();

/** App-wide listeners: invite links, push notifications and the one-time welcome. */
// The website can be added to a home screen like an app.
addInstallTags();

function AppEffects() {
  useReferralCapture();
  useTeamDeviceFlag();
  usePushNotifications();
  useOnboardingPrompt();
  useSignUpIntro();
  return null;
}

// PostHog's automatic screen tracking doesn't see Expo Router screens, so record each one here.
function ScreenTracker() {
  const pathname = usePathname();
  const { id } = useGlobalSearchParams<{ id?: string }>();
  useEffect(() => {
    posthog?.screen(pathname, id ? { id } : undefined);
    // Web: back to the plain title; guide and event pages set their own (useWebTitle).
    if (Platform.OS === 'web') document.title = 'Wichita Life';
  }, [pathname, id]);
  return null;
}

// In-app polls are set up in PostHog (Surveys → New survey → Popover); they show
// here without an app update. Styled to match the app unless a survey sets its own look.
const SURVEY_LOOK = {
  backgroundColor: '#FFFAF1',
  textColor: Brand.navy,
  borderColor: Brand.navy,
  submitButtonColor: Brand.red,
  submitButtonTextColor: Brand.white,
  ratingButtonColor: '#FFFFFF',
  ratingButtonActiveColor: Brand.blue,
  inputBackground: '#FFFFFF',
  inputTextColor: '#1D2433',
  thankYouMessageHeader: 'Thanks, Wichita!',
};

function Analytics({ children }: { children: ReactNode }) {
  if (!posthog) return children;
  return (
    <PostHogProvider client={posthog} autocapture={{ captureScreens: false }}>
      <PostHogSurveyProvider client={posthog} defaultSurveyAppearance={SURVEY_LOOK}>
        {children}
      </PostHogSurveyProvider>
    </PostHogProvider>
  );
}

// Any screen that crashes while drawing shows CrashScreen (and reports it) instead of a blank app.
export { CrashScreen as ErrorBoundary };

export default function RootLayout() {
  const scheme = useColorScheme() === 'dark' ? 'dark' : 'light';
  const colors = Colors[scheme];
  useBackgroundUpdates();
  const [fontsLoaded, fontError] = useFonts({
    Poppins_600SemiBold,
    Poppins_700Bold,
    Poppins_800ExtraBold,
    OpenSans_400Regular,
    OpenSans_600SemiBold,
    OpenSans_700Bold,
    CaveatBrush_400Regular,
  });

  useEffect(() => {
    if (fontsLoaded || fontError) SplashScreen.hideAsync();
  }, [fontsLoaded, fontError]);

  if (!fontsLoaded && !fontError) return null;

  const base = scheme === 'dark' ? DarkTheme : DefaultTheme;
  const navTheme = {
    ...base,
    colors: {
      ...base.colors,
      background: colors.background,
      card: colors.card,
      text: colors.text,
      primary: colors.script,
    },
  };

  return (
    <Analytics>
      <AuthProvider>
        <AppEffects />
        <ScreenTracker />
        <ThemeProvider value={navTheme}>
          <StatusBar style={scheme === 'dark' ? 'light' : 'dark'} />
          <View style={{ flex: 1 }}>
            {/* Website on a computer only: a slim "Get the free app" bar above every page. */}
            <GetAppBar />
            <Stack screenOptions={{ headerShown: false }}>
              <Stack.Screen name="(tabs)" />
              <Stack.Screen name="event/[id]" options={{ presentation: 'modal' }} />
              <Stack.Screen name="jobs" />
              <Stack.Screen name="game/[id]" options={{ presentation: 'fullScreenModal' }} />
              <Stack.Screen name="mini-golf" options={{ presentation: 'fullScreenModal', gestureEnabled: false }} />
              <Stack.Screen name="air-pinball" options={{ presentation: 'fullScreenModal', gestureEnabled: false }} />
              <Stack.Screen name="sign-in" options={{ presentation: 'modal' }} />
              <Stack.Screen name="account" options={{ presentation: 'modal' }} />
              <Stack.Screen name="auth-callback" />
              <Stack.Screen name="new-post" options={{ presentation: 'modal' }} />
              <Stack.Screen name="thread/[id]" />
              <Stack.Screen name="group/[slug]" />
              <Stack.Screen name="special/[id]" />
              <Stack.Screen name="story/[id]" />
              <Stack.Screen name="guide/[slug]" />
              <Stack.Screen name="near-me" />
              <Stack.Screen name="shop" options={{ animation: 'none' }} />
              <Stack.Screen name="my-feedback" />
              <Stack.Screen name="message/[id]" />
              <Stack.Screen name="notifications" />
              <Stack.Screen name="guides" />
              <Stack.Screen name="musicians/index" />
              <Stack.Screen name="musicians/[slug]" />
              <Stack.Screen name="picks" />
              <Stack.Screen name="eat" />
              <Stack.Screen name="things-to-do" />
              <Stack.Screen name="report/[code]" />
              <Stack.Screen name="plans/index" />
              <Stack.Screen name="plans/[id]" />
              <Stack.Screen name="p/[code]" />
              <Stack.Screen name="friends" />
              <Stack.Screen name="f/[code]" />
              <Stack.Screen name="add-to-plan" options={{ presentation: 'modal' }} />
              <Stack.Screen name="feedback" options={{ presentation: 'modal' }} />
              <Stack.Screen name="nominate" options={{ presentation: 'modal' }} />
              <Stack.Screen name="search" options={{ presentation: 'modal' }} />
              <Stack.Screen name="suggest-special" options={{ presentation: 'modal' }} />
              <Stack.Screen name="suggest-club" options={{ presentation: 'modal' }} />
              <Stack.Screen name="welcome" options={{ presentation: 'fullScreenModal', gestureEnabled: false }} />
              <Stack.Screen name="hello" options={{ presentation: 'modal' }} />
              <Stack.Screen name="admin" />
              <Stack.Screen name="privacy" />
              <Stack.Screen name="terms" />
              <Stack.Screen name="giveaway-rules" />
              <Stack.Screen name="support" />
              <Stack.Screen name="get" />
            </Stack>
          </View>
        </ThemeProvider>
      </AuthProvider>
    </Analytics>
  );
}
