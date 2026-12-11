import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Platform, StyleSheet, View } from 'react-native';

import { AnnouncementCard } from '@/components/announcement-card';
import { GameCard } from '@/components/game-card';
import { GolfCard } from '@/components/golf-card';
import { PinballCard } from '@/components/pinball-card';
import { AppHeader, Button, Card, LoadState, PressableCard, Screen, SectionHeader, Sticker, T } from '@/components/ui';
import { Brand, Fonts, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { useQuery } from '@/hooks/use-query';
import { useTrack } from '@/lib/analytics';
import { getActiveAnnouncement, getActiveGiveaway, getLastWinner, getMyWin } from '@/lib/api';
import { useAuth, useRequireSignIn } from '@/lib/auth';
import { countdown, errorMessage } from '@/lib/format';
import { GAMES } from '@/lib/games';
import { openLink } from '@/lib/links';
import { enterGiveaway, getMyEntries, getNotificationPrefs, setNotificationPref, subscribeNewsletter } from '@/lib/member';
import { getOpenPoll } from '@/lib/polls';
import { openStoreForThisDevice } from '@/lib/app-stores';
import { enablePush, openNotificationSettings, SETTINGS_STEPS, usePushPermission } from '@/lib/push';
import { shareAppInvite } from '@/lib/invite';

export default function PlayScreen() {
  const theme = useTheme();
  const track = useTrack();
  const { session, profile } = useAuth();
  const requireSignIn = useRequireSignIn();
  const q = useQuery(async () => {
    const [giveaway, poll, lastWinner, myWin, featured] = await Promise.all([
      getActiveGiveaway(),
      getOpenPoll().catch(() => null),
      getLastWinner().catch(() => null),
      session ? getMyWin(session.user.id).catch(() => null) : null,
      getActiveAnnouncement('play').catch(() => null),
    ]);
    const mine = giveaway && session ? await getMyEntries(giveaway.id) : {};
    // Giveaways & deals is opt-in; after entering, members can ask to hear about the next one.
    const prefs = session && Platform.OS !== 'web' ? await getNotificationPrefs().catch(() => null) : null;
    return { giveaway, mine, poll, lastWinner, myWin, featured, deals: prefs?.giveaways ?? null };
  }, [session?.user.id]);
  const [dealsOn, setDealsOn] = useState(false);
  // Whether this phone lets Wichita Life notify them (checked again when they come back from Settings).
  const [push, setPush] = usePushPermission();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const [newsletterBusy, setNewsletterBusy] = useState(false);
  const [note, setNote] = useState<string>();
  const [shared, setShared] = useState<string>();
  const invite = async (from: string) => {
    track('invite_shared', { from, signed_in: Boolean(session) });
    const note = await shareAppInvite(profile?.referral_code || undefined);
    if (note) setShared(note);
  };
  const [bonusOpen, setBonusOpen] = useState(false);
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 30_000);
    return () => clearInterval(t);
  }, []);
  const g = q.data?.giveaway;
  // Counted once per giveaway while the tab stays open, so sponsors can see "N people saw it".
  useEffect(() => {
    if (g?.id) track('giveaway_viewed', { giveaway_id: g.id, from: 'play' });
  }, [g?.id, track]);
  const mine = q.data?.mine ?? {};
  const entered = Boolean(mine.enter);
  const total = Object.values(mine).reduce((a, b) => a + b, 0);
  const left = g ? countdown(g.ends_at, now) : null;
  // Proof real people win: the last winner staff chose to show (first name, last initial), in its own card
  // up top for 3 days after it's announced ("Check who won" notifications open this tab), then gone.
  const announce = q.data?.lastWinner && !q.data?.myWin ? q.data.lastWinner : null;
  // Once they've entered, the giveaway card stops at "You're in!"; the rest folds under Rules & details.
  const [detailsOpen, setDetailsOpen] = useState(false);

  return (
    <View style={{ flex: 1 }}>
      <AppHeader title="Play" />
      <Screen refreshing={q.refreshing} onRefresh={q.refresh}>
        {/* A staff announcement marked "Also at the top of Play" (a new game, say), only while it's live. */}
        {q.data?.featured ? <AnnouncementCard key={q.data.featured.id} announcement={q.data.featured} /> : null}
        {q.data?.myWin ? (
          <Sticker color={Brand.orange} shadow={Brand.navy}>
            <T variant="heading" color={Brand.navy}>
              🎉 You won!
            </T>
            <T color={Brand.navy}>
              You won the {q.data.myWin.prize}. Check your email for a message from update@wichitalifeict.com (look in
              spam too) and reply within 7 days to claim your prize.
            </T>
          </Sticker>
        ) : announce ? (
          <Sticker color={Brand.navy} shadow={Brand.orange}>
            <T variant="label" color={Brand.orange}>
              Giveaway winner
            </T>
            <T variant="heading" color={Brand.white}>
              🏆 {announce.winner} won the {announce.prize}!
            </T>
            <T color="#DFE6F2">
              Congrats, {announce.winner}! Thanks to everyone who entered.
              {g ? ' Not you this time? Enter the next giveaway below.' : ' Watch for the next giveaway.'}
            </T>
          </Sticker>
        ) : null}
        <LoadState
          loading={q.loading}
          error={q.error}
          empty={q.data?.giveaway === null ? 'No giveaway running right now. Check back soon!' : undefined}
        />
        {g && left ? (
          <Sticker color={Brand.navy} shadow={Brand.red}>
            <T variant="label" color={Brand.orange}>
              This week&apos;s giveaway
            </T>
            <T variant="heading" color={Brand.orange}>
              {g.title}
            </T>
            <T color="#DFE6F2">{g.description ?? g.prize}</T>
            <View style={styles.countRow}>
              {(
                [
                  ['days', left.days],
                  ['hours', left.hours],
                  ['min', left.minutes],
                ] as const
              ).map(([label, n]) => (
                <View key={label} style={styles.countBox}>
                  <T style={styles.countNum}>{n}</T>
                  <T style={styles.countLabel}>{label}</T>
                </View>
              ))}
            </View>
            <T variant="small" color="#DFE6F2">
              {g.entrants.toLocaleString()} entered
            </T>
            {entered ? (
              <T variant="title" color={Brand.orange}>
                You&apos;re in! {total} {total === 1 ? 'entry' : 'entries'}
              </T>
            ) : null}
            {/* Right after entering, one tap to hear about the next giveaway (Giveaways & deals is opt-in). */}
            {entered && dealsOn ? (
              <T variant="small" color="#DFE6F2">
                🔔 Done. You&apos;ll hear when the next giveaway starts.
              </T>
            ) : entered && q.data?.deals === false ? (
              <View style={styles.dealsAsk}>
                <T color={Brand.white} style={{ fontFamily: Fonts.bodyBold }}>
                  🔔 Want a heads-up when a new giveaway starts?
                </T>
                <Button
                  tone="orange"
                  small
                  label="Yes, tell me"
                  onPress={async () => {
                    try {
                      await setNotificationPref('giveaways', true);
                      setDealsOn(true);
                      track('deals_opted_in', { source: 'giveaway' });
                      setPush((await enablePush('giveaway')) ? 'granted' : 'denied');
                    } catch (e) {
                      setError(errorMessage(e));
                    }
                  }}
                />
                <T variant="small" color="#DFE6F2">
                  Turns on Giveaways &amp; deals notifications: new giveaways, reminders to enter and offers from local
                  partners, a few a week at most. Turn them off anytime in Account.
                </T>
              </View>
            ) : null}
            {/* The website can't send notifications: point them to the app, where they hear the moment a winner is picked. */}
            {entered && Platform.OS === 'web' ? (
              <View style={styles.dealsAsk}>
                <T color={Brand.white} style={{ fontFamily: Fonts.bodyBold }}>
                  📲 Get a heads-up the moment the winner is picked
                </T>
                <T variant="small" color="#DFE6F2">
                  Everyone who entered gets a notification in the free Wichita Life app when the winner is drawn. Sign in
                  there with this same email and your entries come with you.
                </T>
                <Button
                  tone="orange"
                  small
                  label="Get the free app"
                  onPress={() => track('app_store_tapped', { from: 'giveaway_web', store: openStoreForThisDevice('giveaway_web') })}
                />
              </View>
            ) : null}
            {/* Said no to notifications before: the phone won't ask again, so offer the way back. */}
            {entered && Platform.OS !== 'web' && push === 'denied' ? (
              <View style={styles.dealsAsk}>
                <T color={Brand.white} style={{ fontFamily: Fonts.bodyBold }}>
                  🔕 Notifications are off, so you won&apos;t hear when the winner is picked
                </T>
                <Button tone="orange" small label="Open phone Settings" onPress={() => openNotificationSettings('giveaway')} />
                <T variant="small" color="#DFE6F2">
                  {SETTINGS_STEPS}
                </T>
              </View>
            ) : null}
            {entered && !detailsOpen ? (
              <T variant="small" color="#DFE6F2" style={{ fontFamily: Fonts.bodyBold }} onPress={() => setDetailsOpen(true)}>
                Rules &amp; details ▸
              </T>
            ) : null}
            {entered ? null : (
              <Button
                tone="orange"
                label={busy ? 'Entering…' : 'Enter giveaway'}
                disabled={busy}
                onPress={async () => {
                  if (!requireSignIn('Sign in to enter the giveaway')) return;
                  setBusy(true);
                  setError(undefined);
                  try {
                    await enterGiveaway(g.id);
                    track('giveaway_entered', { giveaway_id: g.id });
                    q.refresh();
                  } catch (e) {
                    setError(errorMessage(e));
                  } finally {
                    setBusy(false);
                  }
                }}
              />
            )}
            {error ? (
              <T variant="small" color={Brand.orange}>
                {error}
              </T>
            ) : null}
            {entered && !detailsOpen ? null : (
              <>
                <Button tone="ghost" small label="Official rules" onPress={() => openRules(g)} />
                <T variant="small" color="#DFE6F2">
                  No purchase necessary. Open to legal U.S. residents 18 and older; by entering you confirm you&apos;re 18+
                  and agree to the official rules. Ends{' '}
                  {new Date(g.ends_at).toLocaleString('en-US', {
                    timeZone: 'America/Chicago',
                    month: 'short',
                    day: 'numeric',
                    hour: 'numeric',
                    minute: '2-digit',
                  })}{' '}
                  CT. Sponsored by Wichita Life LLC. Apple and Google are not sponsors of, and are not involved in, this
                  giveaway.
                </T>
                {entered ? (
                  <T variant="small" color="#DFE6F2" style={{ fontFamily: Fonts.bodyBold }} onPress={() => setDetailsOpen(false)}>
                    Hide details ▴
                  </T>
                ) : null}
              </>
            )}
          </Sticker>
        ) : null}

        {/* Inviting friends is the best way to grow Wichita Life, so it gets its own big card. */}
        <Sticker color={Brand.orange} shadow={Brand.navy}>
          <T variant="label" color={Brand.navy}>
            Invite friends
          </T>
          <T variant="title" color={Brand.navy}>
            Wichita’s more fun with friends 🎉
          </T>
          <T color={Brand.navy}>
            {g
              ? 'Send them the app. You get +3 giveaway entries for each friend who joins with your code and enters (up to 15).'
              : 'Send them the app so you can share events and make plans together.'}
          </T>
          <Button tone="navy" label={shared ?? '🎁 Invite a friend'} onPress={() => invite('play')} />
          {profile?.referral_code ? (
            <T variant="small" color={Brand.navy}>
              Your invite code: <T style={{ fontFamily: Fonts.display }} color={Brand.navy}>{profile.referral_code}</T>
              {g && !entered ? ' · Enter the giveaway to earn the bonus.' : ''}
            </T>
          ) : null}
        </Sticker>

        <View style={{ gap: Spacing.two + 2 }}>
          {/* Folded away by default so the giveaway stays simple; one tap opens the ways to earn more. */}
          <SectionHeader title="Bonus entries" action={bonusOpen ? 'Hide' : 'Show'} onAction={() => setBonusOpen((o) => !o)} />
          {bonusOpen ? (
            <>
              {!entered ? <T variant="small">Enter first, then earn extra entries.</T> : null}
              <Card style={styles.bonus}>
                <View style={{ flex: 1 }}>
                  <T variant="cardTitle">Save an upcoming event</T>
                  <T variant="small">+1 entry, added automatically</T>
                </View>
                {mine.save_event ? (
                  <T style={styles.done}>✓ Done</T>
                ) : (
                  <Button
                    small
                    label="Find one"
                    disabled={!entered}
                    onPress={() => {
                      if (g)
                        track('giveaway_bonus_started', {
                          giveaway_id: g.id,
                          kind: 'save_event',
                        });
                      router.navigate('/events');
                    }}
                  />
                )}
              </Card>
              {q.data?.poll || mine.poll_vote ? (
                <Card style={styles.bonus}>
                  <View style={{ flex: 1 }}>
                    <T variant="cardTitle">Vote in Wichita votes</T>
                    <T variant="small">
                      {q.data?.poll ? `${q.data.poll.question} · ` : ''}+1 entry, added automatically
                    </T>
                  </View>
                  {mine.poll_vote ? (
                    <T style={styles.done}>✓ Done</T>
                  ) : (
                    <Button
                      small
                      label="Vote"
                      disabled={!entered}
                      onPress={() => {
                        if (g) track('giveaway_bonus_started', { giveaway_id: g.id, kind: 'poll_vote' });
                        router.navigate('/explore');
                      }}
                    />
                  )}
                </Card>
              ) : null}
              <Card style={styles.bonus}>
                <View style={{ flex: 1 }}>
                  <T variant="cardTitle">Get the email newsletter</T>
                  <T variant="small">+1 entry · already subscribed counts too</T>
                </View>
                {mine.newsletter ? (
                  <T style={styles.done}>✓ Done</T>
                ) : (
                  <Button
                    small
                    label={newsletterBusy ? 'Checking…' : 'Subscribe'}
                    disabled={!entered || newsletterBusy}
                    onPress={async () => {
                      if (!g) return;
                      track('giveaway_bonus_started', { giveaway_id: g.id, kind: 'newsletter' });
                      setNewsletterBusy(true);
                      setNote(undefined);
                      try {
                        const r = await subscribeNewsletter();
                        track('newsletter_signup', { source: 'giveaway', list: r.list });
                        if (!r.subscribed)
                          setNote('Check your inbox to confirm your subscription, then tap Subscribe again.');
                        q.refresh();
                      } catch (e) {
                        setNote(errorMessage(e));
                      } finally {
                        setNewsletterBusy(false);
                      }
                    }}
                  />
                )}
              </Card>
              {note ? (
                <T variant="small" color={theme.link}>
                  {note}
                </T>
              ) : null}
              <Card style={{ gap: Spacing.two }}>
                <View style={styles.bonus}>
                  <View style={{ flex: 1 }}>
                    <T variant="cardTitle">Invite a friend</T>
                    <T variant="small">+3 entries for each friend who joins and enters (up to 15)</T>
                  </View>
                  {mine.referral ? <T style={styles.done}>+{mine.referral}</T> : null}
                </View>
                {profile ? (
                  <>
                    <T variant="small">
                      Your invite code: <T style={{ fontFamily: Fonts.display }}>{profile.referral_code}</T>
                    </T>
                    <Button
                      small
                      label={shared ?? 'Share invite link'}
                      disabled={!entered}
                      onPress={() => {
                        if (!g) return;
                        track('giveaway_bonus_started', { giveaway_id: g.id, kind: 'share' });
                        invite('play_bonus');
                      }}
                    />
                  </>
                ) : null}
              </Card>
            </>
          ) : (
            <PressableCard accessibilityRole="button" onPress={() => setBonusOpen(true)}>
              <T variant="small">Save an event, vote, get the newsletter or invite friends for extra entries.</T>
              <T variant="small" color={theme.link} style={{ fontFamily: Fonts.display }}>
                See how ›
              </T>
            </PressableCard>
          )}
        </View>

        <View style={{ gap: Spacing.two + 2 }}>
          <SectionHeader title="Wichita Life Games" />
          <T variant="small">Puzzles built out of Wichita. Free, and done before your coffee is.</T>
          <PinballCard from="play" />
          <GolfCard from="play" />
          {GAMES.map((g) => (
            <GameCard key={g.id} id={g.id} from="play" />
          ))}
        </View>
      </Screen>
    </View>
  );
}

const styles = StyleSheet.create({
  bonus: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  done: { fontFamily: Fonts.display, color: Brand.green },
  countRow: { flexDirection: 'row', gap: Spacing.two + 2 },
  dealsAsk: {
    gap: Spacing.two,
    padding: Spacing.three,
    borderRadius: 14,
    borderWidth: 2,
    borderColor: Brand.orange,
    backgroundColor: 'rgba(248, 190, 106, 0.12)',
  },
  countBox: {
    flex: 1,
    alignItems: 'center',
    backgroundColor: 'rgba(255,255,255,0.1)',
    borderRadius: 12,
    paddingVertical: 8,
  },
  countNum: {
    fontFamily: Fonts.display,
    fontSize: 22,
    lineHeight: 26,
    color: Brand.white,
    fontVariant: ['tabular-nums'],
  },
  countLabel: {
    fontFamily: Fonts.display,
    fontSize: 10,
    letterSpacing: 1,
    textTransform: 'uppercase',
    color: '#C4CEDE',
  },
});

/** The app writes each giveaway's official rules; a giveaway with its own custom rules page opens that instead. */
function openRules(g: { id: string; rules_url: string }) {
  if (!g.rules_url || /app\.wichitalifeict\.com\/giveaway-rules|wichitalifeict\.com\/giveaway-rules$/.test(g.rules_url)) {
    router.push({ pathname: '/giveaway-rules', params: { id: g.id } });
  } else {
    openLink(g.rules_url);
  }
}
