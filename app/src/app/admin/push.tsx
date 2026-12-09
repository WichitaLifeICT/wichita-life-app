import { useEffect, useMemo, useState } from 'react';
import { View } from 'react-native';

import { errorMessage, relativeTime } from '@/lib/format';
import { AdminPage } from '@/components/admin-page';
import { Button, Card, Chip, Field, PickerPill, T } from '@/components/ui';
import { Brand, Spacing } from '@/constants/theme';
import { useQuery } from '@/hooks/use-query';
import {
  deleteStaffPush,
  getAdminGroups,
  getStaffPushes,
  groupPushAudience,
  pushAudience,
  recordStaffPushSent,
  saveStaffPushDraft,
  sendGroupPush,
  sendPush,
  type PushTopic,
  type StaffPush,
  type StaffPushInput,
} from '@/lib/admin';
import { getShopProducts } from '@/lib/api';
import { INTERESTS } from '@/lib/interests';

type Topic = Exclude<PushTopic, 'all'>;
// Everyone: every member with any topic on. By topic: one topic (and, optionally, interests). Or a group.
type Mode = 'all' | 'topic' | 'group';
// The form, your saved drafts, or the pushes sent before (to reuse one).
type Panel = 'form' | 'drafts' | 'sent';

const TOPICS: { id: Topic; label: string; sub: string }[] = [
  { id: 'daily', label: 'Today in Wichita', sub: 'Members who opted in to the 8am push' },
  { id: 'weekend', label: 'Your weekend', sub: 'Members with the Thursday weekend push on' },
  {
    id: 'giveaways',
    label: 'Giveaways & deals',
    sub: 'For anything you’re promoting: giveaways, winners, partner deals. Only members who opted in. One a week (Monday to Sunday).',
  },
  { id: 'breaking', label: 'Big local news', sub: 'Rare: weather, major news. Never promotions.' },
];

export default function AdminPush() {
  const [panel, setPanel] = useState<Panel>('form');
  const [mode, setMode] = useState<Mode>('all');
  const [topic, setTopic] = useState<Topic>('daily');
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [confirm, setConfirm] = useState(false);
  const [sending, setSending] = useState(false);
  const [result, setResult] = useState<string>();
  // Empty = everyone with the topic on; otherwise only members who picked one of these interests.
  const [audience, setAudience] = useState<string[]>([]);
  // The Wichita Life group to send to (Members of a group).
  const [groupId, setGroupId] = useState<string>();
  // The draft being edited, if the form came from one (Save draft updates it; sending turns it into a sent push).
  const [draftId, setDraftId] = useState<string>();
  const [savingDraft, setSavingDraft] = useState(false);
  const [note, setNote] = useState<string>();
  const [deleting, setDeleting] = useState<string>();
  const groups = useQuery(getAdminGroups);
  const pushes = useQuery(getStaffPushes);
  const group = mode === 'group' ? groups.data?.find((g) => g.id === groupId) : undefined;
  const sendTopic: PushTopic = mode === 'all' ? 'all' : topic;
  const interests = useMemo(() => (mode === 'topic' ? audience : []), [mode, audience]);

  // What a tap opens: the app, the shop, or one product (by its handle). A group push opens the group.
  const [opens, setOpens] = useState('app');
  const products = useQuery(() => getShopProducts().catch(() => []));
  const opensOptions = [
    { id: 'app', label: 'The app' },
    { id: 'shop', label: 'The shop' },
    ...(products.data ?? []).map((p) => ({ id: p.handle, label: p.title.replace(/\s+-\s+Custom Wichita Life Puzzle$/i, '') })),
  ];
  const opensPath =
    opens === 'app' ? undefined : opens === 'shop' ? '/shop?from=push' : `/shop?product=${encodeURIComponent(opens)}&from=push`;

  // How many phones the current choice reaches, kept with what it was counted for so an old count never shows.
  const reachKey = mode === 'group' ? `group:${groupId ?? ''}` : `${sendTopic}:${interests.join(',')}`;
  const [reach, setReach] = useState<{ key: string; n: number }>();
  useEffect(() => {
    if (mode === 'group' && !groupId) return;
    let live = true;
    (mode === 'group' && groupId ? groupPushAudience(groupId) : pushAudience(sendTopic, interests)).then(
      (n) => live && setReach({ key: reachKey, n }),
      () => {},
    );
    return () => {
      live = false;
    };
  }, [mode, sendTopic, interests, groupId, reachKey]);
  const reachLine =
    reach?.key === reachKey ? `Reaches about ${reach.n} phone${reach.n === 1 ? '' : 's'}.` : '';

  /** What's in the form now, as saved with a draft or a sent push. */
  const current = (): StaffPushInput => ({
    title: title.trim(),
    body: body.trim(),
    mode,
    topic: mode === 'topic' ? topic : null,
    interests: mode === 'topic' ? audience : [],
    group_id: mode === 'group' ? (groupId ?? null) : null,
    opens: mode === 'group' ? 'app' : opens,
  });

  /** Puts a draft (to keep editing it) or a past push (as a new copy) into the form. */
  const load = (p: StaffPush, asDraft: boolean) => {
    setMode(p.mode);
    if (p.topic) setTopic(p.topic);
    setAudience(p.interests ?? []);
    setGroupId(p.group_id ?? undefined);
    setOpens(p.opens || 'app');
    setTitle(p.title);
    setBody(p.body);
    setDraftId(asDraft ? p.id : undefined);
    setConfirm(false);
    setResult(undefined);
    setNote(asDraft ? 'Editing your draft. Save draft keeps your changes.' : 'Copied from a past push. Edit it, then send it or save it as a draft.');
    setPanel('form');
  };

  const startNew = () => {
    setDraftId(undefined);
    setTitle('');
    setBody('');
    setConfirm(false);
    setResult(undefined);
    setNote(undefined);
  };

  const saveDraft = async () => {
    setSavingDraft(true);
    setNote(undefined);
    try {
      setDraftId(await saveStaffPushDraft(current(), draftId));
      setNote('Draft saved. Find it under Drafts.');
      pushes.refresh();
    } catch (e) {
      setNote(errorMessage(e));
    } finally {
      setSavingDraft(false);
    }
  };

  const remove = async (id: string) => {
    if (deleting !== id) return setDeleting(id);
    setDeleting(undefined);
    try {
      await deleteStaffPush(id);
      if (draftId === id) setDraftId(undefined);
      pushes.refresh();
    } catch (e) {
      setNote(errorMessage(e));
    }
  };

  const send = async () => {
    if (sending) return;
    if (!confirm) return setConfirm(true);
    setConfirm(false);
    setSending(true);
    setNote(undefined);
    try {
      // Members of a group never falls back to a topic send (the button is off until a group is picked).
      if (mode === 'group' && !group) return;
      const what = current();
      const r = group
        ? await sendGroupPush(group.id, what.title, what.body, { path: `/group/${group.slug}` })
        : await sendPush(sendTopic, what.title, what.body, interests, opensPath);
      setResult(`Sent to ${r.sent} phone${r.sent === 1 ? '' : 's'}.`);
      // Kept so it can be reused later; a failure here doesn't undo the send.
      recordStaffPushSent(what, r.sent, draftId).then(pushes.refresh, () => {});
      setDraftId(undefined);
      setTitle('');
      setBody('');
    } catch (e) {
      setResult(errorMessage(e));
    } finally {
      setSending(false);
    }
  };

  /** "Everyone", "Giveaways & deals · Food & drink" or the group's name. */
  const audienceLabel = (p: StaffPush) => {
    if (p.mode === 'all') return 'Everyone';
    if (p.mode === 'group') return groups.data?.find((g) => g.id === p.group_id)?.name ?? 'A group';
    const names = (p.interests ?? []).map((id) => INTERESTS.find((i) => i.id === id)?.label ?? id);
    return [TOPICS.find((t) => t.id === p.topic)?.label ?? 'By topic', ...names].join(' · ');
  };

  const drafts = pushes.data?.drafts ?? [];
  const sent = pushes.data?.sent ?? [];

  const pushCard = (p: StaffPush) => (
    <Card key={p.id} style={{ gap: Spacing.one }}>
      <T variant="cardTitle">{p.title || 'No title yet'}</T>
      {p.body ? <T variant="small">{p.body}</T> : null}
      <T variant="small">
        {audienceLabel(p)} ·{' '}
        {p.status === 'sent'
          ? `sent to ${p.sent_count ?? 0} phone${p.sent_count === 1 ? '' : 's'} ${p.sent_at ? relativeTime(p.sent_at) : ''}`
          : `saved ${relativeTime(p.updated_at)}`}
      </T>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two, marginTop: Spacing.one }}>
        {p.status === 'sent' ? (
          <Button small tone="navy" label="Reuse" onPress={() => load(p, false)} />
        ) : (
          <Button small tone="navy" label="Edit" onPress={() => load(p, true)} />
        )}
        <Button small tone="ghost" label={deleting === p.id ? 'Tap again to delete' : 'Delete'} onPress={() => remove(p.id)} />
      </View>
    </Card>
  );

  return (
    <AdminPage title="Send a push" refreshing={pushes.refreshing} onRefresh={pushes.refresh}>
      <T variant="small">
        Goes to phones with the app and notifications on. Sends once: the button locks while it’s sending.
      </T>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two }}>
        <Chip label={draftId ? 'Editing draft' : 'New push'} active={panel === 'form'} onPress={() => setPanel('form')} />
        <Chip label={`Drafts${drafts.length ? ` (${drafts.length})` : ''}`} active={panel === 'drafts'} onPress={() => setPanel('drafts')} />
        <Chip label="Sent before" active={panel === 'sent'} onPress={() => setPanel('sent')} />
      </View>

      {panel === 'drafts' ? (
        <View style={{ gap: Spacing.two }}>
          {drafts.length ? null : <T variant="small">No drafts. Write a push and tap Save draft to keep it for later.</T>}
          {drafts.map(pushCard)}
        </View>
      ) : panel === 'sent' ? (
        <View style={{ gap: Spacing.two }}>
          <T variant="small">Tap Reuse to copy one into the form, change what you like, and send it again.</T>
          {sent.length ? null : <T variant="small">Pushes you send from here show up in this list.</T>}
          {sent.map(pushCard)}
        </View>
      ) : (
        <Card style={{ gap: Spacing.three }}>
          {note ? <T variant="small" color={Brand.blue}>{note}</T> : null}
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two }}>
            <Chip label="Everyone" active={mode === 'all'} onPress={() => setMode('all')} />
            <Chip label="By topic" active={mode === 'topic'} onPress={() => setMode('topic')} />
            <Chip
              label="Members of a group"
              active={mode === 'group'}
              onPress={() => {
                setMode('group');
                setGroupId((id) => id ?? groups.data?.find((g) => !g.pending)?.id);
              }}
            />
          </View>
          {mode === 'all' ? (
            <T variant="small">
              Everyone with the app (anyone who turned every notification topic off is left out). Use it sparingly, and use
              Giveaways & deals under By topic for promotions. {reachLine}
            </T>
          ) : mode === 'group' ? (
            <>
              <T variant="label">Which group</T>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two }}>
                {groups.data
                  ?.filter((g) => !g.pending)
                  .map((g) => (
                    <Chip key={g.id} label={g.name} active={groupId === g.id} onPress={() => setGroupId(g.id)} />
                  ))}
              </View>
              <T variant="small">
                Everyone who joined {group?.name ?? 'the group'}. Tapping it opens the group’s page. {reachLine}
              </T>
            </>
          ) : (
            <>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two }}>
                {TOPICS.map((t) => (
                  <Chip key={t.id} label={t.label} active={topic === t.id} onPress={() => setTopic(t.id)} />
                ))}
              </View>
              <T variant="small">{TOPICS.find((t) => t.id === topic)?.sub}</T>
              <T variant="label">Who gets it</T>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two }}>
                <Chip label="Everyone" active={!audience.length} onPress={() => setAudience([])} />
                {INTERESTS.map((i) => (
                  <Chip
                    key={i.id}
                    label={i.label}
                    active={audience.includes(i.id)}
                    onPress={() => setAudience((a) => (a.includes(i.id) ? a.filter((x) => x !== i.id) : [...a, i.id]))}
                  />
                ))}
              </View>
              <T variant="small">
                {audience.length ? 'Only members who picked one of these interests. ' : ''}
                {reachLine}
              </T>
            </>
          )}
          <Field label="Title" value={title} onChangeText={setTitle} maxLength={60} placeholder="Weekend guide is here" />
          <Field
            label="Message"
            value={body}
            onChangeText={setBody}
            maxLength={180}
            multiline
            placeholder="Rocky Horror, Halloween Nights and 20 more things to do."
            style={{ minHeight: 70, textAlignVertical: 'top' }}
          />
          {mode !== 'group' ? (
            <View style={{ gap: Spacing.one }}>
              <T variant="label">When tapped, open</T>
              <View style={{ flexDirection: 'row' }}>
                <PickerPill icon="👆" title="When tapped, open" value={opens} options={opensOptions} onChange={setOpens} />
              </View>
              {opens !== 'app' ? (
                <T variant="small">Opens the Wichita Life shop{opens === 'shop' ? '' : ' on that product'} in the app.</T>
              ) : null}
            </View>
          ) : null}
          <Button
            tone="red"
            label={sending ? 'Sending…' : confirm ? 'Tap again to send now' : 'Send'}
            disabled={sending || !title.trim() || !body.trim() || (mode === 'group' && !group)}
            onPress={send}
          />
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two }}>
            <Button
              small
              tone="ghost"
              label={savingDraft ? 'Saving…' : draftId ? 'Save draft' : 'Save as draft'}
              disabled={savingDraft || (!title.trim() && !body.trim())}
              onPress={saveDraft}
            />
            {draftId || title || body ? <Button small tone="ghost" label="Start over" onPress={startNew} /> : null}
          </View>
          {result ? <T color={Brand.blue}>{result}</T> : null}
        </Card>
      )}
    </AdminPage>
  );
}
