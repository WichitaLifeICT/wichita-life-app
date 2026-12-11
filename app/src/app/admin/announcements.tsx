import { useState } from 'react';
import { View } from 'react-native';

import { AdminPage } from '@/components/admin-page';
import { Button, Card, Chip, ChipRow, Field, LoadState, SectionHeader, T, Tag } from '@/components/ui';
import { Brand, Spacing } from '@/constants/theme';
import { useQuery } from '@/hooks/use-query';
import { deleteAnnouncement, getAdminAnnouncements, saveAnnouncement, type AdminAnnouncement } from '@/lib/admin';
import { errorMessage, fromWichitaInput, shortDay, toWichitaInput } from '@/lib/format';

/** App pages the button can open, besides any https:// link. */
const PAGES: { label: string; path: string }[] = [
  { label: 'Giveaway & games', path: '/play' },
  { label: 'Seneca Street Liquor', path: '/game/seneca' },
  { label: 'Troll Patrol', path: '/game/troll' },
  { label: 'Events', path: '/events' },
  { label: 'Explore', path: '/explore' },
  { label: 'Meet', path: '/meet' },
  { label: 'My plans', path: '/plans' },
  { label: 'Friends', path: '/friends' },
  { label: 'Pinball', path: '/air-pinball' },
  { label: 'Mini golf', path: '/mini-golf' },
];

type Form = {
  id?: string;
  headline: string;
  body: string;
  cta_label: string;
  cta_url: string;
  starts: string;
  ends: string;
  onPlay: boolean;
};

const blank = (): Form => {
  const now = new Date();
  return {
    headline: '',
    body: '',
    cta_label: '',
    cta_url: '',
    starts: toWichitaInput(now.toISOString()),
    ends: toWichitaInput(new Date(now.getTime() + 7 * 86_400_000).toISOString()),
    onPlay: false,
  };
};

const formFrom = (a: AdminAnnouncement): Form => ({
  id: a.id,
  headline: a.headline,
  body: a.body ?? '',
  cta_label: a.cta_label ?? '',
  cta_url: a.cta_url ?? '',
  starts: toWichitaInput(a.starts_at),
  ends: toWichitaInput(a.ends_at),
  onPlay: a.on_play,
});

/** The box at the top of Today. Nothing shows there unless one of these is live. */
export default function AdminAnnouncements() {
  const q = useQuery(async () => ({ items: await getAdminAnnouncements(), now: Date.now() }));
  const [form, setForm] = useState<Form>();
  const [confirmDelete, setConfirmDelete] = useState<string>();
  const [error, setError] = useState<string>();
  const set = (k: keyof Omit<Form, 'id' | 'onPlay'>) => (v: string) => setForm((f) => (f ? { ...f, [k]: v } : f));

  const save = async () => {
    if (!form) return;
    const starts_at = fromWichitaInput(form.starts);
    const ends_at = fromWichitaInput(form.ends);
    if (!starts_at || !ends_at) return setError('Dates look like 2026-12-02 06:00');
    if (ends_at <= starts_at) return setError('It has to end after it starts');
    const url = form.cta_url.trim();
    if (url && !/^(https:\/\/|\/)/.test(url)) return setError('The link should start with https:// or be an app page like /play');
    if (form.cta_label.trim() && !url) return setError('Add a link for the button, or leave the button label empty');
    setError(undefined);
    try {
      await saveAnnouncement(
        {
          headline: form.headline.trim(),
          body: form.body.trim() || null,
          cta_label: url ? form.cta_label.trim() || null : null,
          cta_url: url || null,
          starts_at,
          ends_at,
          on_play: form.onPlay,
        },
        form.id,
      );
      setForm(undefined);
      q.refresh();
    } catch (e) {
      setError(errorMessage(e));
    }
  };

  const remove = (a: AdminAnnouncement) => {
    if (confirmDelete !== a.id) return setConfirmDelete(a.id);
    deleteAnnouncement(a.id).then(q.refresh, (e: Error) => setError(e.message));
  };

  // Ends the announcement now, so it leaves Today right away but stays in the list.
  const endNow = (a: AdminAnnouncement) =>
    saveAnnouncement(
      {
        headline: a.headline,
        body: a.body,
        cta_label: a.cta_label,
        cta_url: a.cta_url,
        starts_at: a.starts_at,
        ends_at: new Date().toISOString(),
        on_play: a.on_play,
      },
      a.id,
    ).then(q.refresh, (e: Error) => setError(e.message));

  const status = (a: AdminAnnouncement, now: number) =>
    Date.parse(a.ends_at) <= now ? 'ended' : Date.parse(a.starts_at) > now ? 'scheduled' : 'live';

  return (
    <AdminPage title="Announcements" refreshing={q.refreshing} onRefresh={q.refresh}>
      <T variant="small">
        A message at the top of Today for everyone, between the dates you pick (and at the top of Play too, if you
        turn that on). When none is live, there’s no box. If two overlap, the newest one shows. Members can close it
        with ✕, and a new announcement shows again.
      </T>
      {error ? <T color={Brand.redText}>{error}</T> : null}

      {form ? (
        <Card style={{ gap: Spacing.three }}>
          <T variant="cardTitle">{form.id ? 'Edit announcement' : 'New announcement'}</T>
          <Field
            label="Headline"
            value={form.headline}
            onChangeText={set('headline')}
            placeholder="Welcome to Wichita Life!"
            maxLength={90}
          />
          <Field
            label="Message (optional)"
            value={form.body}
            onChangeText={set('body')}
            placeholder="This week's giveaway is a $20 Coffee Daze gift card."
            maxLength={300}
            multiline
            style={{ minHeight: 70, textAlignVertical: 'top' }}
          />
          <Field label="Button label (optional)" value={form.cta_label} onChangeText={set('cta_label')} placeholder="Enter the giveaway" maxLength={30} />
          <Field
            label="Button link (optional)"
            value={form.cta_url}
            onChangeText={set('cta_url')}
            placeholder="https://… or pick a page below"
            autoCapitalize="none"
            keyboardType="url"
          />
          <ChipRow>
            {PAGES.map((p) => (
              <Chip key={p.path} label={p.label} active={form.cta_url === p.path} onPress={() => set('cta_url')(p.path)} />
            ))}
          </ChipRow>
          <Field label="Starts (Wichita time)" value={form.starts} onChangeText={set('starts')} />
          <Field label="Ends (Wichita time)" value={form.ends} onChangeText={set('ends')} />
          <ChipRow>
            <Chip label="Today only" active={!form.onPlay} onPress={() => setForm((f) => (f ? { ...f, onPlay: false } : f))} />
            <Chip label="Today + top of Play" active={form.onPlay} onPress={() => setForm((f) => (f ? { ...f, onPlay: true } : f))} />
          </ChipRow>
          <T variant="small">Taps on the button are counted in PostHog (announcement_clicked).</T>
          <View style={{ flexDirection: 'row', gap: Spacing.two }}>
            <Button tone="red" label="Save" disabled={!form.headline.trim()} onPress={save} />
            <Button tone="ghost" label="Cancel" onPress={() => setForm(undefined)} />
          </View>
        </Card>
      ) : (
        <Button tone="red" label="+ New announcement" onPress={() => setForm(blank())} />
      )}

      <LoadState
        loading={q.loading}
        error={q.error}
        empty={q.data && !q.data.items.length ? 'No announcements yet. Today shows no box until you add one.' : undefined}
      />

      <View style={{ gap: Spacing.two + 2 }}>
        {q.data?.items.length ? <SectionHeader title="Announcements" /> : null}
        {q.data?.items.map((a) => {
          const st = status(a, q.data!.now);
          return (
            <Card key={a.id} style={{ gap: Spacing.two }}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: Spacing.two }}>
                <T variant="small" style={{ flex: 1 }}>
                  {shortDay(a.starts_at)} – {shortDay(a.ends_at)}
                </T>
                {a.on_play ? <Tag label="also on Play" tone="blue" /> : null}
                <Tag label={st} tone={st === 'live' ? 'green' : st === 'scheduled' ? 'blue' : 'orange'} />
              </View>
              <T variant="cardTitle">{a.headline}</T>
              {a.body ? <T variant="small">{a.body}</T> : null}
              {a.cta_url ? (
                <T variant="small">
                  {a.cta_label || 'Learn more'} → {a.cta_url}
                </T>
              ) : null}
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two }}>
                <Button small tone="ghost" label="Edit" onPress={() => setForm(formFrom(a))} />
                {st === 'live' ? <Button small tone="ghost" label="End now" onPress={() => endNow(a)} /> : null}
                <Button
                  small
                  tone="ghost"
                  label={confirmDelete === a.id ? 'Tap again to delete' : 'Delete'}
                  onPress={() => remove(a)}
                />
              </View>
            </Card>
          );
        })}
      </View>
    </AdminPage>
  );
}
