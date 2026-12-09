import { router } from 'expo-router';
import { useEffect } from 'react';
import { Platform, Pressable, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { LinkedText } from '@/components/linked-text';
import { BackBar, Button, Card, LoadState, Screen, T } from '@/components/ui';
import { Brand, Fonts, Spacing } from '@/constants/theme';
import { useQuery } from '@/hooks/use-query';
import { useTheme } from '@/hooks/use-theme';
import { useTrack } from '@/lib/analytics';
import { openStoreForThisDevice } from '@/lib/app-stores';
import { useAuth } from '@/lib/auth';
import { relativeTime } from '@/lib/format';
import { getInbox, markInboxRead, type InboxItem } from '@/lib/inbox';
import { openNotificationSettings, openPushTarget, SETTINGS_STEPS, usePushPermission } from '@/lib/push';

/** An emoji for each kind of notification, so the list is easy to scan. */
function icon(n: InboxItem) {
  const job = n.job ?? '';
  if (job === 'friend') return '👋';
  if (job === 'feedback_reply' || job === 'post_activity') return '💬';
  if (job.startsWith('giveaway')) return '🏆';
  if (job === 'reminders') return '⏰';
  if (job === 'week') return '📅';
  if (job === 'weekend' || job === 'tonight') return '🎉';
  if (job === 'daily') return '☀️';
  if (job === 'plan_join') return '🗓️';
  if (job === 'group') return '👥';
  if (job === 'interests') return '✨';
  if (job === 'staff_report') return '🚩';
  if (job.startsWith('staff_')) return '📣';
  return '🔔';
}

/**
 * Every notification Wichita Life sent you in the last 60 days, newest first, so one you swiped away or
 * missed is still here. Opening this screen marks them all read; tapping one goes where the push went.
 */
export default function NotificationsScreen() {
  const theme = useTheme();
  const track = useTrack();
  const { session } = useAuth();
  const q = useQuery(() => (session ? getInbox() : Promise.resolve([])), [session?.user.id]);
  const [push] = usePushPermission();
  const back = () => (router.canGoBack() ? router.back() : router.replace('/'));

  // Seen: clears the 🔔 count. The dots stay on this visit, so it's clear what was new.
  const hasUnread = q.data?.some((n) => !n.read_at);
  useEffect(() => {
    if (hasUnread) markInboxRead().catch(() => {});
  }, [hasUnread]);

  const open = (n: InboxItem) => {
    track('inbox_opened_item', { job: n.job ?? 'unknown' });
    if (n.data.reply_to) router.push({ pathname: '/message/[id]', params: { id: n.data.reply_to } });
    else openPushTarget(n.data);
  };

  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: theme.background }}>
      <BackBar onPress={back} />
      <Screen refreshing={q.refreshing} onRefresh={q.refresh}>
        <View style={{ gap: Spacing.one }}>
          <T variant="heading">Notifications</T>
          <T variant="small">Everything we’ve sent you in the last 60 days, even ones you swiped away.</T>
        </View>

        {!session ? (
          <Card style={{ gap: Spacing.two }}>
            <T>Sign in to see your notifications.</T>
            <Button
              tone="red"
              label="Sign in"
              onPress={() => router.push({ pathname: '/sign-in', params: { reason: 'Sign in to see your notifications' } })}
            />
          </Card>
        ) : (
          <>
            {Platform.OS === 'web' ? (
              <Card style={{ gap: Spacing.two }}>
                <T variant="small">These pop up on your phone when you have the free app, so you hear about them right away.</T>
                <Button
                  small
                  tone="navy"
                  label="📲 Get the free app"
                  onPress={() => track('app_store_tapped', { from: 'inbox_web', store: openStoreForThisDevice('inbox_web') })}
                />
              </Card>
            ) : push === 'denied' ? (
              <Card style={{ gap: Spacing.two }}>
                <T variant="small">Notifications are off for Wichita Life on this phone, so these only show up here.</T>
                <Button small label="🔔 Open phone Settings" onPress={() => openNotificationSettings('inbox')} />
                <T variant="small">{SETTINGS_STEPS}</T>
              </Card>
            ) : null}
            <LoadState
              loading={q.loading}
              error={q.error}
              staleSince={q.staleSince}
              empty={q.data && !q.data.length ? 'Nothing yet. Notifications we send you will show up here.' : undefined}
            />
            {q.data?.map((n) => {
              const goes = Boolean(n.data.reply_to || n.data.path || n.data.url);
              return (
                <Pressable
                  key={n.id}
                  accessibilityRole={goes ? 'button' : undefined}
                  disabled={!goes}
                  onPress={() => open(n)}
                  style={({ pressed }) => ({ opacity: pressed ? 0.8 : 1 })}>
                  <Card style={{ flexDirection: 'row', gap: Spacing.two, alignItems: 'flex-start' }}>
                    <T style={{ fontSize: 22, lineHeight: 28 }}>{icon(n)}</T>
                    <View style={{ flex: 1, gap: 2 }}>
                      <T variant="cardTitle" style={n.read_at ? undefined : { fontFamily: Fonts.display }}>
                        {n.title}
                      </T>
                      {n.body ? <LinkedText>{n.body}</LinkedText> : null}
                      <T variant="small">
                        {relativeTime(n.created_at)}
                        {goes ? (n.data.reply_to ? ' · Tap to read and reply' : ' · Tap to open') : ''}
                      </T>
                    </View>
                    {n.read_at ? null : (
                      <View
                        accessibilityLabel="New"
                        style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: Brand.red, marginTop: 8 }}
                      />
                    )}
                  </Card>
                </Pressable>
              );
            })}
          </>
        )}
      </Screen>
    </SafeAreaView>
  );
}
