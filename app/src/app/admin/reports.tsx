import { useState } from 'react';
import { View } from 'react-native';

import { AdminPage } from '@/components/admin-page';
import { ReportView } from '@/components/report-view';
import { Button, Card, Chip, ChipRow, Field, LoadState, T } from '@/components/ui';
import { Brand, Spacing } from '@/constants/theme';
import { useQuery } from '@/hooks/use-query';
import { errorMessage } from '@/lib/format';
import { getBusinessReports, monthTitle, recentMonths, reportUrl, updateBusinessReports, type BusinessReport } from '@/lib/reports';
import { shareLink } from '@/lib/share';

const n = (x: number) => x.toLocaleString('en-US');

function summary(r: BusinessReport) {
  const m = r.metrics;
  return [
    r.with_app_stats && m.views ? `${n(m.views)} seen` : null,
    r.with_app_stats && m.taps ? `${n(m.taps)} taps` : null,
    m.saves ? `${n(m.saves)} saves` : null,
    m.plan_adds ? `${n(m.plan_adds)} in plans` : null,
    m.entrants ? `${n(m.entrants)} giveaway entrants` : null,
  ]
    .filter(Boolean)
    .join(' · ');
}

/** Every business's numbers for a month, each with a private link to send them. */
export default function AdminReports() {
  const months = recentMonths();
  const [month, setMonth] = useState(months[0]);
  const [search, setSearch] = useState('');
  const [open, setOpen] = useState<string>();
  const [notice, setNotice] = useState<string>();
  const [busy, setBusy] = useState(false);
  const q = useQuery(() => getBusinessReports(month), [month]);

  const reports = (q.data ?? []).filter((r) => !search.trim() || r.business.toLowerCase().includes(search.trim().toLowerCase()));
  const missingApp = q.data?.some((r) => !r.with_app_stats);

  const update = async () => {
    setBusy(true);
    setNotice(undefined);
    try {
      const r = await updateBusinessReports(month);
      const note = r.results.find((x) => x.note)?.note;
      setNotice(note ? `Updated, with a note: ${note}` : 'Updated with the latest numbers.');
      q.refresh();
    } catch (e) {
      setNotice(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <AdminPage title="Business reports" refreshing={q.refreshing} onRefresh={q.refresh}>
      <T variant="small">
        What Wichita Life did for each business: how often their events, deals, restaurant or sponsored post were seen and
        tapped, plus saves, plan adds and giveaway entries. Numbers update every morning. Send a business its link and it
        sees only its own report.
      </T>
      <ChipRow>
        {months.map((m) => (
          <Chip key={m} label={monthTitle(m)} active={m === month} onPress={() => setMonth(m)} />
        ))}
      </ChipRow>
      <View style={{ flexDirection: 'row', gap: Spacing.two, flexWrap: 'wrap' }}>
        <Button small tone="navy" label={busy ? 'Updating…' : 'Update numbers now'} disabled={busy} onPress={update} />
      </View>
      {notice ? <T variant="small">{notice}</T> : null}
      {missingApp ? (
        <T variant="small" color={Brand.redText}>
          Views and taps aren’t in some reports yet. They need the PostHog key on the business-reports function.
        </T>
      ) : null}
      <Field label="Find a business" value={search} onChangeText={setSearch} placeholder="Coffee Daze" />
      <LoadState loading={q.loading} error={q.error} empty={q.data && !reports.length ? 'No reports for this month yet.' : undefined} />
      {reports.slice(0, 200).map((r) => (
        <Card key={r.id} style={{ gap: Spacing.two }}>
          <T variant="cardTitle">{r.business}</T>
          <T variant="small">{summary(r) || 'Nothing yet this month'}</T>
          <View style={{ flexDirection: 'row', gap: Spacing.two, flexWrap: 'wrap' }}>
            <Button small tone="ghost" label={open === r.id ? 'Hide' : 'See report'} onPress={() => setOpen(open === r.id ? undefined : r.id)} />
            <Button
              small
              tone="red"
              label="Send link"
              onPress={async () => {
                const status = await shareLink(
                  reportUrl(r.share_code),
                  `Your Wichita Life report for ${monthTitle(r.month)}: how many people saw and tapped ${r.business} in the app.`,
                );
                if (status) setNotice(status);
              }}
            />
          </View>
          {open === r.id ? <ReportView metrics={r.metrics} withAppStats={r.with_app_stats} /> : null}
        </Card>
      ))}
      {reports.length > 200 ? <T variant="small">Showing the top 200. Search to find others.</T> : null}
    </AdminPage>
  );
}
