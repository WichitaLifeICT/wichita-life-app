import { useLocalSearchParams } from 'expo-router';
import { View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ReportView } from '@/components/report-view';
import { LoadState, Screen, Sticker, T } from '@/components/ui';
import { Brand, Spacing } from '@/constants/theme';
import { useQuery } from '@/hooks/use-query';
import { useTheme } from '@/hooks/use-theme';
import { getSharedReport, monthTitle } from '@/lib/reports';

/** A business's monthly report, opened from the private link staff send them. */
export default function ReportScreen() {
  const { code } = useLocalSearchParams<{ code: string }>();
  const theme = useTheme();
  const q = useQuery(() => getSharedReport(code), [code]);
  const r = q.data;

  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: theme.background }}>
      <Screen>
        <LoadState loading={q.loading} error={q.error} empty={q.data === null ? 'This report link isn’t working. Ask us for a new one.' : undefined} />
        {r ? (
          <View style={{ gap: Spacing.three }}>
            <Sticker color={Brand.orange} shadow={Brand.blue}>
              <T variant="label" color={Brand.navy}>
                Wichita Life · {monthTitle(r.month)}
              </T>
              <T variant="title" color={Brand.navy}>
                {r.business}
              </T>
              <T variant="small" color={Brand.navy}>
                What Wichita Life did for you this month
              </T>
            </Sticker>
            <ReportView metrics={r.metrics} withAppStats={r.with_app_stats} />
            <T variant="small">
              Updated{' '}
              {new Intl.DateTimeFormat('en-US', { timeZone: 'America/Chicago', month: 'short', day: 'numeric' }).format(new Date(r.updated_at))}.
              Questions, or want to reach more people? Reply to the email this link came in.
            </T>
          </View>
        ) : null}
      </Screen>
    </SafeAreaView>
  );
}
