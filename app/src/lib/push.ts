import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Application from 'expo-application';
import Constants from 'expo-constants';
import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import { AndroidImportance } from 'expo-notifications';
import { router, type Href } from 'expo-router';
import { useEffect, useState } from 'react';
import { AppState, Linking, Platform } from 'react-native';

import { track } from '@/lib/analytics';
import { useAuth } from '@/lib/auth';
import { markInboxRead } from '@/lib/inbox';
import { openLink } from '@/lib/links';
import { supabase } from '@/lib/supabase';

// Show notifications that arrive while the app is open, too.
if (Platform.OS !== 'web') {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: false,
      shouldSetBadge: false,
    }),
  });
}

export type PushPermission = 'granted' | 'denied' | 'undetermined' | 'unsupported';

// Android reports "denied" before it has ever asked (with canAskAgain still true), so only a "denied"
// the phone won't ask about again counts as a real no. Otherwise Android members were never asked.
export async function getPushPermission(): Promise<PushPermission> {
  if (Platform.OS === 'web' || !Device.isDevice) return 'unsupported';
  const { status, canAskAgain } = await Notifications.getPermissionsAsync();
  return status === 'denied' && canAskAgain ? 'undetermined' : status;
}

/**
 * The phone's notification permission, checked again each time the app comes back to the front, so turning
 * notifications on in Settings shows up as soon as someone returns.
 */
export function usePushPermission() {
  const [permission, setPermission] = useState<PushPermission>();
  useEffect(() => {
    const check = () => getPushPermission().then(setPermission, () => {});
    check();
    if (Platform.OS === 'web') return;
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active') check();
    });
    return () => sub.remove();
  }, []);
  return [permission, setPermission] as const;
}

/**
 * Once someone says no, the phone never lets the app ask again: they can only turn notifications on in
 * Settings. Android opens Wichita Life's notification page directly; iPhone opens Wichita Life's page in
 * Settings, where Notifications is the first row.
 */
export async function openNotificationSettings(from: 'account' | 'giveaway' | 'friends' | 'inbox') {
  track('notification_settings_opened', { from });
  if (Platform.OS === 'android' && Application.applicationId) {
    try {
      await Linking.sendIntent('android.settings.APP_NOTIFICATION_SETTINGS', [
        { key: 'android.provider.extra.APP_PACKAGE', value: Application.applicationId },
      ]);
      return;
    } catch {
      // Older Android: the app's info page, one tap from Notifications.
    }
  }
  await Linking.openSettings().catch(() => {});
}

/** What to tap once Settings opens, in this phone's words. */
export const SETTINGS_STEPS =
  Platform.OS === 'android'
    ? 'Turn on notifications for Wichita Life, then come back.'
    : 'Tap Notifications, turn on Allow Notifications, then come back.';

/** Goes where a push points: an app screen (`path`) or a web page (`url`, in the app's browser). */
export function openPushTarget(target: { path?: string; url?: string }) {
  if (target.url) openLink(target.url).catch(() => {});
  else if (target.path) router.push(target.path as Href);
}

/** Saves this phone's push token to the signed-in account. Quietly does nothing if it can't. */
async function saveToken() {
  if (!supabase) return;
  const { data } = await supabase.auth.getSession();
  const userId = data.session?.user.id;
  if (!userId) return;
  const projectId = Constants.expoConfig?.extra?.eas?.projectId as string | undefined;
  try {
    const { data: token } = await Notifications.getExpoPushTokenAsync({ projectId });
    // Moves this phone to whoever is signed in now, even if the last person's sign-out couldn't remove it.
    await supabase.rpc('save_push_token', { p_token: token, p_platform: Platform.OS });
  } catch {
    // No push service on this build yet (for example Android without Firebase set up).
  }
}

/** Asks for permission (once) and registers this phone. Returns whether notifications are on. */
export async function enablePush(
  source: 'onboarding' | 'giveaway' | 'settings' | 'save_event' | 'friends' | 'android_catch_up',
): Promise<boolean> {
  if (Platform.OS === 'web' || !Device.isDevice) return false;
  markPushAsked();
  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync('default', {
      name: 'Wichita Life',
      importance: AndroidImportance.HIGH,
    });
  }
  const current = await Notifications.getPermissionsAsync();
  let status = current.status;
  if (status !== 'granted' && current.canAskAgain) status = (await Notifications.requestPermissionsAsync()).status;
  const granted = status === 'granted';
  track('notification_permission_result', { granted, source });
  if (granted) await saveToken();
  return granted;
}

/**
 * Right after someone makes a friend: if this phone has never been asked about notifications, ask now,
 * so events and plans that friend sends can reach them. Does nothing if they already said yes or no.
 */
export function askAfterFriending() {
  getPushPermission().then(
    (p) => {
      if (p === 'undetermined') enablePush('friends').catch(() => {});
    },
    () => {},
  );
}

// Until Dec 2, 2026, Android phones were never asked about notifications (see getPushPermission), and
// a new install still runs that older code until its first update arrives. Phones that went through
// the welcome screens before the fix get asked once, the next time the app opens signed in. The welcome
// screens and every ask set this flag, so nobody is asked twice by this.
const PUSH_ASKED_KEY = 'wl:push-asked';

/** Notes that this phone has been offered notifications (asked, or chose "Not now" on welcome). */
export function markPushAsked() {
  AsyncStorage.setItem(PUSH_ASKED_KEY, '1').catch(() => {});
}

async function catchUpAndroid() {
  if (Platform.OS !== 'android') return;
  try {
    if (await AsyncStorage.getItem(PUSH_ASKED_KEY)) return;
    await enablePush('android_catch_up');
  } catch {}
}

/** Removes this phone's token when signing out, so the next person doesn't get your pushes. */
export async function forgetPushToken() {
  if (!supabase || Platform.OS === 'web' || !Device.isDevice) return;
  try {
    const projectId = Constants.expoConfig?.extra?.eas?.projectId as string | undefined;
    const { data: token } = await Notifications.getExpoPushTokenAsync({ projectId });
    await supabase.from('push_tokens').delete().eq('token', token);
  } catch {}
}

/**
 * Keeps the token fresh for signed-in members who already allowed notifications, and
 * opens the right screen when a notification is tapped (data.path, e.g. "/event/123").
 */
export function usePushNotifications() {
  const { session } = useAuth();
  const userId = session?.user.id;

  useEffect(() => {
    if (!userId) return;
    let last: PushPermission | undefined;
    getPushPermission().then((p) => {
      last = p;
      if (p === 'granted') saveToken();
      else if (p === 'undetermined') catchUpAndroid();
    });
    if (Platform.OS === 'web') return;
    // Someone who turned notifications on in the phone's Settings is registered the moment they come back.
    const sub = AppState.addEventListener('change', (s) => {
      if (s !== 'active') return;
      getPushPermission().then(
        (p) => {
          if (p === 'granted' && last !== undefined && last !== 'granted') {
            saveToken();
            track('notification_permission_result', { granted: true, source: 'phone_settings' });
          }
          last = p;
        },
        () => {},
      );
    });
    return () => sub.remove();
  }, [userId]);

  useEffect(() => {
    if (Platform.OS === 'web') return;
    const open = (response: Notifications.NotificationResponse | null) => {
      const data = response?.notification.request.content.data as
        | { path?: string; url?: string; reply_to?: string; notice?: string; topic?: string; job?: string; campaign?: string }
        | undefined;
      if (!data) return;
      // It's also on the Notifications screen: tapping the push counts as reading it there.
      if (data.notice) markInboxRead(data.notice).catch(() => {});
      const target = data.path ?? data.url;
      track('push_opened', {
        kind: data.topic ?? 'unknown',
        ...(data.job ? { job: data.job } : {}),
        ...(data.campaign ? { campaign: data.campaign } : {}),
        ...(target ? { target } : {}),
      });
      // A staff push that takes replies opens its message with a reply box (and a button to where it points).
      if (data.reply_to) router.push({ pathname: '/message/[id]', params: { id: data.reply_to } });
      else openPushTarget(data);
    };
    Notifications.getLastNotificationResponseAsync().then(open);
    const sub = Notifications.addNotificationResponseReceivedListener(open);
    return () => sub.remove();
  }, []);
}
