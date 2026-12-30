import { router } from 'expo-router';
import { useState } from 'react';
import { Alert, Platform, Switch, View } from 'react-native';
import QRCode from 'react-native-qrcode-svg';
import { SafeAreaView } from 'react-native-safe-area-context';

import { CalendarSync } from '@/components/calendar-sync';
import { EventRow } from '@/components/event-row';
import { Segmented } from '@/components/segmented';
import { Button, Card, Chip, Field, LoadState, MenuList, ModalClose, Screen, SectionHeader, T } from '@/components/ui';
import { SavedSpotsList } from '@/components/saved-spots';
import { Brand, Fonts, Spacing } from '@/constants/theme';
import { useQuery } from '@/hooks/use-query';
import { useTheme } from '@/hooks/use-theme';
import { useTrack } from '@/lib/analytics';
import { updateNow, versionLabel } from '@/lib/app-updates';
import { setAppearance, useAppearance, type AppearancePref } from '@/lib/appearance';
import { deleteAccount, signOut, useAuth } from '@/lib/auth';
import { friendLink, shareFriendLink } from '@/lib/friends';
import { INTERESTS } from '@/lib/interests';
import { openLink } from '@/lib/links';
import {
  claimReferral,
  getNotificationPrefs,
  getSavedEvents,
  setNotificationPref,
  updateProfile,
  wasReferred,
  type ReferralResult,
} from '@/lib/member';
import { openStoreForThisDevice } from '@/lib/app-stores';
import { enablePush, forgetPushToken, openNotificationSettings, SETTINGS_STEPS, usePushPermission } from '@/lib/push';
import type { NotificationPrefs } from '@/lib/types';

const PREFS: { key: keyof NotificationPrefs; label: string; sub: string }[] = [
  {
    key: 'reminders',
    label: 'Reminders',
    sub: 'The evening before events you saved and your plans, plus a Tuesday look at your week when something’s coming up',
  },
  { key: 'friends', label: 'Friends and plans', sub: 'Friend requests, someone joining your plan, plans sent to you' },
  {
    key: 'posts',
    label: 'Comments and likes on my posts',
    sub: 'When someone comments on or likes your post. Bundled: one an hour at most for comments, one a day for likes.',
  },
  { key: 'weekend', label: 'Your weekend', sub: 'Thursday 8am: your plans for the weekend and picks for you' },
  { key: 'tonight', label: 'Tonight in Wichita', sub: 'Friday 4pm picks, only when you have nothing planned yet' },
  { key: 'daily', label: 'Today in Wichita', sub: 'Every morning at 8: the question of the day and today’s picks' },
  {
    key: 'giveaways',
    label: 'Giveaways & deals',
    sub: 'New giveaways, winners, reminders to enter and offers from local partners. A few a week at most.',
  },
  { key: 'breaking', label: 'Big local news', sub: 'Rare: weather and major news only' },
];

const APPEARANCE: { id: AppearancePref; label: string }[] = [
  { id: 'auto', label: 'Auto' },
  { id: 'light', label: 'Light' },
  { id: 'dark', label: 'Dark' },
];

/** Light or dark for this device, or follow the phone. Works signed in or not. */
function AppearancePicker() {
  const track = useTrack();
  const pref = useAppearance();
  return (
    <View style={{ gap: Spacing.two }}>
      <SectionHeader title="Appearance" />
      <Segmented
        options={APPEARANCE}
        value={pref}
        onChange={(id) => {
          setAppearance(id);
          track('appearance_changed', { appearance: id });
        }}
      />
      <T variant="small">Auto matches your phone&apos;s light or dark setting.</T>
    </View>
  );
}

const INVITE_MESSAGES: Record<ReferralResult, string> = {
  ok: '',
  friends: '',
  already_claimed: 'You already used a friend’s code.',
  too_late: 'Invite codes only work in your first week.',
  not_found: 'We couldn’t find that code. Check it and try again.',
  own_code: 'That’s your own code! Share it with friends instead.',
  sign_in: 'Sign in first.',
};

/** Sign out sits near other menu rows, so ask first; a stray tap shouldn't log anyone out. */
function confirmSignOut(signOutNow: () => void) {
  if (Platform.OS === 'web') {
    if (window.confirm('Sign out of Wichita Life on this device?')) signOutNow();
    return;
  }
  Alert.alert('Sign out?', 'You can sign back in anytime. Your saves and plans stay with your account.', [
    { text: 'Cancel', style: 'cancel' },
    { text: 'Sign out', style: 'destructive', onPress: signOutNow },
  ]);
}
export default function Account() {
  const theme = useTheme();
  const track = useTrack();
  const openShop = () => {
    track('shop_opened', { from: 'account' });
    openLink('https://wichitalifeshop.myshopify.com/');
  };
  const [updateNote, setUpdateNote] = useState<string>();
  const { session, profile, refreshProfile } = useAuth();
  const userId = session?.user.id;
  const q = useQuery(async () => {
    if (!userId) return null;
    const [saved, prefs, referred] = await Promise.all([getSavedEvents(), getNotificationPrefs(), wasReferred()]);
    // Friends' invite codes only count for accounts made in the last week.
    const isNew = Date.now() - new Date(profile?.created_at ?? 0).getTime() < 7 * 24 * 3600 * 1000;
    return { saved, prefs, referred, isNew };
  }, [userId, profile?.created_at]);
  const [prefs, setPrefs] = useState<NotificationPrefs | null>(null);
  const shownPrefs = prefs ?? q.data?.prefs ?? null;
  const [name, setName] = useState<string>();
  const [confirmDelete, setConfirmDelete] = useState(false);
  // Checked again when the app comes back from the phone's Settings.
  const [push, setPush] = usePushPermission();
  const [inviteCode, setInviteCode] = useState('');
  const [inviteResult, setInviteResult] = useState<ReferralResult>();
  const [error, setError] = useState<string>();
  const [friendNote, setFriendNote] = useState<string>();

  const togglePref = (key: keyof NotificationPrefs, value: boolean) => {
    if (!shownPrefs) return;
    setPrefs({ ...shownPrefs, [key]: value });
    track('notification_pref_changed', { pref: key, on: value });
    setNotificationPref(key, value).catch((e: Error) => {
      setError(e.message);
      setPrefs(shownPrefs);
    });
  };

  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: theme.background }}>
      <ModalClose />
      <Screen refreshing={q.refreshing} onRefresh={q.refresh}>
        {!session ? (
          <Card style={{ gap: Spacing.two }}>
            <T variant="cardTitle">You&apos;re browsing as a guest</T>
            <T variant="small">Sign in to save events, enter giveaways, RSVP to meetups and post on the board.</T>
            <Button tone="red" label="Sign in" onPress={() => router.push('/sign-in')} />
          </Card>
        ) : null}
        {!session ? <AppearancePicker /> : (
          <>
            <View style={{ gap: Spacing.two }}>
              <Field
                label="Name on the community board"
                value={name ?? profile?.display_name ?? ''}
                onChangeText={setName}
                maxLength={40}
                placeholder="Ana L."
              />
              <T variant="small">Signed in as {session.user.email}</T>
              {name !== undefined && name.trim() !== profile?.display_name ? (
                <Button
                  small
                  label="Save name"
                  disabled={name.trim().length < 2}
                  onPress={() =>
                    updateProfile({ display_name: name.trim() })
                      .then(refreshProfile)
                      .then(() => setName(undefined))
                      .catch((e: Error) => setError(e.message))
                  }
                />
              ) : null}
            </View>

            <LoadState loading={q.loading} error={q.error} />

            {q.data?.isNew && !q.data.referred && inviteResult !== 'ok' && inviteResult !== 'friends' ? (
              <Card style={{ gap: Spacing.two }}>
                <T variant="cardTitle">Did a friend invite you?</T>
                <T variant="small">Enter their invite code and they get bonus giveaway entries.</T>
                <Field
                  label="Friend's invite code"
                  value={inviteCode}
                  onChangeText={(v) => setInviteCode(v.toUpperCase().slice(0, 6))}
                  autoCapitalize="characters"
                  placeholder="ABC234"
                />
                <Button
                  small
                  label="Add code"
                  disabled={inviteCode.length !== 6}
                  onPress={() =>
                    claimReferral(inviteCode)
                      .then(setInviteResult)
                      .catch((e: Error) => setError(e.message))
                  }
                />
                {inviteResult ? (
                  <T variant="small" color={theme.link}>
                    {INVITE_MESSAGES[inviteResult]}
                  </T>
                ) : null}
              </Card>
            ) : null}
            {inviteResult === 'ok' ? <T variant="small">Thanks! Your friend got their bonus entries.</T> : null}
            {inviteResult === 'friends' ? (
              <T variant="small">Thanks! You’re friends on Wichita Life now, and they got their bonus entries.</T>
            ) : null}

            {q.data ? (
              <View style={{ gap: Spacing.two }}>
                <SectionHeader title="Saved events" />
                {q.data.saved.length ? null : <T variant="small">Tap Save on any event and it shows up here.</T>}
                {q.data.saved.map((e) => (
                  <EventRow key={e.id} event={e} from="saved" />
                ))}
              </View>
            ) : null}

            <SavedSpotsList from="account" empty="Tap ＋ To try on a restaurant or something to do and it shows up here. Your reviews are in Your spots too." />
            <SavedSpotsList from="account" list="saved" />

            {profile ? <CalendarSync /> : null}

            {profile?.friend_code ? (
              <View style={{ gap: Spacing.two }}>
                <SectionHeader title="Your friend code" />
                <Card style={{ alignItems: 'center', gap: Spacing.two }}>
                  <View style={{ padding: Spacing.two, backgroundColor: Brand.white, borderRadius: 12 }}>
                    <QRCode
                      value={friendLink(profile.friend_code, profile.referral_code)}
                      size={180}
                      color={Brand.navy}
                      backgroundColor={Brand.white}
                    />
                  </View>
                  <T variant="small" style={{ textAlign: 'center' }}>
                    Have a friend point their phone camera here to add you as a friend.
                  </T>
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two, justifyContent: 'center' }}>
                    <Button
                      small
                      tone="orange"
                      label="Share my friend link"
                      onPress={async () => {
                        track('friend_link_shared', { how: 'link' });
                        setFriendNote(
                          (await shareFriendLink(profile.friend_code!, profile.referral_code, profile.display_name)) ?? undefined,
                        );
                      }}
                    />
                    <Button small tone="ghost" label="See your friends" onPress={() => router.push('/friends')} />
                  </View>
                  {friendNote ? <T variant="small">{friendNote}</T> : null}
                </Card>
              </View>
            ) : null}

            {profile ? (
              <View style={{ gap: Spacing.two }}>
                <SectionHeader title="Your interests" />
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two }}>
                  {INTERESTS.map((i) => {
                    const on = profile.interests.includes(i.id);
                    return (
                      <Chip
                        key={i.id}
                        label={i.label}
                        active={on}
                        onPress={() =>
                          updateProfile({
                            interests: on ? profile.interests.filter((x) => x !== i.id) : [...profile.interests, i.id],
                          })
                            .then(refreshProfile)
                            .catch((e: Error) => setError(e.message))
                        }
                      />
                    );
                  })}
                </View>
              </View>
            ) : null}

            {shownPrefs ? (
              <View style={{ gap: Spacing.two }}>
                <SectionHeader title="Notifications" />
                {PREFS.map((p) => (
                  <Card
                    key={p.key}
                    style={{
                      flexDirection: 'row',
                      alignItems: 'center',
                      gap: Spacing.two,
                    }}>
                    <View style={{ flex: 1 }}>
                      <T variant="cardTitle">{p.label}</T>
                      <T variant="small">{p.sub}</T>
                    </View>
                    <Switch
                      accessibilityLabel={p.label}
                      value={shownPrefs[p.key]}
                      onValueChange={(v) => togglePref(p.key, v)}
                      trackColor={{ true: Brand.blue, false: theme.line }}
                    />
                  </Card>
                ))}
                <T variant="small">
                  Nothing arrives between 9pm and 8am. Groups you join can also send their members news.
                </T>
                {push === 'unsupported' ? (
                  Platform.OS === 'web' ? (
                    <View style={{ gap: Spacing.one }}>
                      <T variant="small">Notifications come through the free phone app. Sign in there with this same email.</T>
                      <Button
                        small
                        tone="navy"
                        label="📲 Get the free app"
                        onPress={() => track('app_store_tapped', { from: 'account_web', store: openStoreForThisDevice('account_web') })}
                      />
                    </View>
                  ) : (
                    <T variant="small">Push notifications arrive with the phone app.</T>
                  )
                ) : push === 'granted' ? (
                  <T variant="small">Notifications are on for this phone.</T>
                ) : push === 'denied' ? (
                  <View style={{ gap: Spacing.one }}>
                    <T variant="small">Notifications are off for Wichita Life on this phone, so none of these can reach you.</T>
                    <Button small label="🔔 Open phone Settings" onPress={() => openNotificationSettings('account')} />
                    <T variant="small">{SETTINGS_STEPS}</T>
                  </View>
                ) : push ? (
                  <Button
                    small
                    label="Turn on notifications"
                    onPress={() => enablePush('settings').then((on) => setPush(on ? 'granted' : 'denied'))}
                  />
                ) : null}
              </View>
            ) : null}

            <AppearancePicker />

            {error ? (
              <T variant="small" color={theme.link}>
                {error}
              </T>
            ) : null}

            <MenuList
              rows={[
                { icon: '🔔', label: 'Notifications', onPress: () => router.push('/notifications') },
                { icon: '🗓️', label: 'My plans', onPress: () => router.push('/plans') },
                { icon: '👋', label: 'Friends', onPress: () => router.push('/friends') },
                { icon: '💬', label: 'Send feedback', onPress: () => router.push({ pathname: '/feedback', params: { from: 'account' } }) },
                { icon: '📬', label: 'Your feedback & replies', onPress: () => router.push('/my-feedback') },
                { icon: '🛍️', label: 'Wichita Life shop', onPress: openShop },
                ...(profile && profile.role !== 'member'
                  ? [{ icon: '🛠️', label: 'Staff tools', onPress: () => router.push('/admin') }]
                  : []),
              ]}
            />
            <MenuList
              rows={[
                {
                  icon: '↩︎',
                  label: 'Sign out',
                  onPress: () =>
                    confirmSignOut(() =>
                      forgetPushToken()
                        .then(signOut)
                        .then(() => router.back()),
                    ),
                },
              ]}
            />
          </>
        )}
        {session ? null : (
          <MenuList
            rows={[
              { icon: '🗓️', label: 'My plans', onPress: () => router.push('/plans') },
              { icon: '👋', label: 'Friends', onPress: () => router.push('/friends') },
              { icon: '💬', label: 'Send feedback', onPress: () => router.push({ pathname: '/feedback', params: { from: 'account' } }) },
              { icon: '🛍️', label: 'Wichita Life shop', onPress: openShop },
            ]}
          />
        )}
        <View style={{ flexDirection: 'row', gap: Spacing.three }}>
          <T variant="small" color={theme.link} onPress={() => router.push('/privacy')}>
            Privacy Policy
          </T>
          <T variant="small" color={theme.link} onPress={() => router.push('/terms')}>
            Terms & Community Guidelines
          </T>
          <T variant="small" color={theme.link} onPress={() => router.push('/support')}>
            Help
          </T>
        </View>
        {Platform.OS !== 'web' ? (
          <T variant="small">
            {versionLabel()} ·{' '}
            <T variant="small" color={theme.link} onPress={async () => setUpdateNote(await updateNow())}>
              {updateNote ?? 'Check for updates'}
            </T>
          </T>
        ) : null}
        {session ? (
          <View style={{ gap: Spacing.one, marginTop: Spacing.two }}>
            <T
              variant="small"
              color={theme.link}
              style={{ fontFamily: Fonts.display }}
              onPress={() => {
                if (!confirmDelete) return setConfirmDelete(true);
                deleteAccount()
                  .then(() => router.replace('/'))
                  .catch((e: Error) => setError(e.message));
              }}>
              {confirmDelete ? 'Tap again to permanently delete your account' : 'Delete account'}
            </T>
            {confirmDelete ? (
              <T variant="small">
                This removes your saves, RSVPs, giveaway entries and board posts. It can&apos;t be undone.
              </T>
            ) : null}
          </View>
        ) : null}
      </Screen>
    </SafeAreaView>
  );
}
