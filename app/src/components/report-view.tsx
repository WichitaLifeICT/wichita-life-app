import { View } from 'react-native';

import { Card, T } from '@/components/ui';
import { Brand, Fonts, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import type { ReportItem, ReportMetrics } from '@/lib/reports';

const n = (x: number) => x.toLocaleString('en-US');
const plural = (x: number, one: string, many: string) => `${n(x)} ${x === 1 ? one : many}`;

function Tile({ value, label }: { value: number; label: string }) {
  const theme = useTheme();
  return (
    <View style={{ flexGrow: 1, flexBasis: 140, padding: Spacing.three, borderRadius: 14, borderWidth: 2, borderColor: theme.outline, backgroundColor: theme.card, gap: 2 }}>
      <T style={{ fontFamily: Fonts.display, fontSize: 28, lineHeight: 34 }} color={theme.heading}>
        {n(value)}
      </T>
      <T variant="small">{label}</T>
    </View>
  );
}

function itemLine(i: ReportItem, withAppStats: boolean) {
  return [
    withAppStats && i.page_views ? plural(i.page_views, 'page visit', 'page visits') : null,
    withAppStats && i.people ? `${plural(i.people, 'person', 'people')} saw it` : null,
    withAppStats && i.taps ? plural(i.taps, 'tap', 'taps') : null,
    i.saves ? plural(i.saves, 'save', 'saves') : null,
    i.plan_adds ? `added to ${plural(i.plan_adds, 'plan', 'plans')}` : null,
    i.entrants ? `${plural(i.entrants, 'person', 'people')} entered` : null,
    i.reviews ? plural(i.reviews, 'new review', 'new reviews') : null,
  ]
    .filter(Boolean)
    .join(' · ');
}

/** One business's month: headline numbers, what people tapped, and each listing. */
export function ReportView({ metrics: m, withAppStats }: { metrics: ReportMetrics; withAppStats: boolean }) {
  const taps = [
    m.calls ? `${n(m.calls)} calls` : null,
    m.directions ? `${n(m.directions)} directions` : null,
    m.website ? `${n(m.website)} website or link` : null,
    m.opened ? `${n(m.opened)} opened the event` : null,
    m.shares ? `${n(m.shares)} shared` : null,
    m.calendar ? `${n(m.calendar)} added to a calendar` : null,
  ].filter(Boolean);
  // Events held there show even before anyone tapped them.
  const items = m.items.filter((i) => itemLine(i, withAppStats) || i.event);

  return (
    <View style={{ gap: Spacing.three }}>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two }}>
        {withAppStats && m.page_views ? <Tile value={m.page_views} label="Visits to your directory page" /> : null}
        {withAppStats && (m.views || !m.page_views) ? <Tile value={m.views} label="Times seen in the app" /> : null}
        {withAppStats ? <Tile value={m.taps} label="Taps for directions, your site and more" /> : null}
        {m.saves ? <Tile value={m.saves} label="Saved to try" /> : null}
        {m.plan_adds ? <Tile value={m.plan_adds} label="Added to plans" /> : null}
        {m.entrants ? <Tile value={m.entrants} label="People entered your giveaway" /> : null}
        {m.reviews ? <Tile value={m.reviews} label="New reviews" /> : null}
        {m.events_listed ? <Tile value={m.events_listed} label="Events at your place on our calendar" /> : null}
      </View>
      {withAppStats && m.reach ? (
        <T>
          Your most-seen listing reached <T style={{ fontFamily: Fonts.bodySemi }}>{plural(m.reach, 'person', 'people')}</T>.
        </T>
      ) : null}
      {withAppStats && taps.length ? <T variant="small">Taps: {taps.join(' · ')}</T> : null}
      {m.entries ? <T variant="small">Giveaway entries, bonus entries included: {n(m.entries)}</T> : null}
      {!withAppStats ? (
        <T variant="small" color={Brand.redText}>
          Views and taps from the app aren’t in yet. They’re added every morning.
        </T>
      ) : null}
      {items.length ? (
        <View style={{ gap: Spacing.two }}>
          <T variant="label">Your listings</T>
          {items.map((i) => (
            <Card key={i.item} style={{ gap: 2 }}>
              <T variant="cardTitle">{i.item}</T>
              <T variant="small">{itemLine(i, withAppStats) || 'On the Wichita Life calendar'}</T>
            </Card>
          ))}
        </View>
      ) : null}
      <T variant="small">
        “Seen” counts each time your listing was at least half on screen in the Wichita Life app or at app.wichitalifeict.com
        (once per visit). Our own staff and test phones aren’t counted.
      </T>
    </View>
  );
}
