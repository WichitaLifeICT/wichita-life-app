import { router } from 'expo-router';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { AnnouncementCard } from '@/components/announcement-card';
import { InterestsPrompt } from '@/components/interests-prompt';
import { NewsletterInvite } from '@/components/newsletter-invite';
import { ReviewNudge } from '@/components/review-nudge';
import { Seen, SeenOnce, scrollTick } from '@/components/seen';
import { PastPoll, PollCard } from '@/components/poll-card';
import { Popup } from '@/components/popup';
import { AppHeader, Button, LoadState, Place, PressableCard, Screen, SectionHeader, Sticker, T, Tag } from '@/components/ui';
import { Brand, Fonts, Spacing } from '@/constants/theme';
import { useQuery } from '@/hooks/use-query';
import { useTheme } from '@/hooks/use-theme';
import { useTrack } from '@/lib/analytics';
import { appleWebAvailable } from '@/lib/apple-web';
import { getDirectoryHome } from '@/lib/directory';
import {
  getActiveAnnouncement,
  getActiveGiveaway,
  getActiveSponsor,
  getHolidayLightsCount,
  getNews,
  getPosts,
  getUpcomingEvents,
  getWeather,
} from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useFolds } from '@/lib/folds';
import { GAMES } from '@/lib/games';
import { FriendsInbox } from '@/components/friends-inbox';
import { useOpenGolf } from '@/components/golf-card';
import { useOpenPinball } from '@/components/pinball-card';
import { isMusicShow } from '@/lib/arts';
import { genresOf, interestsOf, isSponsored, isTonight, pickedFor } from '@/lib/events';
import { INTERESTS } from '@/lib/interests';
import { greeting, isFridayInWichita, isThisWeekend, relativeTime, shortDay, timeLabel, todayHeading } from '@/lib/format';
import { openLink, openStory } from '@/lib/links';
import { dismissEvent, getDismissedEventIds, updateProfile } from '@/lib/member';
import { getDailyQuestion, getOpenPoll, getYesterdaysQuestion } from '@/lib/polls';
import { countLabel, getWeeklySpecials, isLaterToday, viewFor, wichitaNow, type WeeklyKind } from '@/lib/weekly';
import type { EventItem, NewsItem, Post, Weather } from '@/lib/types';

// In the side-scrolling rows, cards keep stretching to the row's height inside their impression wrapper.
const ROW_ITEM = { flexDirection: 'row' } as const;

const KIND_LABEL: Record<Post['kind'], string> = {
  daily: 'Daily',
  deep: 'Deep dive',
  weekend: 'Weekend guide',
  spotlight: 'Spotlight',
  guide: 'Guide',
};

const FEED_PAGE = 5;

/** "☀️ 61° · H 59° L 33°" beside the date: the temperature now, then today's high and low. */
function WeatherLine({ weather: w }: { weather: Weather }) {
  const theme = useTheme();
  const range = [w.high_f !== null ? `H ${Math.max(w.high_f, w.temp_f)}°` : null, w.low_f !== null ? `L ${w.low_f}°` : null]
    .filter(Boolean)
    .join(' · ');
  return (
    <View
      style={styles.weather}
      accessible
      accessibilityLabel={`${w.temp_f} degrees${w.conditions ? `, ${w.conditions.toLowerCase()}` : ''}${
        w.high_f !== null ? `. High ${Math.max(w.high_f, w.temp_f)}` : ''
      }${w.low_f !== null ? `, low ${w.low_f}` : ''}`}>
      {/* The icon sits tight against the temperature; the high and low get a little more room. */}
      <View style={styles.weatherNow}>
        <T style={{ fontSize: 13, lineHeight: 19 }}>{w.icon}</T>
        <T style={{ fontFamily: Fonts.displaySemi, fontSize: 15, lineHeight: 19 }} color={theme.heading}>
          {w.temp_f}°
        </T>
      </View>
      {range ? <T variant="small">{range}</T> : null}
    </View>
  );
}

type FeedItem = { type: 'post'; post: Post } | { type: 'news'; news: NewsItem } | { type: 'sponsor' };

export default function TodayScreen() {
  const theme = useTheme();
  const track = useTrack();
  const openGolf = useOpenGolf('today');
  const openPinball = useOpenPinball('today');
  // Today is loaded (and saved on the device) per account, so after signing out or switching
  // accounts the question of the day and picks never show the last person's answers.
  const { session: viewerSession } = useAuth();
  const viewer = viewerSession?.user.id ?? 'guest';
  // The directory card's count; null (no card) when the directory isn't open to them.
  const directory = useQuery(() => getDirectoryHome().catch(() => null), [viewer]);
  const q = useQuery(async () => {
    const [posts, events, news, weather, sponsor, giveaway, poll, weekly, daily, yesterday, announcement, lights] = await Promise.all([
      getPosts(12),
      getUpcomingEvents(300),
      getNews(12),
      getWeather().catch(() => null),
      getActiveSponsor(),
      getActiveGiveaway(),
      getOpenPoll().catch(() => null),
      getWeeklySpecials().catch(() => []),
      getDailyQuestion().catch(() => null),
      getYesterdaysQuestion().catch(() => null),
      getActiveAnnouncement().catch(() => null),
      getHolidayLightsCount().catch(() => 0),
    ]);
    const now = new Date();
    const musicTonight = events.filter((e) => isMusicShow(e) && isTonight(e, now)).slice(0, 10);
    // Happy hours, trivia and other regulars still to come today, counted by kind.
    const wNow = wichitaNow(now);
    const todayCounts = new Map<WeeklyKind, number>();
    for (const w of weekly) if (isLaterToday(w, wNow)) todayCounts.set(w.kind, (todayCounts.get(w.kind) ?? 0) + 1);
    const weeklyToday = [...todayCounts].sort((a, b) => b[1] - a[1]);
    const weekAhead = events.filter((e) => Date.parse(e.starts_at) < now.getTime() + 7 * 86_400_000);
    return {
      posts,
      events,
      weekAhead,
      weeklyToday,
      news,
      weather,
      sponsor,
      announcement,
      lights,
      giveaway,
      poll,
      daily,
      yesterday,
      musicTonight,
      friday: isFridayInWichita(),
    };
  }, [viewer], { cacheKey: `today:${viewer}` });

  // The giveaway card sits near the top of Today, so showing it counts as a view (once per giveaway).
  const giveawayId = q.data?.giveaway?.id;
  useEffect(() => {
    if (giveawayId) track('giveaway_viewed', { giveaway_id: giveawayId, from: 'today' });
  }, [giveawayId, track]);

  const hero = q.data?.posts.find((p) => p.featured) ?? q.data?.posts.find((p) => p.kind !== 'daily');
  const { profile, session, refreshProfile } = useAuth();
  const userId = session?.user.id;
  const interests = useMemo(() => profile?.interests ?? [], [profile?.interests]);
  // Events they've said they're not interested in (✕ on a Picked for you card).
  const dismissed = useQuery(() => (userId ? getDismissedEventIds() : Promise.resolve(new Set<string>())), [userId]);
  const [justHidden, setJustHidden] = useState<string[]>([]);
  const [menuFor, setMenuFor] = useState<string>();
  const [pickNotice, setPickNotice] = useState<string>();
  // Events this week that fit what the member said they're into (from the welcome screens).
  const picked = useMemo(() => {
    const skip = (e: EventItem) => dismissed.data?.has(e.id) || justHidden.includes(e.id);
    return pickedFor((q.data?.weekAhead ?? []).filter((e) => !skip(e)), interests);
  }, [q.data, interests, dismissed.data, justHidden]);
  // The weekend row puts their kind of thing first, and leaves out what's already picked above.
  const weekend = useMemo(() => {
    const all = (q.data?.events ?? []).filter((e) => isThisWeekend(e.starts_at) && !picked.includes(e));
    const fits = (e: EventItem) => (interestsOf(e, interests).length ? 0 : 1);
    return [...all].sort((a, b) => fits(a) - fits(b)).slice(0, 8);
  }, [q.data, picked, interests]);
  const interestLabel = (e: EventItem) => {
    const id = interestsOf(e, interests)[0];
    return INTERESTS.find((i) => i.id === id)?.label;
  };
  const hidePick = (e: EventItem) => {
    setMenuFor(undefined);
    setJustHidden((h) => [...h, e.id]);
    setPickNotice('Hidden. We won’t pick that one for you again.');
    track('pick_dismissed', { event_id: e.id, action: 'hide' });
    dismissEvent(e.id).catch(() => {});
  };
  const dropInterest = (e: EventItem, interest: string) => {
    setMenuFor(undefined);
    const label = INTERESTS.find((i) => i.id === interest)?.label ?? interest;
    setPickNotice(`Got it: less ${label.replace(/^\S+\s/, '').toLowerCase()}. Change it anytime on your Account page.`);
    track('pick_dismissed', { event_id: e.id, action: 'interest', interest });
    updateProfile({ interests: interests.filter((i) => i !== interest) })
      .then(refreshProfile)
      .catch(() => {});
  };
  const openEvent = (e: EventItem, from: 'today' | 'for_you' | 'music_tonight') => {
    track('event_clicked', { event_id: e.id, title: e.title, from });
    router.push({ pathname: '/event/[id]', params: { id: e.id } });
  };

  // Your feed shows 5 at first; "Show 5 more" opens the next 5.
  const [feedShown, setFeedShown] = useState(FEED_PAGE);
  // The question of the day opens in a popup, so Today stays short.
  const [questionOpen, setQuestionOpen] = useState(false);
  // Sections someone folded away stay folded on this device.
  const folds = useFolds('today');
  const fold = (id: string) => ({
    open: folds.isOpen(id),
    onToggle: () => {
      track('today_section_folded', { section: id, folded: folds.isOpen(id) });
      folds.toggle(id);
    },
  });
  // Alternate local news with Wichita Life posts; sponsor slot in position four.
  const feed = useMemo<FeedItem[]>(() => {
    if (!q.data) return [];
    const posts = q.data.posts.filter((p) => p.id !== hero?.id).slice(0, 5);
    const items: FeedItem[] = [];
    const max = Math.max(posts.length, q.data.news.length);
    for (let i = 0; i < max; i++) {
      if (q.data.news[i]) items.push({ type: 'news', news: q.data.news[i] });
      if (posts[i]) items.push({ type: 'post', post: posts[i] });
    }
    if (q.data.sponsor) items.splice(Math.min(3, items.length), 0, { type: 'sponsor' });
    return items;
  }, [q.data, hero?.id]);

  const openPost = (post: Post) => {
    track('story_opened', { post_id: post.id, kind: post.kind, from: 'today' });
    openStory(post);
  };

  return (
    <View style={{ flex: 1 }}>
      <AppHeader title="Today" />
      <Screen refreshing={q.refreshing} onRefresh={q.refresh}>
        <View>
          <T variant="script">{greeting()}, Wichita.</T>
          <View style={styles.dateRow}>
            <T variant="small">{todayHeading()}</T>
            {q.data?.weather ? <WeatherLine weather={q.data.weather} /> : null}
          </View>
        </View>

        <LoadState loading={q.loading} error={q.error} staleSince={q.staleSince} />

        {/* A message from staff (Staff tools → Announcements), only while one is live. */}
        {q.data?.announcement ? <AnnouncementCard key={q.data.announcement.id} announcement={q.data.announcement} /> : null}

        {/* Events friends sent them, until they open each one. */}
        <FriendsInbox key={viewer} />

        {/* The Wichita Business Directory (it took the Christmas lights map's spot after the holidays). */}
        {directory.data ? (
          <Sticker color={Brand.blue} shadow={Brand.orange}>
            <T variant="label" color="#EAF0FA">
              New · Wichita Business Directory
            </T>
            <T variant="title" color={Brand.white}>
              🏪 Find any Wichita business
            </T>
            <T variant="small" color="#EAF0FA">
              {directory.data.total.toLocaleString('en-US')} local businesses by category and neighborhood, from taco shops
              to plumbers, with hours, reviews and a map.
            </T>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two }}>
              <Button
                tone="orange"
                label="Browse the directory"
                onPress={() => {
                  track('directory_opened_from', { from: 'today' });
                  router.push('/directory');
                }}
              />
              <Button
                tone="ghost"
                label="Own a business? Claim it"
                onPress={() => {
                  track('directory_get_featured', { from: 'today' });
                  router.push('/directory/add');
                }}
              />
            </View>
          </Sticker>
        ) : null}

        {/* "Been to ___ yet?" for a restaurant that's been on their To try list a few days. */}
        {viewerSession ? <ReviewNudge key={viewer} /> : null}

        {q.data?.giveaway ? (
          <Sticker color={Brand.orange} shadow={Brand.red}>
            <T variant="label" color={Brand.navy}>
              Giveaway
            </T>
            <T variant="title" color={Brand.navy}>
              {q.data.giveaway.title}
            </T>
            <T variant="small" color={Brand.navy}>
              Ends {shortDay(q.data.giveaway.ends_at)} · {q.data.giveaway.entrants.toLocaleString()} entered
            </T>
            <Button label="Enter to win" onPress={() => router.navigate('/play')} />
          </Sticker>
        ) : null}

        {!session ? (
          <Sticker color={Brand.blue} shadow={Brand.navy}>
            <T variant="title" color={Brand.white}>
              Make Wichita Life yours
            </T>
            <View style={{ gap: 4 }}>
              {[
                Platform.OS === 'web' ? 'Save events to your own list' : 'Save events and get a reminder the night before',
                'Enter giveaways and earn bonus entries',
                'Picks for you, based on what you’re into',
                'Vote, RSVP to meetups and post on the board',
              ].map((line) => (
                <T key={line} color="#EAF0FA">
                  ✓ {line}
                </T>
              ))}
            </View>
            <Button
              tone="orange"
              label="Sign in, it’s free"
              onPress={() => {
                track('sign_in_prompt_tapped', { from: 'today' });
                router.push('/sign-in');
              }}
            />
            <T variant="small" color="#EAF0FA">
              Takes 10 seconds with {Platform.OS === 'ios' || appleWebAvailable() ? 'Apple, Google' : 'Google'} or your
              email. No password.
            </T>
          </Sticker>
        ) : null}

        {/* Today at a glance: the vote, today's deals, the question of the day and the games, as small tiles,
            with mini golf and pinball side by side along the bottom. */}
        {q.data ? (
          <View style={styles.glance}>
            {q.data.daily ? (
              <GlanceTile
                icon="❓"
                label="Question of the day"
                title={q.data.daily.poll.question}
                cta={
                  q.data.daily.myVote
                    ? q.data.daily.streak && q.data.daily.streak > 1
                      ? `✓ Answered · 🔥 ${q.data.daily.streak} days`
                      : '✓ Answered · See results ›'
                    : q.data.giveaway
                      ? 'Answer for +1 entry ›'
                      : 'Answer ›'
                }
                onPress={() => {
                  track('daily_question_opened', { answered: Boolean(q.data?.daily?.myVote) });
                  setQuestionOpen(true);
                }}
              />
            ) : null}
            {q.data.poll ? (
              <GlanceTile
                icon="🗳️"
                label="Wichita votes"
                title={q.data.poll.question}
                cta={`${q.data.poll.vote_count.toLocaleString()} votes · Vote ›`}
                onPress={() => router.navigate('/explore')}
              />
            ) : null}
            {q.data.weeklyToday.length ? (
              <GlanceTile
                icon="🍻"
                label="Deals today"
                title={q.data.weeklyToday
                  .slice(0, 2)
                  .map(([kind, n]) => countLabel(kind, n))
                  .join(' · ')}
                cta="See where ›"
                // Opens Daily deals when happy hours lead the list, Weekly when trivia or the like do.
                onPress={() => router.navigate({ pathname: '/events', params: { view: viewFor(q.data!.weeklyToday[0][0]) } })}
              />
            ) : null}
            <GlanceTile
              icon={GAMES.find((g) => g.id === (q.data!.friday ? 'crossroads' : 'wheatle'))!.emoji}
              label={q.data.friday ? 'New crossword' : 'Today’s Wheatle'}
              title={GAMES.find((g) => g.id === (q.data!.friday ? 'crossroads' : 'wheatle'))!.title}
              cta="Play ›"
              onPress={() => {
                const id = q.data!.friday ? 'crossroads' : 'wheatle';
                track('game_opened', { game: id, from: 'today' });
                router.push({ pathname: '/game/[id]', params: { id } });
              }}
            />
            <View style={styles.gamesRow}>
              <GlanceTile icon="⛳" label="Mini Golf" title="Putt past 9 landmarks" cta="Play ›" onPress={openGolf} />
              <GlanceTile icon="🕹️" label="Pinball" title="Top this week’s high score" cta="Play ›" onPress={openPinball} />
            </View>
          </View>
        ) : null}

        <Popup open={questionOpen} onClose={() => setQuestionOpen(false)}>
          {q.data?.daily ? (
            <PollCard key={viewer} state={q.data.daily} onChanged={q.refresh} giveawayOpen={Boolean(q.data.giveaway)} />
          ) : null}
          {q.data?.yesterday ? <PastPoll state={q.data.yesterday} label="Yesterday Wichita said" /> : null}
        </Popup>

        {q.data?.musicTonight.length ? (
          <View style={{ gap: Spacing.two }}>
            <SectionHeader
              title="Live music tonight"
              action="See all"
              onAction={() => router.navigate({ pathname: '/events', params: { view: 'music' } })}
              {...fold('music')}
            />
            {folds.isOpen('music') ? (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.hrow} onScroll={scrollTick} onMomentumScrollEnd={scrollTick} scrollEventThrottle={250}>
              {q.data.musicTonight.map((e) => (
                <Seen key={e.id} event={e} from="music_tonight" style={ROW_ITEM}>
                <Pressable accessibilityRole="button" style={styles.showCard} onPress={() => openEvent(e, 'music_tonight')}>
                  <T style={styles.showWhen}>
                    {timeLabel(e.starts_at, e.all_day, e.time_tbd)}
                    {genresOf(e).length ? ` · ${genresOf(e)[0]}` : ''}
                  </T>
                  <T style={styles.showTitle} numberOfLines={2}>
                    {e.title}
                  </T>
                  {e.venue ? (
                    <T style={styles.showVenue} numberOfLines={1}>
                      📍 {e.venue}
                    </T>
                  ) : null}
                </Pressable>
                </Seen>
              ))}
            </ScrollView>
            ) : null}
          </View>
        ) : null}

        {/* Members who haven't said what they're into get asked, so Picked for you can work. */}
        {session && profile && !interests.length ? <InterestsPrompt onSaved={refreshProfile} /> : null}

        {picked.length ? (
          <View style={{ gap: Spacing.two }}>
            <SectionHeader title="Picked for you" action="Edit interests" onAction={() => router.push('/account')} {...fold('picked')} />
            {folds.isOpen('picked') ? (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.hrow} onScroll={scrollTick} onMomentumScrollEnd={scrollTick} scrollEventThrottle={250}>
              {picked.map((e) => {
                const interest = interestsOf(e, interests)[0];
                return (
                  <Seen key={e.id} event={e} from="for_you" style={ROW_ITEM}>
                  <EventCard
                    event={e}
                    reason={interestLabel(e)}
                    onPress={() => openEvent(e, 'for_you')}
                    onDismiss={() => setMenuFor(menuFor === e.id ? undefined : e.id)}
                    menu={
                      menuFor === e.id ? (
                        <View style={{ gap: Spacing.one }}>
                          <Button small tone="ghost" label="Hide this event" onPress={() => hidePick(e)} />
                          {interest ? (
                            <Button
                              small
                              tone="ghost"
                              label={`Not into ${interestLabel(e)?.replace(/^\S+\s/, '')}`}
                              onPress={() => dropInterest(e, interest)}
                            />
                          ) : null}
                          <Button small tone="ghost" label="Never mind" onPress={() => setMenuFor(undefined)} />
                        </View>
                      ) : undefined
                    }
                  />
                  </Seen>
                );
              })}
            </ScrollView>
            ) : null}
            {pickNotice ? <T variant="small">{pickNotice}</T> : null}
          </View>
        ) : pickNotice ? (
          <T variant="small">{pickNotice}</T>
        ) : null}

        {weekend.length ? (
          <View style={{ gap: Spacing.two }}>
            <SectionHeader title="This weekend" action="See all" onAction={() => router.navigate('/events')} {...fold('weekend')} />
            {folds.isOpen('weekend') ? (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.hrow} onScroll={scrollTick} onMomentumScrollEnd={scrollTick} scrollEventThrottle={250}>
              {weekend.map((e) => (
                <Seen key={e.id} event={e} from="today" style={ROW_ITEM}>
                  <EventCard event={e} onPress={() => openEvent(e, 'today')} />
                </Seen>
              ))}
            </ScrollView>
            ) : null}
          </View>
        ) : null}

        {/* Members whose email isn't on the newsletter, until they join or tap Not now. */}
        {session ? <NewsletterInvite key={session.user.id} /> : null}

        {feed.length ? (
          <View style={{ gap: Spacing.two + 2 }}>
            <SectionHeader title="Your feed" {...fold('feed')} />
            {(folds.isOpen('feed') ? feed.slice(0, feedShown) : []).map((item) => {
              if (item.type === 'sponsor' && q.data?.sponsor) {
                const s = q.data.sponsor;
                return (
                  <SeenOnce key="sponsor" seenKey={`sponsor:${s.id}`} onSeen={() => track('sponsor_impression', { sponsor: s.name, placement: 'feed' })}>
                  <View style={[styles.sponsor, { backgroundColor: theme.blueSoft, borderColor: Brand.blue }]}>
                    <T variant="label" color={Brand.blue}>
                      Sponsored · Together with {s.name}
                    </T>
                    <T variant="cardTitle">{s.headline}</T>
                    {s.body ? <T variant="small">{s.body}</T> : null}
                    {s.cta_url ? (
                      <Button
                        small
                        tone="red"
                        label={s.cta_label ?? 'Learn more'}
                        onPress={() => {
                          track('sponsor_clicked', { sponsor: s.name, placement: 'feed' });
                          openLink(s.cta_url!);
                        }}
                      />
                    ) : null}
                  </View>
                  </SeenOnce>
                );
              }
              if (item.type === 'post') {
                return (
                  <PressableCard key={item.post.id} onPress={() => openPost(item.post)} accessibilityRole="link">
                    <T variant="small">
                      <T variant="small" color={theme.link} style={{ fontFamily: Fonts.display }}>
                        Wichita Life
                      </T>
                      {` · ${KIND_LABEL[item.post.kind]}`}
                    </T>
                    <T variant="cardTitle">{item.post.title}</T>
                  </PressableCard>
                );
              }
              if (item.type === 'news') {
                const n = item.news;
                return (
                  <PressableCard
                    key={n.id}
                    accessibilityRole="link"
                    onPress={() => {
                      track('news_opened', { source: n.source_name, url: n.url });
                      openLink(n.url);
                    }}>
                    <T variant="small">
                      {n.source_name} · {relativeTime(n.published_at)} ↗
                    </T>
                    <T variant="cardTitle" style={{ fontFamily: Fonts.bodySemi }}>
                      {n.title}
                    </T>
                  </PressableCard>
                );
              }
              return null;
            })}
            {folds.isOpen('feed') && feed.length > feedShown ? (
              <Button small tone="ghost" label="Show 5 more" onPress={() => setFeedShown((n) => n + FEED_PAGE)} />
            ) : null}
          </View>
        ) : null}

        {hero ? (
          <Pressable onPress={() => openPost(hero)} accessibilityRole="link">
            <Sticker color={Brand.redText} shadow={Brand.blue}>
              <T variant="label" color="#FFF3DF">
                {KIND_LABEL[hero.kind]}
              </T>
              <T variant="heading" color={Brand.white}>
                {hero.title}
              </T>
              {hero.excerpt ? <T color={Brand.white}>{hero.excerpt}</T> : null}
            </Sticker>
          </Pressable>
        ) : null}

        <PressableCard
          accessibilityRole="button"
          onPress={() => router.push({ pathname: '/feedback', params: { from: 'today' } })}>
          <T variant="small">Help us make Wichita Life better</T>
          <T variant="cardTitle">Send feedback ›</T>
        </PressableCard>
      </Screen>
    </View>
  );
}

/** One small tile in "Today at a glance": what it is, the gist, and what tapping does. `wide` takes a whole row. */
function GlanceTile({
  icon,
  label,
  title,
  cta,
  onPress,
  wide,
}: {
  icon: string;
  label: string;
  title: string;
  cta: string;
  onPress: () => void;
  wide?: boolean;
}) {
  const theme = useTheme();
  return (
    <PressableCard
      accessibilityRole="button"
      accessibilityLabel={`${label}: ${title}`}
      onPress={onPress}
      style={[styles.tile, wide && { flexBasis: '100%' }]}>
      <T variant="small" numberOfLines={1}>
        {icon} {label}
      </T>
      <T style={styles.tileTitle} numberOfLines={2}>
        {title}
      </T>
      <T variant="small" color={theme.link} style={{ fontFamily: Fonts.display }} numberOfLines={1}>
        {cta}
      </T>
    </PressableCard>
  );
}

function EventCard({
  event: e,
  reason,
  onPress,
  onDismiss,
  menu,
}: {
  event: EventItem;
  reason?: string;
  onPress: () => void;
  /** Shows a ✕ for "not interested". */
  onDismiss?: () => void;
  /** The not-interested choices, when open; they replace the card's details. */
  menu?: ReactNode;
}) {
  const theme = useTheme();
  return (
    <PressableCard style={[styles.weekendCard, { borderColor: theme.outline, borderWidth: 2 }]} onPress={onPress}>
      {onDismiss ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Not interested in ${e.title}`}
          hitSlop={10}
          onPress={onDismiss}
          style={styles.dismiss}>
          <T style={{ fontSize: 14, lineHeight: 16 }}>✕</T>
        </Pressable>
      ) : null}
      <T style={[styles.when, { color: theme.link }, onDismiss && { paddingRight: 24 }]}>
        {shortDay(e.starts_at)} · {timeLabel(e.starts_at, e.all_day, e.time_tbd)}
      </T>
      {/* Where leads: for happy hours and specials the place is the headline. */}
      {e.venue ? <Place name={e.venue} lines={2} /> : null}
      <T variant="cardTitle">{e.title}</T>
      {menu ?? (isSponsored(e) ? <Tag label="Sponsor" /> : reason ? <T variant="small">{reason}</T> : null)}
    </PressableCard>
  );
}

const styles = StyleSheet.create({
  hrow: { gap: Spacing.three - 4, paddingRight: Spacing.three, paddingBottom: Spacing.one },
  glance: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  gamesRow: { flexBasis: '100%', flexDirection: 'row', gap: Spacing.two },
  tile: { flexGrow: 1, flexBasis: '45%', gap: 2, paddingVertical: Spacing.two + 2 },
  tileTitle: { fontFamily: Fonts.display, fontSize: 15, lineHeight: 19 },
  dateRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.two,
    flexWrap: 'wrap',
    marginTop: Spacing.two,
  },
  weather: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  weatherNow: { flexDirection: 'row', alignItems: 'center', gap: 3 },
  weekendCard: { width: 176 },
  dismiss: { position: 'absolute', top: 8, right: 10, zIndex: 1, padding: 2 },
  showCard: {
    width: 176,
    gap: 4,
    backgroundColor: Brand.navy,
    borderWidth: 2,
    borderColor: Brand.navy,
    borderRadius: 14,
    padding: 12,
  },
  showWhen: { fontFamily: Fonts.display, fontSize: 11, letterSpacing: 0.6, textTransform: 'uppercase', color: Brand.orange },
  showTitle: { fontFamily: Fonts.display, fontSize: 15, lineHeight: 19, color: Brand.white },
  showVenue: { fontSize: 12.5, fontFamily: Fonts.bodyBold, color: '#FFF3DF' },
  when: {
    fontFamily: Fonts.display,
    fontSize: 11,
    letterSpacing: 0.6,
    textTransform: 'uppercase',
    color: Brand.redText,
  },
  sponsor: { borderWidth: 1.5, borderStyle: 'dashed', borderRadius: 14, padding: 14, gap: 6 },
});
