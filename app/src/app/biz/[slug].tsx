import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { Linking, Pressable, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { BetaNote, BusinessRow, DirectoryClosed, GetFeatured, ShareButton } from '@/components/directory';
import { DirectoryMap } from '@/components/directory-map';
import { ReviewForm, ReviewsSection } from '@/components/reviews';
import { SaveSpotButton } from '@/components/saved-spots';
import { BackBar, Button, Card, Chip, Field, LoadState, Screen, T, Tag } from '@/components/ui';
import { Brand, Fonts, Spacing } from '@/constants/theme';
import { useQuery } from '@/hooks/use-query';
import { useTheme } from '@/hooks/use-theme';
import { useTrack } from '@/lib/analytics';
import { useAuth } from '@/lib/auth';
import {
  bizUrl,
  type DirBusiness,
  type DirLocation,
  type DirPin,
  getBusiness,
  getDirectoryStatus,
  openedText,
  PRICES,
  setListingMenu,
} from '@/lib/directory';
import { runMapAction } from '@/lib/directory-map';
import { openDirectionsTo } from '@/lib/event-actions';
import { openLink } from '@/lib/links';
import { getMyListingReports, monthTitle } from '@/lib/reports';
import { useWebTitle } from '@/lib/web-title';

/** A website address without the https:// and trailing slash, for showing. */
const shortUrl = (u: string) => u.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '');

/** A business's page in the directory: what and where it is, how to reach it, and more like it nearby. */
export default function BusinessScreen() {
  const { slug, review } = useLocalSearchParams<{ slug: string; review?: string }>();
  const theme = useTheme();
  const track = useTrack();
  const { session } = useAuth();
  const q = useQuery(() => getBusiness(slug), [slug, session?.user.id]);
  const [askReview, setAskReview] = useState(review === '1');
  const data = q.data;
  const redirect = data && 'redirect' in data ? data.redirect : undefined;
  const b = data && !('redirect' in data) ? (data as DirBusiness) : undefined;
  const opened = b ? openedText(b) : null;
  // A bank with branches: its page lists every location instead of one branch's address and hours.
  const locations = b?.location_list ?? null;
  // Its locations as map pins (the ones with a pin).
  const pins = useMemo<DirPin[]>(
    () =>
      b && locations
        ? locations
            .filter((l) => l.lat != null && l.lng != null)
            .map((l) => ({ slug: l.slug, name: b.name, lat: l.lat!, lng: l.lng!, icon: null, category: null, neighborhood: l.neighborhood, address: l.address, local: !b.chain, featured: false }))
        : [],
    [b, locations],
  );
  useWebTitle(b ? `${b.name}${b.neighborhood ? ` · ${b.neighborhood}` : ''}` : 'Wichita Business Directory');
  const back = () => (router.canGoBack() ? router.back() : router.replace('/directory'));
  // The "Preview" note only before launch (assume launched while it loads, so it never flashes).
  const status = useQuery(() => getDirectoryStatus().catch(() => null), []);

  // A second copy of a place points at the one that's listed.
  useEffect(() => {
    if (redirect) router.replace({ pathname: '/biz/[slug]', params: { slug: redirect } });
  }, [redirect]);

  useEffect(() => {
    if (b) track('directory_business_viewed', { slug: b.slug, featured: b.featured, claimed: b.claimed });
  }, [b, track]);

  const act = (action: string, run: () => unknown) => () => {
    if (b) track('directory_business_action', { slug: b.slug, action });
    run();
  };

  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: theme.background }}>
      <BackBar
        onPress={back}
        right={
          b ? <ShareButton url={bizUrl(b.slug)} message={b.name} page={`biz:${b.slug}`} /> : undefined
        }
      />
      <Screen refreshing={q.refreshing} onRefresh={q.refresh}>
        <LoadState loading={q.loading || !!redirect} error={q.error} />
        {!q.loading && !q.error && data === null ? <DirectoryClosed /> : null}
        {b ? (
          <View style={{ gap: Spacing.three }}>
            <BetaNote live={status.data?.live ?? true} />
            {/* From the "Been to ___ yet?" card on Today: the review form first, until they save or skip it. */}
            {askReview && b.food && session && !b.review_list.some((r) => r.mine) ? (
              <Card style={{ gap: Spacing.two }}>
                <T variant="title">How was {b.name}?</T>
                <ReviewForm
                  b={b}
                  onDone={(saved) => {
                    setAskReview(false);
                    if (saved) q.refresh();
                  }}
                />
              </Card>
            ) : null}
            <View style={{ gap: Spacing.one }}>
              <T variant="heading">{b.name}</T>
              <View style={styles.where}>
                {b.category ? (
                  <T
                    variant="small"
                    accessibilityRole="link"
                    style={{ color: theme.link }}
                    onPress={() => b.category_slug && router.push({ pathname: '/directory/category/[slug]', params: { slug: b.category_slug } })}>
                    {b.category}
                  </T>
                ) : null}
                {locations ? <T variant="small"> · {locations.length} locations</T> : null}
                {b.category && b.neighborhood && !locations ? <T variant="small"> · </T> : null}
                {b.neighborhood && !locations ? (
                  <T
                    variant="small"
                    accessibilityRole="link"
                    style={{ color: theme.link }}
                    onPress={() =>
                      b.neighborhood_slug && router.push({ pathname: '/directory/neighborhood/[slug]', params: { slug: b.neighborhood_slug } })
                    }>
                    {b.neighborhood}
                  </T>
                ) : null}
              </View>
              <View style={styles.tags}>
                {b.truck ? <Tag label="🚚 Food truck" tone="blue" /> : null}
                {b.featured ? <Tag label="Featured" /> : null}
                {b.chain ? null : <Tag label="Locally owned" tone="green" />}
                {b.local_pick ? <Tag label="Wichita Life pick" tone="blue" /> : null}
                {opened?.anniversary ? <Tag label={`🎉 ${opened.anniversary} year${opened.anniversary === 1 ? '' : 's'} this month`} /> : null}
              </View>
            </View>

            <Highlights b={b} years={opened?.years ?? null} since={opened ? b.opened_on!.slice(0, 4) : null} />

            {b.parent ? (
              <PressableLine
                text={`One of ${b.parent.locations} ${b.parent.name} locations`}
                link="See all"
                onPress={() => router.push({ pathname: '/biz/[slug]', params: { slug: b.parent!.slug } })}
              />
            ) : null}

            {b.description || b.blurb ? <T>{b.description || b.blurb}</T> : null}

            <View style={styles.actions}>
              {!locations && (b.address || b.lat) ? (
                <Button
                  small
                  tone="red"
                  label="Directions"
                  onPress={act('directions', () => openDirectionsTo(b.name, b.address, b.lat, b.lng))}
                />
              ) : null}
              {/* A food truck with no fixed address: its page or socials say where it is today. */}
              {b.truck && !b.address && b.website ? (
                <Button small tone="red" label="Find them" onPress={act('website', () => openLink(b.website!))} />
              ) : null}
              {b.menu_url ? <Button small tone="ghost" label="Menu" onPress={act('menu', () => openLink(b.menu_url!))} /> : null}
              {b.phone ? <Button small tone="ghost" label="Call" onPress={act('call', () => Linking.openURL(`tel:${b.phone!.replace(/[^\d+]/g, '')}`))} /> : null}
              {b.website && !(b.truck && !b.address) ? (
                <Button small tone="ghost" label="Website" onPress={act('website', () => openLink(b.website!))} />
              ) : null}
              <SaveSpotButton kind="place" id={b.id} name={b.name} from="business_page" list={b.food ? 'to_try' : 'saved'} />
            </View>

            <Card style={{ gap: Spacing.two }}>
              {b.usual_spot ? <Info label="Usually at" value={b.usual_spot} /> : null}
              {b.address && !locations ? <Info label="Address" value={b.address} onPress={act('directions', () => openDirectionsTo(b.name, b.address, b.lat, b.lng))} /> : null}
              {b.phone ? <Info label="Phone" value={b.phone} onPress={act('call', () => Linking.openURL(`tel:${b.phone!.replace(/[^\d+]/g, '')}`))} /> : null}
              {b.website ? <Info label="Website" value={shortUrl(b.website)} onPress={act('website', () => openLink(b.website!))} /> : null}
              {b.menu_url ? <Info label="Menu" value={shortUrl(b.menu_url)} onPress={act('menu', () => openLink(b.menu_url!))} /> : null}
              {b.opening_hours && !locations ? <Info label="Hours" value={b.opening_hours.replace(/;\s*/g, '\n')} /> : null}
              {opened ? <Info label="Opened" value={`${opened.label}${opened.years ? ` · ${opened.years} year${opened.years === 1 ? '' : 's'}` : ''}`} /> : null}
              {!locations && !b.address && !b.phone && !b.website && !b.opening_hours && !opened && !b.usual_spot && !b.menu_url ? (
                <T variant="small">We don’t have contact details for this business yet.</T>
              ) : null}
            </Card>

            {locations ? (
              <View style={{ gap: Spacing.two }}>
                <T variant="title">Locations ({locations.length})</T>
                {pins.length > 1 ? (
                  <DirectoryMap
                    pins={pins}
                    height={220}
                    onAction={(a) => {
                      if (a.action === 'expand') {
                        track('directory_business_action', { slug: b.slug, action: 'map' });
                        router.push({ pathname: '/directory/map', params: { business: b.slug, title: `${b.name} locations` } });
                        return;
                      }
                      if (a.slug && a.action !== 'pin') track('directory_map_action', { slug: a.slug, action: a.action, from: `business:${b.slug}` });
                      runMapAction(a, pins);
                    }}
                  />
                ) : null}
                {locations.map((l) => (
                  <LocationCard
                    key={l.slug}
                    l={l}
                    name={b.name}
                    self={l.slug === b.slug}
                    onAction={(action) => track('directory_business_action', { slug: l.slug, action })}
                  />
                ))}
              </View>
            ) : null}

            {b.food ? <ReviewsSection b={b} onChanged={q.refresh} /> : null}

            {b.also.length ? (
              <View style={{ gap: Spacing.two }}>
                <T variant="label">Also listed under</T>
                <View style={styles.tags}>
                  {b.also.map((c) => (
                    <Chip key={c.slug} label={c.name} onPress={() => router.push({ pathname: '/directory/category/[slug]', params: { slug: c.slug } })} />
                  ))}
                </View>
              </View>
            ) : null}

            {b.nearby.length ? (
              <View style={{ gap: Spacing.two }}>
                <T variant="title">
                  More {b.category ? b.category.toLowerCase() : 'like this'}
                  {b.neighborhood ? ` in ${b.neighborhood}` : ''}
                </T>
                {b.nearby.map((n) => (
                  <BusinessRow key={n.slug} b={n} from={`business:${b.slug}`} />
                ))}
              </View>
            ) : null}

            <T variant="small">
              Something wrong or missing?{' '}
              <T
                variant="small"
                accessibilityRole="link"
                style={{ color: theme.link, fontFamily: Fonts.display }}
                onPress={() =>
                  router.push({ pathname: '/feedback', params: { from: `directory:fix:${b.slug}`, ask: `What should we fix on ${b.name}’s listing?` } })
                }>
                Tell us
              </T>
            </T>
          </View>
        ) : null}
        {b && !b.claimed ? <GetFeatured from={`business:${b.slug}`} name={b.name} slug={b.slug} /> : null}
        {b?.claimed && session ? <OwnerNumbers slug={b.slug} key={session.user.id} /> : null}
        {b?.can_edit && b.food && session ? <MenuEditor b={b} onSaved={q.refresh} key={`${b.slug}:${b.menu_url ?? ''}`} /> : null}
      </Screen>
    </SafeAreaView>
  );
}

/** The rating card (big average, stars, how many reviews) beside quick facts: price per person and years open. */
function Highlights({ b, years, since }: { b: DirBusiness; years: number | null; since: string | null }) {
  const theme = useTheme();
  const price = b.price ? PRICES[b.price - 1] : null;
  if (!b.reviews && !price && !since) return null;
  return (
    <View style={styles.highlights}>
      {b.reviews ? (
        <View style={[styles.rating, { backgroundColor: theme.card, borderColor: Brand.orange }]}>
          <T style={{ fontFamily: Fonts.display, fontSize: 34, lineHeight: 38, color: theme.heading }}>{Number(b.rating).toFixed(1)}</T>
          <T style={{ color: Brand.orange, fontFamily: Fonts.display, fontSize: 18, letterSpacing: 1 }}>
            {'★'.repeat(Math.round(b.rating ?? 0))}
            <T style={{ color: theme.outline, fontSize: 18 }}>{'★'.repeat(5 - Math.round(b.rating ?? 0))}</T>
          </T>
          <T variant="small">
            {b.reviews} {b.reviews === 1 ? 'review' : 'reviews'}
          </T>
        </View>
      ) : null}
      {price || since ? (
        <View style={[styles.facts, { backgroundColor: theme.card, borderColor: theme.line }]}>
          {price ? (
            <View>
              <T variant="cardTitle">
                {price.sign} <T variant="small">{price.label} a person</T>
              </T>
            </View>
          ) : null}
          {since ? (
            <View>
              <T variant="cardTitle">
                Since {since}
                {years ? <T variant="small"> · {years} {years === 1 ? 'year' : 'years'}</T> : null}
              </T>
            </View>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

/** "One of 10 Emprise Bank locations · See all", on a branch's page. */
function PressableLine({ text, link, onPress }: { text: string; link: string; onPress: () => void }) {
  const theme = useTheme();
  return (
    <T variant="small">
      {text} ·{' '}
      <T variant="small" accessibilityRole="link" style={{ color: theme.link, fontFamily: Fonts.display }} onPress={onPress}>
        {link} ›
      </T>
    </T>
  );
}

/** One branch on a main listing's page: where it is, its hours, Directions and Call, and its own page. */
function LocationCard({ l, name, self, onAction }: { l: DirLocation; name: string; self: boolean; onAction: (a: string) => void }) {
  const hours = l.opening_hours?.replace(/;\s*/g, '\n');
  return (
    <Card style={{ gap: Spacing.one }}>
      <T variant="cardTitle">{l.neighborhood ?? name}</T>
      <T variant="small">{l.address ?? 'Street address not listed yet; Directions uses the map pin.'}</T>
      {hours ? (
        <T variant="small" numberOfLines={3}>
          {hours}
        </T>
      ) : null}
      <View style={styles.actions}>
        {l.address || l.lat ? (
          <Button
            small
            tone="red"
            label="Directions"
            onPress={() => {
              onAction('directions');
              openDirectionsTo(name, l.address, l.lat, l.lng);
            }}
          />
        ) : null}
        {l.phone ? (
          <Button
            small
            tone="ghost"
            label="Call"
            onPress={() => {
              onAction('call');
              Linking.openURL(`tel:${l.phone!.replace(/[^\d+]/g, '')}`);
            }}
          />
        ) : null}
        {self ? null : (
          <Button small tone="ghost" label="Details" onPress={() => router.push({ pathname: '/biz/[slug]', params: { slug: l.slug } })} />
        )}
      </View>
    </Card>
  );
}

function Info({ label, value, onPress }: { label: string; value: string; onPress?: () => void }) {
  const theme = useTheme();
  const body = (
    <View style={{ gap: 2 }}>
      <T variant="label">{label}</T>
      <T style={onPress ? { color: theme.link } : undefined}>{value}</T>
    </View>
  );
  return onPress ? (
    <Pressable accessibilityRole="link" onPress={onPress}>
      {body}
    </Pressable>
  ) : (
    body
  );
}

const styles = StyleSheet.create({
  where: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center' },
  tags: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two, marginTop: Spacing.one },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  highlights: { flexDirection: 'row', gap: Spacing.two, alignItems: 'stretch' },
  rating: { borderWidth: 2, borderRadius: 14, paddingVertical: Spacing.two, paddingHorizontal: Spacing.three, alignItems: 'center', justifyContent: 'center', minWidth: 120 },
  facts: { flex: 1, borderWidth: 1.5, borderRadius: 14, padding: Spacing.three - 2, gap: Spacing.one, justifyContent: 'center' },
});

/** Only the owner of a claimed listing (or staff) sees this: add, change or remove the menu link. */
function MenuEditor({ b, onSaved }: { b: DirBusiness; onSaved: () => void }) {
  const track = useTrack();
  const [url, setUrl] = useState(b.menu_url ?? '');
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const changed = url.trim() !== (b.menu_url ?? '');
  const save = async (value: string) => {
    setBusy(true);
    setNote(null);
    try {
      const saved = await setListingMenu(b.slug, value);
      track('directory_business_action', { slug: b.slug, action: saved ? 'menu_saved' : 'menu_removed' });
      setNote(saved ? 'Saved. Your Menu button is live.' : 'Removed.');
      onSaved();
    } catch (e) {
      setNote(e instanceof Error && /link|owner/i.test(e.message) ? e.message : 'That didn’t save. Try again in a moment.');
    } finally {
      setBusy(false);
    }
  };
  return (
    <Card style={{ gap: Spacing.two }}>
      <T variant="label">{b.claimed ? 'Only you see this' : 'Staff only'}</T>
      <T variant="title">{b.claimed ? 'Your menu link' : 'Menu link'}</T>
      <T variant="small">
        {b.menu_url
          ? 'People see a Menu button on your page. Paste a new link to change it, or remove it.'
          : 'Add a link to your menu (on your website, Toast, a PDF…) and people get a Menu button on your page.'}
      </T>
      <Field
        label="Menu link"
        value={url}
        onChangeText={setUrl}
        placeholder="https://"
        autoCapitalize="none"
        autoCorrect={false}
        keyboardType="url"
        inputMode="url"
      />
      <View style={styles.actions}>
        <Button small tone="navy" label={busy ? 'Saving…' : 'Save'} disabled={busy || !changed || !url.trim()} onPress={() => save(url)} />
        {b.menu_url ? <Button small tone="ghost" label="Remove" disabled={busy} onPress={() => save('')} /> : null}
      </View>
      {note ? <T variant="small">{note}</T> : null}
    </Card>
  );
}

/** Only the owner (or staff) sees this: last month's report for their claimed listing. */
function OwnerNumbers({ slug }: { slug: string }) {
  const q = useQuery(() => getMyListingReports(slug).catch(() => null), [slug]);
  const reports = q.data;
  if (!reports) return null;
  const latest = reports[0];
  return (
    <Card style={{ gap: Spacing.two }}>
      <T variant="label">Only you see this</T>
      <T variant="title">Your numbers</T>
      {latest ? (
        <>
          <T variant="small">
            {monthTitle(latest.month)}: {(latest.metrics.page_views ?? 0).toLocaleString('en-US')} page visits,{' '}
            {latest.metrics.taps.toLocaleString('en-US')} taps to call, visit your site or get directions.
          </T>
          <Button small tone="navy" label="See your full report" onPress={() => router.push({ pathname: '/report/[code]', params: { code: latest.share_code } })} />
        </>
      ) : (
        <T variant="small">Your first report shows up here once people start finding your listing. It updates every morning.</T>
      )}
    </Card>
  );
}
