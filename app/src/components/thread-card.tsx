import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { Button, PressableCard, T } from '@/components/ui';
import { Brand, Fonts, Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { useTrack } from '@/lib/analytics';
import { useRequireSignIn } from '@/lib/auth';
import { relativeTime } from '@/lib/format';
import { setThreadLiked } from '@/lib/member';
import type { Thread, ThreadCategory } from '@/lib/types';

export const CATEGORY_LABEL: Record<ThreadCategory, string> = {
  recommendations: 'Recommendations',
  ask: 'Ask Wichita',
  free_for_sale: 'Free & for sale',
  lost_found: 'Lost & found',
  group: 'Group',
};

/** The board's house rules, shown under every board. */
export const BOARD_RULES =
  'Real names, be kind, no politics or selling services. A new member’s first post is reviewed before it goes live; two reports send a post back for review.';

/** "3 comments", "1 comment". */
export const commentCount = (n: number) => `${n} ${n === 1 ? 'comment' : 'comments'}`;

/**
 * ♡ Like on a board post, with its count. It changes right away and saves in the background (and goes back
 * if saving fails); signed out, it asks them to sign in. Give it a key from the post's liked/likes so a
 * refreshed post resets it.
 */
export function LikeButton({ thread, from }: { thread: Thread; from: 'board' | 'post' }) {
  const theme = useTheme();
  const track = useTrack();
  const requireSignIn = useRequireSignIn();
  const [mine, setMine] = useState({ liked: thread.liked, likes: thread.likes });

  const toggle = () => {
    if (!requireSignIn('Sign in to like posts')) return;
    const before = mine;
    const liked = !before.liked;
    setMine({ liked, likes: Math.max(0, before.likes + (liked ? 1 : -1)) });
    track('thread_liked', { thread_id: thread.id, liked, group: thread.group?.slug ?? null, from });
    setThreadLiked(thread.id, liked).catch(() => setMine(before));
  };

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected: mine.liked }}
      accessibilityLabel={`${mine.liked ? 'Unlike' : 'Like'}${mine.likes ? `, ${mine.likes} ${mine.likes === 1 ? 'like' : 'likes'}` : ''}`}
      hitSlop={8}
      onPress={toggle}
      style={({ pressed }) => [styles.action, { borderColor: theme.line, opacity: pressed ? 0.7 : 1 }]}>
      <T variant="small" style={{ fontFamily: Fonts.display }} color={mine.liked ? Brand.redText : theme.heading}>
        {mine.liked ? '♥' : '♡'} {mine.likes ? mine.likes : 'Like'}
      </T>
    </Pressable>
  );
}

/** One board post: who and when, the title, the start of the post, Like and Comment. ••• opens Report and Block for other people’s posts. */
export function ThreadCard({
  thread: t,
  userId,
  showGroup = true,
  onReport,
  onBlock,
}: {
  thread: Thread;
  userId?: string;
  showGroup?: boolean;
  onReport: (t: Thread) => void;
  onBlock: (t: Thread) => void;
}) {
  const theme = useTheme();
  const track = useTrack();
  const [menu, setMenu] = useState(false);
  const label = t.group ? (showGroup ? t.group.name : null) : CATEGORY_LABEL[t.category];
  const open = (comment?: boolean) =>
    router.push({ pathname: '/thread/[id]', params: { id: t.id, ...(comment ? { comment: '1' } : {}) } });
  return (
    <PressableCard accessibilityRole="button" onPress={() => open()}>
      <View style={styles.between}>
        <T variant="small" style={{ flex: 1 }}>
          {label ? (
            <T variant="small" style={{ fontFamily: Fonts.display }} color={t.group ? Brand.blue : theme.heading}>
              {label}
              {' · '}
            </T>
          ) : null}
          {`${t.author_name} · ${relativeTime(t.created_at)}`}
        </T>
        {userId && t.author_id !== userId ? (
          <Pressable accessibilityRole="button" accessibilityLabel="Report or block" hitSlop={10} onPress={() => setMenu(!menu)}>
            <T variant="small" style={{ fontFamily: Fonts.display }}>
              •••
            </T>
          </Pressable>
        ) : null}
      </View>
      <T variant="cardTitle">{t.title}</T>
      {t.body ? <T numberOfLines={3}>{t.body}</T> : null}
      {t.status === 'pending' ? (
        <T variant="small" color={theme.link}>
          In review: only you can see this for now
        </T>
      ) : (
        <View style={styles.actions}>
          <LikeButton key={`${t.liked}:${t.likes}`} thread={t} from="board" />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t.replies ? `Comment, ${commentCount(t.replies)}` : 'Comment'}
            hitSlop={8}
            onPress={() => {
              track('thread_comment_tapped', { thread_id: t.id, group: t.group?.slug ?? null });
              open(true);
            }}
            style={({ pressed }) => [styles.action, { borderColor: theme.line, opacity: pressed ? 0.7 : 1 }]}>
            <T variant="small" style={{ fontFamily: Fonts.display }} color={theme.heading}>
              💬 {t.replies ? commentCount(t.replies) : 'Comment'}
            </T>
          </Pressable>
        </View>
      )}
      {menu ? (
        <View style={{ flexDirection: 'row', gap: Spacing.two, marginTop: Spacing.one }}>
          <Button small tone="ghost" label="Report post" onPress={() => (setMenu(false), onReport(t))} />
          <Button small tone="ghost" label={`Block ${t.author_name}`} onPress={() => (setMenu(false), onBlock(t))} />
        </View>
      ) : null}
    </PressableCard>
  );
}

const styles = StyleSheet.create({
  between: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: Spacing.two },
  actions: { flexDirection: 'row', gap: Spacing.two, marginTop: Spacing.one },
  action: {
    borderWidth: 1,
    borderRadius: Radius.pill,
    paddingHorizontal: 12,
    paddingVertical: 6,
    minHeight: 32,
    justifyContent: 'center',
  },
});
