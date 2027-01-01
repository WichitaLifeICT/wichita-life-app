import { router } from 'expo-router';
import { useState } from 'react';
import { Linking, View } from 'react-native';

import { AdminPage } from '@/components/admin-page';
import { Button, Card, Chip, ChipRow, Field, LoadState, T, Tag } from '@/components/ui';
import { Brand, Spacing } from '@/constants/theme';
import { useQuery } from '@/hooks/use-query';
import { CLAIM_ROLES, type ClaimStatus, getClaims, type ListingClaim, reviewClaim } from '@/lib/claims';
import { relativeTime } from '@/lib/format';

const TABS: { id: ClaimStatus | 'decided'; label: string }[] = [
  { id: 'pending', label: 'Waiting' },
  { id: 'decided', label: 'Decided' },
];

/**
 * Staff: business owners claiming their listing, or asking to add a business. Check they're with the business (call
 * the business's listed number, or look for a work email that matches its website), then approve or turn it down.
 * Approving a claim makes the listing ✓ Claimed with them as its owner. An "add" is approved once it's in the directory.
 */
export default function AdminClaims() {
  const [tab, setTab] = useState<ClaimStatus | 'decided'>('pending');
  const q = useQuery(() => getClaims(tab), [tab]);
  return (
    <AdminPage title="Listing claims" refreshing={q.refreshing} onRefresh={q.refresh}>
      <ChipRow>
        {TABS.map((t) => (
          <Chip key={t.id} label={t.label} active={tab === t.id} onPress={() => setTab(t.id)} />
        ))}
      </ChipRow>
      <T variant="small">
        Before approving, make sure they’re really with the business: call the number on its listing, or check that their
        email matches the business’s website. To add a business, send the details to Claude, then approve it here.
      </T>
      <LoadState
        loading={q.loading}
        error={q.error}
        empty={q.data && !q.data.length ? (tab === 'pending' ? 'No claims waiting.' : 'Nothing decided yet.') : undefined}
      />
      {q.data?.map((c) => (
        <ClaimCard key={c.id} c={c} onDone={q.refresh} />
      ))}
    </AdminPage>
  );
}

function ClaimCard({ c, onDone }: { c: ListingClaim; onDone: () => void }) {
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const role = CLAIM_ROLES.find((r) => r.id === c.role)?.label ?? c.role;

  const decide = async (approve: boolean) => {
    setBusy(true);
    setError(undefined);
    try {
      await reviewClaim(c.id, approve, note);
      onDone();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'That didn’t save.');
      setBusy(false);
    }
  };

  return (
    <Card style={{ gap: Spacing.one }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.two, flexWrap: 'wrap' }}>
        <Tag label={c.kind === 'claim' ? 'Claim' : 'Add a business'} tone={c.kind === 'claim' ? 'blue' : 'orange'} />
        {c.status !== 'pending' ? <Tag label={c.status === 'approved' ? 'Approved' : 'Turned down'} tone={c.status === 'approved' ? 'green' : 'orange'} /> : null}
        <T variant="small">{relativeTime(c.created_at)}</T>
      </View>
      {c.kind === 'claim' && c.place ? (
        <T
          variant="cardTitle"
          color={Brand.redText}
          onPress={() => router.push({ pathname: '/biz/[slug]', params: { slug: c.place!.slug } })}>
          {c.place.name} ›
        </T>
      ) : (
        <T variant="cardTitle">{c.business_name}</T>
      )}
      {c.kind === 'claim' && c.all_locations ? <T variant="small">All locations</T> : null}
      {c.kind === 'add' ? (
        <T variant="small">{[c.business_kind, c.address, c.website].filter(Boolean).join(' · ') || 'No details'}</T>
      ) : c.place?.address ? (
        <T variant="small">{c.place.address}</T>
      ) : null}
      <T>
        {c.contact_name} · {role}
      </T>
      {c.phone ? (
        <T color={Brand.redText} onPress={() => Linking.openURL(`tel:${c.phone!.replace(/[^\d+]/g, '')}`)}>
          📞 {c.phone}
        </T>
      ) : null}
      {c.email ? (
        <T color={Brand.redText} onPress={() => Linking.openURL(`mailto:${c.email}`)}>
          ✉️ {c.email}
        </T>
      ) : null}
      {c.note ? <T>“{c.note}”</T> : null}
      {c.staff_note ? <T variant="small">Staff note: {c.staff_note}</T> : null}
      {c.status === 'pending' ? (
        <>
          <Field label="Note (optional, they see it if turned down)" value={note} onChangeText={setNote} placeholder="Called the shop, confirmed" />
          {error ? <T color={Brand.redText}>{error}</T> : null}
          <View style={{ flexDirection: 'row', gap: Spacing.two, flexWrap: 'wrap' }}>
            <Button small label={c.kind === 'claim' ? 'Approve claim' : 'It’s added'} disabled={busy} onPress={() => decide(true)} />
            <Button small tone="ghost" label="Turn down" disabled={busy} onPress={() => decide(false)} />
          </View>
        </>
      ) : null}
    </Card>
  );
}
