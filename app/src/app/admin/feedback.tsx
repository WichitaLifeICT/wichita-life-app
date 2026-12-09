import { useState } from 'react';
import { View } from 'react-native';

import { AdminPage } from '@/components/admin-page';
import { LinkedText } from '@/components/linked-text';
import { Button, Card, Chip, ChipRow, Field, LoadState, T, Tag } from '@/components/ui';
import { Brand, Spacing } from '@/constants/theme';
import { useQuery } from '@/hooks/use-query';
import { addFeedbackReply, getFeedback, setFeedbackStatus, type FeedbackItem, type FeedbackStatus } from '@/lib/admin';
import { relativeTime } from '@/lib/format';
import { openLink } from '@/lib/links';

const TABS: { id: FeedbackStatus | 'all'; label: string }[] = [
  { id: 'new', label: 'New' },
  { id: 'read', label: 'Read' },
  { id: 'done', label: 'Done' },
  { id: 'all', label: 'All' },
];

/** The reply email starts with room to write, then their message quoted ("On Dec 6, Ana L. wrote: > …"). */
function replyLink(f: FeedbackItem) {
  const day = new Date(f.created_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'America/Chicago' });
  const body = ['', '', `On ${day}, ${f.sender_name} wrote:`, ...f.message.split(/\r?\n/).map((line) => `> ${line}`)].join('\r\n');
  const subject = f.kind === 'spotlight' ? 'Your Wichita Life Spotlight nomination' : 'Your Wichita Life feedback';
  return `mailto:${f.reply_email}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}

const KIND: Record<FeedbackItem['kind'], { label: string; tone: 'orange' | 'green' | 'blue' }> = {
  idea: { label: 'Idea', tone: 'blue' },
  bug: { label: 'Broken', tone: 'orange' },
  love: { label: 'Love', tone: 'green' },
  other: { label: 'Other', tone: 'blue' },
  spotlight: { label: 'Spotlight nomination', tone: 'orange' },
  push_reply: { label: 'Reply to a push', tone: 'green' },
};

export default function AdminFeedback() {
  const [tab, setTab] = useState<FeedbackStatus | 'all'>('new');
  const [error, setError] = useState<string>();
  const q = useQuery(() => getFeedback(tab), [tab]);

  const move = (id: string, status: FeedbackStatus) => {
    setError(undefined);
    setFeedbackStatus(id, status).then(q.refresh, (e: Error) => setError(e.message));
  };

  return (
    <AdminPage title="Feedback" refreshing={q.refreshing} onRefresh={q.refresh}>
      <ChipRow>
        {TABS.map((t) => (
          <Chip key={t.id} label={t.label} active={tab === t.id} onPress={() => setTab(t.id)} />
        ))}
      </ChipRow>
      {error ? <T color={Brand.redText}>{error}</T> : null}
      <LoadState
        loading={q.loading}
        error={q.error}
        empty={q.data && !q.data.length ? (tab === 'new' ? 'No new feedback. Nice.' : 'Nothing here.') : undefined}
      />
      {q.data?.map((f) => (
        <FeedbackCard key={f.id} f={f} onMove={move} onReplied={q.refresh} />
      ))}
    </AdminPage>
  );
}

function FeedbackCard({
  f,
  onMove,
  onReplied,
}: {
  f: FeedbackItem;
  onMove: (id: string, status: FeedbackStatus) => void;
  onReplied: () => void;
}) {
  const [reply, setReply] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string>();

  const send = async () => {
    setSending(true);
    setError(undefined);
    try {
      await addFeedbackReply(f.id, reply);
      setReply('');
      onReplied();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSending(false);
    }
  };

  return (
    <Card style={{ gap: Spacing.two }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.two, flexWrap: 'wrap' }}>
        <Tag label={KIND[f.kind].label} tone={KIND[f.kind].tone} />
        <T variant="small" selectable>
          {f.sender_name} · {relativeTime(f.created_at)}
          {f.screen ? (f.kind === 'push_reply' ? ` · re: “${f.screen}”` : ` · from ${f.screen}`) : ''}
          {f.platform ? ` · ${f.platform}` : ''}
        </T>
      </View>
      {/* Press and hold to copy (selectable text works without a new app build). */}
      <LinkedText selectable>{f.message}</LinkedText>
      {f.reply_email ? (
        <T variant="small" selectable>
          {f.reply_email}
        </T>
      ) : null}
      {f.replies.map((r) => (
        <View
          key={r.id}
          style={{ backgroundColor: Brand.skyBlue, borderRadius: 12, padding: Spacing.two + 2, gap: 4, marginLeft: Spacing.three }}>
          <T variant="small" color={Brand.navy}>
            You replied in the app · {relativeTime(r.created_at)}
          </T>
          <LinkedText selectable color={Brand.navy}>
            {r.body}
          </LinkedText>
        </View>
      ))}
      {f.can_reply ? (
        <View style={{ gap: Spacing.one }}>
          <Field
            label="Reply in the app"
            value={reply}
            onChangeText={setReply}
            placeholder="Thanks for the note! …"
            multiline
            maxLength={2000}
            style={{ minHeight: 80, textAlignVertical: 'top' }}
          />
          <T variant="small">They get a notification, and your reply shows under Account → Your feedback & replies.</T>
          {error ? (
            <T variant="small" color={Brand.redText}>
              {error}
            </T>
          ) : null}
        </View>
      ) : null}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two }}>
        {f.can_reply ? (
          <Button
            small
            tone="red"
            label={sending ? 'Sending…' : 'Send reply'}
            disabled={sending || !reply.trim()}
            onPress={send}
          />
        ) : null}
        {f.reply_email ? <Button small tone="navy" label="Reply by email" onPress={() => openLink(replyLink(f))} /> : null}
        {f.status !== 'read' ? <Button small tone="ghost" label="Mark read" onPress={() => onMove(f.id, 'read')} /> : null}
        {f.status !== 'done' ? <Button small tone="done" label="Done" onPress={() => onMove(f.id, 'done')} /> : null}
      </View>
    </Card>
  );
}
