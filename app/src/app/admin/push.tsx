import { useEffect, useState } from 'react';
import { View } from 'react-native';

import { errorMessage } from '@/lib/format';
import { AdminPage } from '@/components/admin-page';
import { Button, Card, Chip, Field, T } from '@/components/ui';
import { Brand, Spacing } from '@/constants/theme';
import { useQuery } from '@/hooks/use-query';
import { getAdminGroups, groupPushAudience, pushAudience, sendGroupPush, sendPush, type PushTopic } from '@/lib/admin';
import { INTERESTS } from '@/lib/interests';

const TOPICS: { id: PushTopic; label: string; sub: string }[] = [
  {
    id: 'all',
    label: 'All',
    sub: 'Everyone with the app and notifications on (anyone who turned every topic off is left out). Use it sparingly, and use Giveaways & deals for promotions.',
  },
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
  const [topic, setTopic] = useState<PushTopic>('daily');
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [confirm, setConfirm] = useState(false);
  const [sending, setSending] = useState(false);
  const [result, setResult] = useState<string>();
  // Empty = everyone with the topic on; otherwise only members who picked one of these interests.
  const [audience, setAudience] = useState<string[]>([]);
  const [reach, setReach] = useState<number>();
  // Set = send to this Wichita Life group's members instead of a topic.
  const [groupId, setGroupId] = useState<string>();
  const groups = useQuery(getAdminGroups);
  const group = groups.data?.find((g) => g.id === groupId);

  useEffect(() => {
    let live = true;
    (groupId ? groupPushAudience(groupId) : pushAudience(topic, audience)).then(
      (n) => live && setReach(n),
      () => live && setReach(undefined),
    );
    return () => {
      live = false;
    };
  }, [topic, audience, groupId]);

  const send = async () => {
    if (sending) return;
    if (!confirm) return setConfirm(true);
    setConfirm(false);
    setSending(true);
    try {
      const r = group
        ? await sendGroupPush(group.id, title.trim(), body.trim(), { path: `/group/${group.slug}` })
        : await sendPush(topic, title.trim(), body.trim(), audience);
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
        Goes to everyone with the phone app who turned this topic on. Sends once: the button locks while it’s sending.
      </T>
      <Card style={{ gap: Spacing.three }}>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two }}>
          <Chip label="By topic" active={!groupId} onPress={() => setGroupId(undefined)} />
          <Chip
            label="Members of a group"
            active={!!groupId}
            onPress={() => setGroupId(groupId ?? groups.data?.find((g) => !g.pending)?.id)}
          />
        </View>
        {groupId ? (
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
              Everyone who joined {group?.name ?? 'the group'}. Tapping it opens the group’s page.{' '}
              {reach === undefined ? '' : `Reaches about ${reach} phone${reach === 1 ? '' : 's'}.`}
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
              {reach === undefined ? '' : `Reaches about ${reach} phone${reach === 1 ? '' : 's'}.`}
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
        <Button
          tone="red"
          label={sending ? 'Sending…' : confirm ? 'Tap again to send now' : 'Send'}
          disabled={sending || !title.trim() || !body.trim()}
          onPress={send}
        />
        {result ? <T color={Brand.blue}>{result}</T> : null}
      </Card>
    </AdminPage>
  );
}
