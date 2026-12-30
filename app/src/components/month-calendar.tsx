import { Pressable, StyleSheet, View } from 'react-native';

import { T } from '@/components/ui';
import { Brand, Fonts, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

const WEEKDAYS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

const pad = (n: number) => String(n).padStart(2, '0');
export const dayKey = (y: number, m: number, d: number) => `${y}-${pad(m + 1)}-${pad(d)}`;

/** A month as { year, month (0–11) }. */
export type Month = { year: number; month: number };
export const monthOf = (day: string): Month => ({ year: Number(day.slice(0, 4)), month: Number(day.slice(5, 7)) - 1 });
export const addMonths = (m: Month, n: number): Month => {
  const i = m.year * 12 + m.month + n;
  return { year: Math.floor(i / 12), month: i % 12 };
};

/**
 * A month grid (Sunday first). Days in `marked` get a filled orange square (days you went somewhere); `selected`
 * gets a navy ring. Days after `maxDay` can't be picked. ‹ › move between months.
 */
export function MonthCalendar({
  month,
  onMonth,
  marked,
  selected,
  onSelect,
  maxDay,
  minMonth,
}: {
  month: Month;
  onMonth: (m: Month) => void;
  marked?: Set<string>;
  selected?: string | null;
  onSelect?: (day: string) => void;
  maxDay?: string;
  /** No ‹ before this month. */
  minMonth?: Month;
}) {
  const theme = useTheme();
  const first = new Date(Date.UTC(month.year, month.month, 1)).getUTCDay();
  const days = new Date(Date.UTC(month.year, month.month + 1, 0)).getUTCDate();
  const cells: (number | null)[] = [...Array(first).fill(null), ...Array.from({ length: days }, (_, i) => i + 1)];
  while (cells.length % 7) cells.push(null);
  const atMax = maxDay ? dayKey(month.year, month.month, days) >= maxDay : false;
  const atMin = minMonth ? month.year * 12 + month.month <= minMonth.year * 12 + minMonth.month : false;

  return (
    <View style={[styles.wrap, { backgroundColor: theme.card, borderColor: theme.line }]}>
      <View style={styles.head}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Previous month"
          disabled={atMin}
          hitSlop={10}
          onPress={() => onMonth(addMonths(month, -1))}
          style={{ opacity: atMin ? 0.3 : 1 }}>
          <T variant="title">‹</T>
        </Pressable>
        <T variant="cardTitle">
          {MONTHS[month.month]} {month.year}
        </T>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Next month"
          disabled={atMax}
          hitSlop={10}
          onPress={() => onMonth(addMonths(month, 1))}
          style={{ opacity: atMax ? 0.3 : 1 }}>
          <T variant="title">›</T>
        </Pressable>
      </View>
      <View style={styles.row}>
        {WEEKDAYS.map((w, i) => (
          <T key={i} variant="label" style={styles.weekday}>
            {w}
          </T>
        ))}
      </View>
      <View style={styles.grid}>
        {cells.map((d, i) => {
          if (!d) return <View key={i} style={styles.cell} />;
          const key = dayKey(month.year, month.month, d);
          const isMarked = marked?.has(key);
          const isSelected = selected === key;
          const future = !!maxDay && key > maxDay;
          return (
            <View key={i} style={styles.cell}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`${MONTHS[month.month]} ${d}${isMarked ? ', you went somewhere' : ''}`}
                accessibilityState={{ selected: isSelected, disabled: future || !onSelect }}
                disabled={future || !onSelect}
                onPress={() => onSelect?.(key)}
                style={[
                  styles.day,
                  { backgroundColor: isMarked ? Brand.orange : theme.background },
                  isSelected && { borderColor: Brand.navy, borderWidth: 2.5 },
                  future && { opacity: 0.35 },
                ]}>
                <T style={{ fontFamily: isMarked || isSelected ? Fonts.display : Fonts.body, color: isMarked ? Brand.navy : theme.text }}>
                  {d}
                </T>
              </Pressable>
            </View>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { borderWidth: 1.5, borderRadius: 14, padding: Spacing.two + 2, gap: Spacing.one },
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: Spacing.two, paddingBottom: Spacing.one },
  row: { flexDirection: 'row' },
  weekday: { width: `${100 / 7}%`, textAlign: 'center' },
  grid: { flexDirection: 'row', flexWrap: 'wrap' },
  cell: { width: `${100 / 7}%`, aspectRatio: 1, padding: 3 },
  day: { flex: 1, borderRadius: 10, alignItems: 'center', justifyContent: 'center', borderWidth: 0, borderColor: 'transparent' },
});
