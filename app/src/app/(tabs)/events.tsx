import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import * as WebBrowser from 'expo-web-browser';
import { Platform, Pressable, StyleSheet, View } from 'react-native';

import { ArtsView } from '@/components/arts-view';
import { EventRow } from '@/components/event-row';
import { ShowsByDay, TonightShows } from '@/components/live-music';
import { Segmented } from '@/components/segmented';
import { SportsView } from '@/components/sports-view';
import { WeeklyList } from '@/components/weekly-list';
import { AppHeader, Button, Chip, ChipRow, DayHeading, LoadState, PickerPill, PressableCard, Screen, T, useFoldedDays } from '@/components/ui';
import { Brand, Fonts, Radius, Spacing } from '@/constants/theme';
import { useQuery } from '@/hooks/use-query';
import { useTrack } from '@/lib/analytics';
import { getNews, getUpcomingEvents } from '@/lib/api';
import { getArtsEvents, isMusicShow } from '@/lib/arts';
import { AREAS, areaOf, type AreaId } from '@/lib/areas';
import { CALENDAR_URL, SUBMIT_EVENT_URL } from '@/lib/event-actions';
import { useAuth } from '@/lib/auth';
import { fitsInterests, genreChips, genresOf, isFamily, isFoodDrink, isFree, isThisWeekend, isTonight } from '@/lib/events';
import { dayHeading, dayKey, shortDay } from '@/lib/format';
import { openLink } from '@/lib/links';
import { getSportsEvents, isSportsNews } from '@/lib/sports';
import type { EventItem } from '@/lib/types';
import { getWeeklySpecials, isDeal, isHappeningNow, isLaterToday, wichitaNow } from '@/lib/weekly';

// 'deals' (happy hours and food deals) opens from its own box under the bar, not a tab in it.
type ViewId = 'events' | 'music' | 'weekly' | 'sports' | 'arts' | 'deals';
const VIEWS: ViewId[] = ['events', 'music', 'weekly', 'sports', 'arts', 'deals'];

const FILTERS = [
  { id: 'all', label: 'All' },
  { id: 'weekend', label: 'This weekend' },
  { id: 'free', label: 'Free' },
  { id: 'family', label: 'Family' },
  { id: 'food', label: 'Food & drink' },
] as const;

// "For you" shows only for members who picked interests (it's added in front of the others).
type FilterId = (typeof FILTERS)[number]['id'] | 'foryou';

function matches(e: EventItem, f: FilterId, interests: string[]) {
  if (f === 'all') return true;
  if (f === 'foryou') return fitsInterests(e, interests);
  if (f === 'weekend') return isThisWeekend(e.starts_at);
  if (f === 'free') return isFree(e);
  if (f === 'family') return isFamily(e);
  return isFoodDrink(e);
}

function byDay(events: EventItem[]) {
  const groups = new Map<string, EventItem[]>();
  for (const e of events) {
    const k = dayKey(e.starts_at);
    groups.set(k, [...(groups.get(k) ?? []), e]);
  }
  return [...groups.values()];
}

export default function EventsScreen() {
  const track = useTrack();
  const params = useLocalSearchParams<{ view?: string }>();
  const view: ViewId = VIEWS.find((v) => v === params.view) ?? 'events';
  const [filter, setFilter] = useState<FilterId>('all');
  // Tap a day's heading to fold it away and see the next day.
  const days = useFoldedDays();
  const { profile } = useAuth();
  const interests = useMemo(() => profile?.interests ?? [], [profile?.interests]);
  const chips: { id: FilterId; label: string }[] = interests.length
    ? [FILTERS[0], { id: 'foryou', label: '✨ For you' }, ...FILTERS.slice(1)]
    : [...FILTERS];
  // Jump to one day, and/or one part of town ("any" = no limit).
  const [onDay, setOnDay] = useState('any');
  const [area, setArea] = useState<AreaId | 'any'>('any');
  const [musicFilter, setMusicFilter] = useState('all');
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 60_000);
    return () => clearInterval(t);
  }, []);
  const q = useQuery(() => getUpcomingEvents(500), [], { cacheKey: 'events' });
  const weekly = useQuery(getWeeklySpecials, [], { cacheKey: 'weekly' });
  // Sports loads its own games (far-off seasons) and headlines.
  const sports = useQuery(async () => {
    const [games, news] = await Promise.all([getSportsEvents(), getNews(80).catch(() => [])]);
    return { games, news: news.filter(isSportsNews) };
  });
  const arts = useQuery(getArtsEvents);

  const all = useMemo(() => q.data ?? [], [q.data]);
  const shows = useMemo(() => all.filter(isMusicShow), [all]);
  const tonight = useMemo(() => shows.filter((e) => isTonight(e, now)), [shows, now]);
  const genres = useMemo(() => genreChips(shows), [shows]);

  const listed = useMemo(
    () => all.filter((e) => !isMusicShow(e) && matches(e, filter, interests)),
    [all, filter, interests],
  );
  const inArea = (e: EventItem) => area === 'any' || areaOf(e) === area;
  const onTheDay = (e: EventItem) => onDay === 'any' || dayKey(e.starts_at) === onDay;
  const eventDays = byDay(listed.filter((e) => inArea(e) && onTheDay(e)));
  // The next three weeks of days that have something, with how many.
  const todayKey = dayKey(now.toISOString());
  const tomorrowKey = dayKey(new Date(now.getTime() + 86_400_000).toISOString());
  const dateOptions: { id: string; label: string; count?: number }[] = [{ id: 'any', label: 'Any date' }];
  for (const day of byDay(listed.filter(inArea)).slice(0, 21)) {
    const k = dayKey(day[0].starts_at);
    const label = k === todayKey ? 'Today' : k === tomorrowKey ? 'Tomorrow' : shortDay(day[0].starts_at);
    dateOptions.push({ id: k, label, count: day.length });
  }
  const areaCounts = new Map<AreaId, number>();
  for (const e of listed.filter(onTheDay)) {
    const a = areaOf(e);
    if (a) areaCounts.set(a, (areaCounts.get(a) ?? 0) + 1);
  }
  const areaOptions: { id: AreaId | 'any'; label: string; count?: number }[] = [
    { id: 'any', label: 'Anywhere' },
    ...AREAS.filter((a) => areaCounts.has(a.id)).map((a) => ({ id: a.id, label: a.label, count: areaCounts.get(a.id) })),
  ];

  const music = useMemo(() => {
    if (musicFilter === 'all') return { tonight, days: byDay(shows.filter((e) => !tonight.includes(e))) };
    if (musicFilter === 'tonight') return { tonight, days: [] };
    const pick = (e: EventItem) =>
      musicFilter === 'weekend' ? isThisWeekend(e.starts_at) : genresOf(e).includes(musicFilter);
    return { tonight: [], days: byDay(shows.filter(pick)) };
  }, [shows, tonight, musicFilter]);

  const switchTo = (v: ViewId) => {
    router.setParams({ view: v });
    track('events_filtered', { filter: v === 'music' ? 'live_music' : v });
  };

  // The submit form is another company's site that takes a while to load. On Android, get the browser
  // ready and let it start on the form while people look at events, so it opens faster.
  useEffect(() => {
    if (Platform.OS !== 'android') return;
    WebBrowser.warmUpAsync().catch(() => {});
    WebBrowser.mayInitWithUrlAsync(SUBMIT_EVENT_URL).catch(() => {});
    return () => {
      WebBrowser.coolDownAsync().catch(() => {});
    };
  }, []);

  // The map, on the tab that matches what's picked here: today, tomorrow, this weekend, or else this week.
  // Signed out, the map asks them to sign in (free) for everything but the holiday lights.
  const mapTab =
    onDay === todayKey ? 'tonight' : onDay === tomorrowKey ? 'tomorrow' : filter === 'weekend' ? 'weekend' : 'week';
  const openMap = () => router.push({ pathname: '/near-me', params: { from: 'events', show: mapTab } });

  const submitEvent = () => {
    track('event_submit_opened', { from: 'events' });
    openLink(SUBMIT_EVENT_URL);
  };

  // Banner on the Events side so nobody misses the music.
  const weekCount = shows.filter((e) => Date.parse(e.starts_at) < now.getTime() + 7 * 86_400_000).length;
  const tonightVenues = [...new Set(tonight.map((e) => e.venue).filter(Boolean))].slice(0, 3).join(', ');
  const teaser = tonight.length
    ? { title: 'Live music tonight', sub: `${tonight.length} show${tonight.length === 1 ? '' : 's'} · ${tonightVenues}` }
    : weekCount
      ? { title: 'Live music this week', sub: `${weekCount} shows around Wichita` }
      : null;

  const musicEmpty =
    musicFilter === 'tonight' ? 'No shows listed for tonight. Try This weekend.' : 'No shows match yet. Try another filter.';

  // "35 today · 4 on now"
  const dealsSub = useMemo(() => {
    if (!weekly.data) return 'Happy hours & food deals';
    const wNow = wichitaNow(now);
    const deals = weekly.data.filter((s) => isDeal(s.kind));
    const today = deals.filter((s) => isLaterToday(s, wNow)).length;
    const onNow = deals.filter((s) => isHappeningNow(s, wNow)).length;
    if (!today) return 'See this week’s deals';
    return `${today} today${onNow ? ` · ${onNow} on now` : ''}`;
  }, [weekly.data, now]);
  const dealsOpen = view === 'deals';

  return (
    <View style={{ flex: 1 }}>
      <AppHeader title="Events" />
      <Screen
        refreshing={q.refreshing || weekly.refreshing || sports.refreshing || arts.refreshing}
        onRefresh={() => {
          q.refresh();
          weekly.refresh();
          sports.refresh();
          arts.refresh();
        }}>
        <Segmented
          options={[
            { id: 'events', label: '📅 Events' },
            { id: 'music', label: '♫ Music' },
            { id: 'sports', label: '🏀 Sports' },
            { id: 'arts', label: '🎭 Arts' },
            { id: 'weekly', label: '🎤 Weekly' },
          ]}
          scroll
          value={view}
          onChange={switchTo}
        />
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ expanded: dealsOpen }}
          accessibilityLabel={`Daily deals. ${dealsSub}`}
          onPress={() => switchTo(dealsOpen ? 'events' : 'deals')}
          style={({ pressed }) => [styles.deals, { opacity: pressed ? 0.85 : 1 }]}>
          <T style={styles.dealsIcon}>🍻</T>
          <View style={{ flex: 1, gap: 2 }}>
            <T style={styles.dealsTitle}>Daily deals & happy hours</T>
            <T style={styles.dealsSub} numberOfLines={1}>
              {dealsSub}
            </T>
          </View>
          <T style={styles.dealsGo}>{dealsOpen ? 'Hide' : 'See ›'}</T>
        </Pressable>
        <PressableCard
          accessibilityRole="button"
          onPress={() => router.push('/plans')}
          style={{ paddingVertical: Spacing.two, flexDirection: 'row', alignItems: 'center', gap: Spacing.two }}>
          <T style={{ fontSize: 20 }}>🗓️</T>
          <View style={{ flex: 1 }}>
            <T style={{ fontFamily: Fonts.display }}>My plans ›</T>
            <T variant="small">Line up your weekend, then share it with your crew.</T>
          </View>
        </PressableCard>

        <Button full tone="red" label="+ Submit an event" onPress={submitEvent} />

        {view === 'arts' ? (
          <ArtsView shows={arts.data} loading={arts.loading} error={arts.error} now={now} />
        ) : view === 'sports' ? (
          <SportsView
            games={sports.data?.games}
            news={sports.data?.news ?? []}
            loading={sports.loading}
            error={sports.error}
            now={now}
          />
        ) : view === 'weekly' || view === 'deals' ? (
          <WeeklyList
            key={view}
            mode={view}
            specials={weekly.data}
            loading={weekly.loading}
            error={weekly.error}
            now={now}
          />
        ) : view === 'events' ? (
          <>
            <ChipRow>
              {chips.map((f) => (
                <Chip
                  key={f.id}
                  label={f.label}
                  active={filter === f.id}
                  onPress={() => {
                    setFilter(f.id);
                    track('events_filtered', { filter: f.id });
                  }}
                />
              ))}
            </ChipRow>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two }}>
              <PickerPill
                icon="📅"
                title="Jump to a date"
                value={onDay}
                options={dateOptions}
                onChange={(d) => {
                  setOnDay(d);
                  track('events_filtered', { filter: d === 'any' ? 'date:any' : 'date' });
                }}
              />
              <PickerPill
                icon="📍"
                title="Where in Wichita"
                value={area}
                options={areaOptions}
                onChange={(a) => {
                  setArea(a);
                  track('events_filtered', { filter: `area:${a}` });
                }}
              />
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="See these events on a map"
                onPress={openMap}
                style={({ pressed }) => [styles.mapPill, { opacity: pressed ? 0.8 : 1 }]}>
                <T style={styles.mapPillText}>🗺️ Map</T>
              </Pressable>
            </View>

            {teaser && filter === 'all' && onDay === 'any' && area === 'any' ? (
              <Pressable accessibilityRole="button" onPress={() => switchTo('music')} style={styles.teaser}>
                <View style={styles.teaserIcon}>
                  <T style={{ fontSize: 20, color: Brand.navy }}>♫</T>
                </View>
                <View style={{ flex: 1, gap: 2 }}>
                  <T style={styles.teaserTitle}>{teaser.title}</T>
                  <T style={styles.teaserSub} numberOfLines={1}>
                    {teaser.sub}
                  </T>
                </View>
                <T style={styles.teaserGo}>See ›</T>
              </Pressable>
            ) : null}

            <LoadState
              loading={q.loading}
              error={q.error}
              staleSince={q.staleSince}
              empty={q.data && !eventDays.length ? 'Nothing matches yet. Try another filter.' : undefined}
            />

            {eventDays.map((events) => {
              const day = dayKey(events[0].starts_at);
              const open = days.isOpen(day);
              return (
                <View key={day} style={{ gap: Spacing.two + 2 }}>
                  <DayHeading title={dayHeading(events[0].starts_at)} count={events.length} open={open} onPress={() => days.toggle(day)} />
                  {open
                    ? events.map((e) => (
                        <EventRow key={e.id} event={e} from="events" />
                      ))
                    : null}
                </View>
              );
            })}
          </>
        ) : (
          <>
            <ChipRow>
              {[
                { id: 'all', label: 'All shows' },
                { id: 'tonight', label: 'Tonight' },
                { id: 'weekend', label: 'This weekend' },
                ...genres.map((g) => ({ id: g, label: g })),
              ].map((c) => (
                <Chip
                  key={c.id}
                  label={c.label}
                  active={musicFilter === c.id}
                  onPress={() => {
                    setMusicFilter(c.id);
                    track('events_filtered', { filter: `music:${c.id}` });
                  }}
                />
              ))}
            </ChipRow>

            <LoadState
              loading={q.loading}
              error={q.error}
              empty={q.data && !music.tonight.length && !music.days.length ? musicEmpty : undefined}
            />

            {music.tonight.length ? <TonightShows events={music.tonight} label="Tonight" /> : null}
            <ShowsByDay days={music.days} />
          </>
        )}

        <PressableCard accessibilityRole="link" onPress={() => openLink(CALENDAR_URL)}>
          <T variant="small">Powered by events.wichitalifeict.com</T>
          <T variant="cardTitle">See the full calendar ↗</T>
        </PressableCard>
      </Screen>
    </View>
  );
}

const styles = StyleSheet.create({
  teaser: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: Brand.navy,
    borderWidth: 2,
    borderColor: Brand.navy,
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 12,
    shadowColor: Brand.red,
    shadowOffset: { width: 4, height: 4 },
    shadowOpacity: 1,
    shadowRadius: 0,
    marginRight: 4,
  },
  teaserIcon: {
    width: 40,
    height: 40,
    borderRadius: 10,
    backgroundColor: Brand.orange,
    alignItems: 'center',
    justifyContent: 'center',
  },
  teaserTitle: { fontFamily: Fonts.display, fontSize: 15, color: Brand.white },
  teaserSub: { fontSize: 12.5, color: '#DFE6F2' },
  teaserGo: { fontFamily: Fonts.display, fontSize: 14, color: Brand.orange },
  deals: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: Brand.skyBlue,
    borderWidth: 2,
    borderColor: Brand.navy,
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 12,
    shadowColor: Brand.orange,
    shadowOffset: { width: 4, height: 4 },
    shadowOpacity: 1,
    shadowRadius: 0,
    marginRight: 4,
  },
  // Same size as the date and area pills, in orange so it stands out; follows them in their row.
  mapPill: {
    borderWidth: 2,
    borderColor: Brand.navy,
    borderRadius: Radius.pill,
    backgroundColor: Brand.orange,
    paddingHorizontal: 13,
    paddingVertical: 6,
  },
  mapPillText: { fontFamily: Fonts.displaySemi, fontSize: 13, color: Brand.navy },
  dealsIcon: { fontSize: 28, lineHeight: 36, width: 40, textAlign: 'center' },
  dealsTitle: { fontFamily: Fonts.display, fontSize: 15, color: Brand.navy },
  dealsSub: { fontSize: 12.5, color: Brand.navy },
  dealsGo: { fontFamily: Fonts.display, fontSize: 14, color: Brand.navy },
});
