import { router } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { Switch, View } from 'react-native';

import { errorMessage, fromWichitaInput, relativeTime, startOfWichitaDay, toWichitaInput } from '@/lib/format';
import { AdminPage } from '@/components/admin-page';
import { Button, Card, Chip, Field, PickerPill, T } from '@/components/ui';
import { Brand, Spacing } from '@/constants/theme';
import { useQuery } from '@/hooks/use-query';
import { useTheme } from '@/hooks/use-theme';
import {
  deleteStaffPush,
  getAdminGroups,
  getStaffPushes,
  groupPushAudience,
  pushAudience,
  saveStaffPush,
  sendStaffPushNow,
  sendStaffPushTest,
  unscheduleStaffPush,
  type PushTopic,
  type StaffPush,
  type StaffPushInput,
} from '@/lib/admin';
import { getGuides, getShopProducts } from '@/lib/api';
import { INTERESTS } from '@/lib/interests';

type Topic = Exclude<PushTopic, 'all'>;
// Everyone: every member with any topic on. By topic: one topic (and, optionally, interests). Or a group.
type Mode = 'all' | 'topic' | 'group';
// The form, pushes scheduled for later, your saved drafts, or the pushes sent before (to reuse one).
type Panel = 'form' | 'scheduled' | 'drafts' | 'sent';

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

const DINNER_CLUB = 'https://wichitalife.dnnr.io/';
// Picking "A link" in When tapped, open.
const LINK = 'link';

const dayLabelFmt = new Intl.DateTimeFormat('en-US', { timeZone: 'America/Chicago', weekday: 'short', month: 'short', day: 'numeric' });
const whenFmt = new Intl.DateTimeFormat('en-US', {
  timeZone: 'America/Chicago',
  weekday: 'short',
  month: 'short',
  day: 'numeric',
  hour: 'numeric',
  minute: '2-digit',
});
/** "Fri, Dec 11, 11:00 AM" → "Fri, Dec 11 at 11:00 AM" (Wichita time). */
const whenLabel = (iso: string) => whenFmt.format(new Date(iso)).replace(/, (\d{1,2}:\d{2})/, ' at $1');

/** The next two weeks in Wichita, as "YYYY-MM-DD" with Today / Tomorrow / "Fri, Dec 11". */
function dayOptions() {
  const start = startOfWichitaDay().getTime();
  return Array.from({ length: 14 }, (_, i) => {
    // Noon, so a daylight-saving change never lands on the wrong day.
    const d = new Date(start + i * 86_400_000 + 12 * 3_600_000);
    return { id: toWichitaInput(d.toISOString()).slice(0, 10), label: i === 0 ? 'Today' : i === 1 ? 'Tomorrow' : dayLabelFmt.format(d) };
  });
}

/** At least a minute from now, so a scheduled push isn't already late. */
const isLater = (iso: string) => new Date(iso).getTime() > Date.now() + 60_000;

/** Every 15 minutes from 8:00 AM to 8:45 PM: nothing arrives between 9pm and 8am. */
const TIME_OPTIONS = Array.from({ length: 52 }, (_, i) => {
  const h = 8 + Math.floor(i / 4);
  const m = (i % 4) * 15;
  const id = `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
  return { id, label: `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}` };
});

export default function AdminPush() {
  const theme = useTheme();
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
  // The saved push being edited, if the form came from a draft or a scheduled one.
  const [draftId, setDraftId] = useState<string>();
  const [savingDraft, setSavingDraft] = useState(false);
  const [testing, setTesting] = useState(false);
  // The push being edited is a scheduled one (a test keeps it scheduled).
  const [editingScheduled, setEditingScheduled] = useState(false);
  const [note, setNote] = useState<string>();
  const [deleting, setDeleting] = useState<string>();
  const [allowReplies, setAllowReplies] = useState(false);
  // Send now, or schedule for a day and time (Wichita time).
  const [when, setWhen] = useState<'now' | 'later'>('now');
  const days = useMemo(() => dayOptions(), []);
  const [day, setDay] = useState(days[1].id);
  const [time, setTime] = useState('11:00');
  const groups = useQuery(getAdminGroups);
  const guides = useQuery(() => getGuides().catch(() => []));
  const pushes = useQuery(getStaffPushes);
  const group = mode === 'group' ? groups.data?.find((g) => g.id === groupId) : undefined;
  const sendTopic: PushTopic = mode === 'all' ? 'all' : topic;
  const interests = useMemo(() => (mode === 'topic' ? audience : []), [mode, audience]);

  // What a tap opens: an app screen, a group, a guide, the shop, a product (straight to its Shopify page), or
  // any link.
  const [opens, setOpens] = useState('app');
  const [linkMode, setLinkMode] = useState(false);
  const products = useQuery(() => getShopProducts().catch(() => []));
  const opensOptions = [
    { id: 'app', label: mode === 'group' ? 'The group’s page' : 'The app (Today)' },
    { id: '/events', label: '📅 Events tab' },
    { id: '/meet', label: '🤝 Meet tab: meetups, dinners, groups' },
    { id: DINNER_CLUB, label: '🍽️ Dinner Club sign-up (dnnr.io)' },
    { id: '/play', label: '🎁 Play tab: giveaway & games' },
    { id: '/explore', label: '🧭 Explore tab' },
    { id: '/map', label: '🗺️ Map' },
    { id: '/guides', label: '📚 Local guides' },
    { id: '/jobs', label: '💼 Jobs' },
    ...(groups.data ?? []).filter((g) => !g.pending).map((g) => ({ id: `/group/${g.slug}`, label: `👥 ${g.name}` })),
    ...(guides.data ?? []).map((g) => ({ id: `/guide/${g.slug}`, label: `📖 ${g.title}` })),
    { id: 'shop', label: '🛍️ The shop' },
    ...(products.data ?? []).map((p) => ({
      id: p.url,
      label: `🧩 ${p.title.replace(/\s+-\s+Custom Wichita Life Puzzle$/i, '')}`,
    })),
    { id: LINK, label: '🔗 A link (paste a web address)' },
  ];
  const knownOpens = opensOptions.some((o) => o.id === opens && o.id !== LINK);
  const showLink = linkMode || !knownOpens;
  const linkOk = !showLink || /^https?:\/\/[^\s/]+\.[^\s]+$/i.test(opens.trim()) || /^\/\S*$/.test(opens.trim());
  const opensLabel = (value: string) =>
    opensOptions.find((o) => o.id === value && o.id !== LINK)?.label.replace(/^\S+\s/, '') ?? value;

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
    reach?.key === reachKey ? `Reaches about ${reach.n} phone${reach.n === 1 ? '' : 's'} right now.` : '';

  const sendAt = when === 'later' ? fromWichitaInput(`${day} ${time}`) : null;

  /** What's in the form now, as saved with a draft, a scheduled push or a sent one. */
  const current = (): StaffPushInput => ({
    title: title.trim(),
    body: body.trim(),
    mode,
    topic: mode === 'topic' ? topic : null,
    interests: mode === 'topic' ? audience : [],
    group_id: mode === 'group' ? (groupId ?? null) : null,
    opens: opens.trim() || 'app',
    allow_replies: allowReplies,
  });

  /** Puts a draft or scheduled push (to keep editing it) or a past push (as a new copy) into the form. */
  const load = (p: StaffPush, asDraft: boolean) => {
    setMode(p.mode);
    if (p.topic) setTopic(p.topic);
    setAudience(p.interests ?? []);
    setGroupId(p.group_id ?? undefined);
    // Older pushes saved a product by its handle (it opened the app's shop page); now it's the Shopify link.
    const o = (p.opens || 'app').trim();
    setOpens(/^(app|shop)$|^\/|^https?:\/\//.test(o) ? o : `https://wichitalifeshop.myshopify.com/products/${encodeURIComponent(o)}`);
    setLinkMode(false);
    setAllowReplies(p.allow_replies);
    setTitle(p.title);
    setBody(p.body);
    setDraftId(asDraft ? p.id : undefined);
    const scheduled = asDraft && p.status === 'scheduled' && p.send_at;
    setWhen(scheduled ? 'later' : 'now');
    setEditingScheduled(Boolean(scheduled));
    if (scheduled) {
      const at = toWichitaInput(p.send_at!);
      setDay(at.slice(0, 10));
      setTime(at.slice(11, 16));
    }
    setConfirm(false);
    setResult(undefined);
    setNote(
      scheduled
        ? 'Editing a scheduled push. Tap Schedule to save your changes.'
        : asDraft
          ? 'Editing your draft. Save draft keeps your changes.'
          : 'Copied from a past push. Edit it, then send it, schedule it or save it as a draft.',
    );
    setPanel('form');
  };

  const clearForm = () => {
    setDraftId(undefined);
    setEditingScheduled(false);
    setTitle('');
    setBody('');
    setWhen('now');
    setConfirm(false);
  };

  const startNew = () => {
    clearForm();
    setResult(undefined);
    setNote(undefined);
  };

  const saveDraft = async () => {
    setSavingDraft(true);
    setNote(undefined);
    try {
      setDraftId(await saveStaffPush(current(), { id: draftId }));
      setWhen('now');
      setNote('Draft saved. Find it under Drafts.');
      pushes.refresh();
    } catch (e) {
      setNote(errorMessage(e));
    } finally {
      setSavingDraft(false);
    }
  };

  /**
   * Send a test to my phone: saves the form (as a draft, or keeps a scheduled push scheduled), then sends
   * exactly that push to your phone only. Members get nothing until you send it for real.
   */
  const sendTest = async () => {
    if (testing || (mode === 'group' && !group)) return;
    setTesting(true);
    setNote(undefined);
    setResult(undefined);
    setConfirm(false);
    try {
      const keepScheduled = editingScheduled && when === 'later' && sendAt && isLater(sendAt) ? sendAt : undefined;
      const id = await saveStaffPush(current(), { id: draftId, sendAt: keepScheduled });
      setDraftId(id);
      if (!keepScheduled) setEditingScheduled(false);
      const r = await sendStaffPushTest(id);
      setResult(
        r.sent
          ? `Test sent to your phone only. ${keepScheduled ? `It’s still scheduled for ${whenLabel(keepScheduled)}.` : 'It’s saved as a draft until you send it.'}`
          : 'Saved, but your phone didn’t get it. Make sure you’re signed in to the app on your phone with this account and notifications are on. It’s also in your 🔔 Notifications.',
      );
    } catch (e) {
      setResult(errorMessage(e));
    } finally {
      setTesting(false);
      pushes.refresh();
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

  const unschedule = async (id: string) => {
    try {
      await unscheduleStaffPush(id);
      pushes.refresh();
    } catch (e) {
      setNote(errorMessage(e));
    }
  };

  const send = async () => {
    if (sending) return;
    // Members of a group never falls back to a topic send (the button is off until a group is picked).
    if (mode === 'group' && !group) return;
    if (when === 'now' && !confirm) return setConfirm(true);
    setConfirm(false);
    setSending(true);
    setNote(undefined);
    setResult(undefined);
    try {
      if (when === 'later') {
        if (!sendAt || !isLater(sendAt)) throw new Error('Pick a time later than now.');
        await saveStaffPush(current(), { id: draftId, sendAt });
        setResult(`Scheduled for ${whenLabel(sendAt)}. It’s under Scheduled until then.`);
        clearForm();
      } else {
        // Saved first, so the push is kept (to reuse) and can only go out once.
        const id = await saveStaffPush(current(), { id: draftId });
        setDraftId(id);
        const r = await sendStaffPushNow(id);
        setResult(`Sent to ${r.sent} phone${r.sent === 1 ? '' : 's'}.`);
        clearForm();
      }
    } catch (e) {
      // A push that couldn't go out is back in Drafts with the reason; the form keeps it for another try.
      setResult(errorMessage(e));
    } finally {
      setSending(false);
      pushes.refresh();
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
  const scheduled = pushes.data?.scheduled ?? [];
  const sent = pushes.data?.sent ?? [];

  const pushCard = (p: StaffPush) => (
    <Card key={p.id} style={{ gap: Spacing.one }}>
      <T variant="cardTitle">{p.title || 'No title yet'}</T>
      {p.body ? <T variant="small">{p.body}</T> : null}
      <T variant="small">
        {audienceLabel(p)} ·{' '}
        {p.status === 'sent'
          ? `sent to ${p.sent_count ?? 0} phone${p.sent_count === 1 ? '' : 's'} ${p.sent_at ? relativeTime(p.sent_at) : ''}`
          : p.status === 'sending'
            ? 'sending now…'
            : p.status === 'scheduled' && p.send_at
              ? `sends ${whenLabel(p.send_at)}`
              : `saved ${relativeTime(p.updated_at)}`}
      </T>
      <T variant="small">
        Tap opens: {p.opens && p.opens !== 'app' ? opensLabel(p.opens) : p.mode === 'group' ? 'the group’s page' : 'the app'}
        {p.allow_replies ? ' · replies on' : ''}
      </T>
      {p.status === 'draft' && p.last_error ? (
        <T variant="small" color={Brand.redText}>
          Didn’t send: {p.last_error}
        </T>
      ) : null}
      {p.status === 'sent' && p.allow_replies ? (
        <T variant="small" color={Brand.blue}>
          💬 {p.replies ?? 0} repl{p.replies === 1 ? 'y' : 'ies'}
        </T>
      ) : null}
      {p.status === 'sending' ? null : (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two, marginTop: Spacing.one }}>
          {p.status === 'sent' ? (
            <Button small tone="navy" label="Reuse" onPress={() => load(p, false)} />
          ) : (
            <Button small tone="navy" label="Edit" onPress={() => load(p, true)} />
          )}
          {p.status === 'scheduled' ? (
            <Button small tone="ghost" label="Move to drafts" onPress={() => unschedule(p.id)} />
          ) : null}
          {p.status === 'sent' && p.replies ? (
            <Button small tone="ghost" label="See replies" onPress={() => router.push('/admin/feedback')} />
          ) : null}
          <Button small tone="ghost" label={deleting === p.id ? 'Tap again to delete' : 'Delete'} onPress={() => remove(p.id)} />
        </View>
      )}
    </Card>
  );

  return (
    <AdminPage title="Send a push" refreshing={pushes.refreshing} onRefresh={pushes.refresh}>
      <T variant="small">
        Goes to phones with the app and notifications on. Sends once: the button locks while it’s sending.
      </T>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two }}>
        <Chip label={draftId ? 'Editing' : 'New push'} active={panel === 'form'} onPress={() => setPanel('form')} />
        <Chip
          label={`Scheduled${scheduled.length ? ` (${scheduled.length})` : ''}`}
          active={panel === 'scheduled'}
          onPress={() => setPanel('scheduled')}
        />
        <Chip label={`Drafts${drafts.length ? ` (${drafts.length})` : ''}`} active={panel === 'drafts'} onPress={() => setPanel('drafts')} />
        <Chip label="Sent before" active={panel === 'sent'} onPress={() => setPanel('sent')} />
      </View>

      {panel === 'scheduled' ? (
        <View style={{ gap: Spacing.two }}>
          {scheduled.length ? null : <T variant="small">Nothing scheduled. Pick Schedule on a new push to send it later.</T>}
          {scheduled.map(pushCard)}
        </View>
      ) : panel === 'drafts' ? (
        <View style={{ gap: Spacing.two }}>
          {drafts.length ? null : <T variant="small">No drafts. Write a push and tap Save as draft to keep it for later.</T>}
          {drafts.map(pushCard)}
        </View>
      ) : panel === 'sent' ? (
        <View style={{ gap: Spacing.two }}>
          <T variant="small">Tap Reuse to copy one into the form, change what you like, and send or schedule it again.</T>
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
                Everyone who joined {group?.name ?? 'the group'}. {reachLine}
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

          <View style={{ gap: Spacing.one }}>
            <T variant="label">When tapped, open</T>
            <View style={{ flexDirection: 'row' }}>
              <PickerPill
                icon="👆"
                title="When tapped, open"
                value={showLink ? LINK : opens}
                options={opensOptions}
                onChange={(id) => {
                  setLinkMode(id === LINK);
                  setOpens(id === LINK ? '' : id);
                }}
              />
            </View>
            {showLink ? (
              <>
                <Field
                  label="Web address"
                  value={opens}
                  onChangeText={setOpens}
                  placeholder="https://…"
                  autoCapitalize="none"
                  autoCorrect={false}
                  keyboardType="url"
                />
                <T variant="small" color={linkOk ? undefined : Brand.redText}>
                  {linkOk
                    ? 'Links to app.wichitalifeict.com (an event, a guide) open right in the app. Other links open in a browser inside the app.'
                    : 'Paste the whole address, starting with https://'}
                </T>
              </>
            ) : null}
          </View>

          <View style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.two }}>
            <View style={{ flex: 1 }}>
              <T variant="cardTitle">💬 Let people reply</T>
              <T variant="small">
                Tapping it opens your message with a reply box{opens && opens !== 'app' ? ' and a button to where it points' : ''}.
                Replies come to Staff tools → Feedback. Only staff see them, and you can answer there.
              </T>
            </View>
            <Switch
              accessibilityLabel="Let people reply"
              value={allowReplies}
              onValueChange={setAllowReplies}
              trackColor={{ true: Brand.blue, false: theme.line }}
            />
          </View>

          <View style={{ gap: Spacing.one }}>
            <T variant="label">When</T>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two }}>
              <Chip label="Send now" active={when === 'now'} onPress={() => setWhen('now')} />
              <Chip label="Schedule" active={when === 'later'} onPress={() => setWhen('later')} />
            </View>
            {when === 'later' ? (
              <>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two }}>
                  <PickerPill icon="📅" title="Day" value={day} options={days} onChange={setDay} />
                  <PickerPill icon="🕘" title="Time (Wichita)" value={time} options={TIME_OPTIONS} onChange={setTime} />
                </View>
                <T variant="small">
                  Goes out within a minute of that time. Only 8am to 9pm, since members are promised nothing overnight.
                  Who gets it is counted when it goes out.
                </T>
              </>
            ) : null}
          </View>

          <Button
            tone={when === 'later' ? 'navy' : 'red'}
            label={
              sending
                ? when === 'later'
                  ? 'Scheduling…'
                  : 'Sending…'
                : when === 'later'
                  ? sendAt
                    ? `Schedule for ${whenLabel(sendAt)}`
                    : 'Schedule'
                  : confirm
                    ? 'Tap again to send now'
                    : 'Send now'
            }
            disabled={sending || !title.trim() || !body.trim() || (mode === 'group' && !group) || !linkOk}
            onPress={send}
          />
          <Button
            tone="navy"
            label={testing ? 'Sending the test…' : '📱 Send a test to my phone'}
            disabled={testing || sending || !title.trim() || !body.trim() || (mode === 'group' && !group) || !linkOk}
            onPress={sendTest}
          />
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two }}>
            <Button
              small
              tone="ghost"
              label={savingDraft ? 'Saving…' : draftId && when === 'now' ? 'Save draft' : 'Save as draft'}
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
