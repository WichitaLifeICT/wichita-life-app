import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { CATEGORY_LABEL, commentCount, LikeButton } from '@/components/thread-card';
import { BackBar, Button, Card, Field, LoadState, Screen, T } from '@/components/ui';
import { LinkedText } from '@/components/linked-text';
import { Brand, Fonts, Spacing } from '@/constants/theme';
import { useQuery } from '@/hooks/use-query';
import { useTheme } from '@/hooks/use-theme';
import { useTrack } from '@/lib/analytics';
import { getReplies, getThread } from '@/lib/api';
import { useAuth, useRequireSignIn } from '@/lib/auth';
import { relativeTime, errorMessage } from '@/lib/format';
import { blockMember, deleteReply, deleteThread, postReply, reportReply, reportThread } from '@/lib/member';

/**
 * One board post (a group's board or the community board): the post, Like, then a box to add a comment and
 * the comments, oldest first. Comments are stored as replies. The box sits right under the post so it
 * stays in view when the keyboard opens; Comment on a board card opens here with it focused (?comment=1).
 */
export default function ThreadScreen() {
  const { id, comment } = useLocalSearchParams<{ id: string; comment?: string }>();
  const theme = useTheme();
  const track = useTrack();
  const { session } = useAuth();
  const userId = session?.user.id;
  const requireSignIn = useRequireSignIn();
  const q = useQuery(async () => {
    const [thread, replies] = await Promise.all([getThread(id), getReplies(id)]);
    return { thread, replies };
  }, [id, userId]);
  const [reply, setReply] = useState('');
  const [busy, setBusy] = useState(false);
  const [menuFor, setMenuFor] = useState<string>();
  const [notice, setNotice] = useState<string>();

  useEffect(() => {
    track('thread_opened', { thread_id: id });
  }, [id, track]);

  const t = q.data?.thread;
  const act = (fn: () => Promise<unknown>, done?: string) => {
    setMenuFor(undefined);
    setNotice(undefined);
    fn().then(
      () => {
        if (done) setNotice(done);
        q.refresh();
      },
      (e: Error) => setNotice(e.message),
    );
  };

  const send = async () => {
    if (!requireSignIn('Sign in to comment')) return;
    setBusy(true);
    setNotice(undefined);
    try {
      await postReply(id, reply);
      track('reply_posted', { thread_id: id });
      setReply('');
      q.refresh();
    } catch (e) {
      setNotice(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  // Opened from a link there's nothing to go back to, so land on Meet (also after deleting the post).
  const leave = () => (router.canGoBack() ? router.back() : router.replace('/meet'));

  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: theme.background }}>
      <BackBar label={t?.group ? t.group.name : 'Community board'} onPress={leave} />
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <Screen refreshing={q.refreshing} onRefresh={q.refresh}>
          <LoadState
            loading={q.loading}
            error={q.error}
            empty={q.data && !t ? 'This post isn’t available. It may have been removed.' : undefined}
          />
          {t ? (
            <>
              <View style={{ gap: Spacing.two }}>
                <T variant="small">
                  <T variant="small" style={{ fontFamily: Fonts.display }} color={theme.heading}>
                    {t.group ? t.group.name : CATEGORY_LABEL[t.category]}
                  </T>
                  {` · ${t.author_name} · ${relativeTime(t.created_at)}`}
                </T>
                <T variant="heading" style={{ fontSize: 24, lineHeight: 30 }}>
                  {t.title}
                </T>
                {t.body ? <LinkedText>{t.body}</LinkedText> : null}
                {t.status === 'pending' ? (
                  <T variant="small" color={Brand.redText}>
                    In review: only you can see this until the Wichita Life team approves it.
                  </T>
                ) : null}
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: Spacing.two }}>
                  {t.status === 'approved' ? <LikeButton key={`${t.liked}:${t.likes}`} thread={t} from="post" /> : null}
                  {userId && t.author_id === userId ? (
                    <Button
                      small
                      tone="ghost"
                      label="Delete my post"
                      onPress={() => act(() => deleteThread(t.id).then(leave))}
                    />
                  ) : userId ? (
                    <>
                      <Button
                        small
                        tone="ghost"
                        label="Report post"
                        onPress={() =>
                          act(async () => {
                            await reportThread(t.id, 'Reported from the app');
                            track('content_reported', { kind: 'thread' });
                          }, 'Thanks. The Wichita Life team will take a look.')
                        }
                      />
                      <Button
                        small
                        tone="ghost"
                        label={`Block ${t.author_name}`}
                        onPress={() => act(() => blockMember(t.author_id).then(leave))}
                      />
                    </>
                  ) : null}
                </View>
              </View>

              {notice ? (
                <T variant="small" color={Brand.redText}>
                  {notice}
                </T>
              ) : null}

              {t.status === 'approved' ? (
                <View style={{ gap: Spacing.two }}>
                  <Field
                    label="Add a comment"
                    value={reply}
                    onChangeText={setReply}
                    placeholder={session ? 'Be kind and helpful.' : 'Sign in to comment'}
                    multiline
                    maxLength={2000}
                    autoFocus={comment === '1' && Boolean(session)}
                    style={{ minHeight: 80, textAlignVertical: 'top' }}
                  />
                  <Button
                    tone="red"
                    label={busy ? 'Posting…' : session ? 'Comment' : 'Sign in to comment'}
                    disabled={busy || (Boolean(session) && !reply.trim())}
                    onPress={send}
                  />
                </View>
              ) : null}

              <View style={{ gap: Spacing.two }}>
                <T variant="title">{commentCount(q.data!.replies.length)}</T>
                {!userId && q.data!.replies.length ? <T variant="small">Sign in to see who commented.</T> : null}
                {q.data!.replies.map((r) => (
                  <Card key={r.id} style={{ gap: Spacing.one }}>
                    <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                      <T variant="small" style={{ flex: 1 }}>
                        <T variant="small" style={{ fontFamily: Fonts.display }} color={theme.heading}>
                          {r.author_name}
                        </T>
                        {` · ${relativeTime(r.created_at)}`}
                      </T>
                      {userId ? (
                        <Pressable
                          accessibilityRole="button"
                          accessibilityLabel="Comment options"
                          hitSlop={10}
                          onPress={() => setMenuFor(menuFor === r.id ? undefined : r.id)}>
                          <T variant="small" style={{ fontFamily: Fonts.display }}>
                            •••
                          </T>
                        </Pressable>
                      ) : null}
                    </View>
                    <LinkedText>{r.body}</LinkedText>
                    {menuFor === r.id ? (
                      <View
                        style={{ flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two, marginTop: Spacing.one }}>
                        {r.author_id === userId ? (
                          <Button small tone="ghost" label="Delete" onPress={() => act(() => deleteReply(r.id))} />
                        ) : (
                          <>
                            <Button
                              small
                              tone="ghost"
                              label="Report comment"
                              onPress={() =>
                                act(async () => {
                                  await reportReply(r.id, 'Reported from the app');
                                  track('content_reported', { kind: 'reply' });
                                }, 'Thanks. The Wichita Life team will take a look.')
                              }
                            />
                            <Button
                              small
                              tone="ghost"
                              label={`Block ${r.author_name}`}
                              onPress={() =>
                                act(() => blockMember(r.author_id), `You won’t see ${r.author_name} anymore.`)
                              }
                            />
                          </>
                        )}
                      </View>
                    ) : null}
                  </Card>
                ))}
              </View>
            </>
          ) : null}
        </Screen>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
