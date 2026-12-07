import { useEffect, useMemo, useState } from 'react';
import { View } from 'react-native';

import { errorMessage } from '@/lib/format';
import { AdminPage } from '@/components/admin-page';
import { Button, Card, Chip, Field, PickerPill, T } from '@/components/ui';
import { Brand, Spacing } from '@/constants/theme';
import { useQuery } from '@/hooks/use-query';
import { getAdminGroups, groupPushAudience, pushAudience, sendGroupPush, sendPush, type PushTopic } from '@/lib/admin';
import { getShopProducts } from '@/lib/api';
import { INTERESTS } from '@/lib/interests';

type Topic = Exclude<PushTopic, 'all'>;
// Everyone: every member with any topic on. By topic: one topic (and, optionally, interests). Or a group.
type Mode = 'all' | 'topic' | 'group';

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
  const groups = useQuery(getAdminGroups);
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

  const send = async () => {
    if (sending) return;
    if (!confirm) return setConfirm(true);
    setConfirm(false);
    setSending(true);
    try {
      // Members of a group never falls back to a topic send (the button is off until a group is picked).
      if (mode === 'group' && !group) return;
      const r = group
        ? await sendGroupPush(group.id, title.trim(), body.trim(), { path: `/group/${group.slug}` })
        : await sendPush(sendTopic, title.trim(), body.trim(), interests, opensPath);
      setResult(`Sent to ${r.sent} phone${r.sent === 1 ? '' : 's'}.`);
      setTitle('');
      setBody('');
    } catch (e) {
      setResult(errorMessage(e));
    } finally {
      setSending(false);
    }
  };

  return (
    <AdminPage title="Send a push">
      <T variant="small">
        Goes to phones with the app and notifications on. Sends once: the button locks while it’s sending.
      </T>
      <Card style={{ gap: Spacing.three }}>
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
        {result ? <T color={Brand.blue}>{result}</T> : null}
      </Card>
    </AdminPage>
  );
}
