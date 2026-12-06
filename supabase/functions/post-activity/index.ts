// Comments and likes on your board post (a group's board or the community board), as a push. The database
// does the bundling (private.queue_post_activity, every 10 minutes): comments at most once an hour per post,
// likes at most once a day, nothing 9pm-8am, and only for members with "Comments and likes on my posts" on
// (notification_prefs.posts). It posts { kind, thread, to, count, from, snippet } here with the cron secret;
// this writes the words and sends. Tapping the push opens the post.

import { adminClient, isCronRequest, json } from '../_shared/admin.ts';
import { sendToMembers, type PushMessage } from '../_shared/push.ts';

type Activity = { kind?: string; thread?: string; to?: string; count?: number; from?: string; snippet?: string };

const shorten = (s: string, max: number) => (s.length > max ? `${s.slice(0, max - 1).trimEnd()}…` : s);

/** "Jordan commented on your post", "3 new comments on your post", "Jordan liked your post", "5 people liked your post". */
export function words(kind: 'comments' | 'likes', count: number, name: string, postTitle: string, snippet?: string) {
  const title = shorten(postTitle, 60);
  const others = `${count - 1} ${count - 1 === 1 ? 'other' : 'others'}`;
  if (kind === 'comments') {
    return count === 1
      ? { title: `${name} commented on your post`, body: snippet ? `“${shorten(snippet, 100)}” on “${title}”` : `On “${title}”. Tap to read it.` }
      : { title: `${count} new comments on your post`, body: `${name} and ${others} commented on “${title}”.` };
  }
  return count === 1
    ? { title: `${name} liked your post`, body: `“${title}”` }
    : { title: `${count} people liked your post`, body: `${name} and ${others} liked “${title}”.` };
}

Deno.serve(async (req) => {
  if (!(await isCronRequest(req))) return json({ error: 'Forbidden' }, 403);
  const a = (await req.json().catch(() => ({}))) as Activity;
  const count = Number(a.count);
  if ((a.kind !== 'comments' && a.kind !== 'likes') || !a.thread || !a.to || !(count > 0)) {
    return json({ skipped: 'missing details' });
  }
  const db = adminClient();
  const [{ data: t }, { data: prefs }, { data: who }] = await Promise.all([
    db.from('threads').select('id, title, author_id, status').eq('id', a.thread).maybeSingle(),
    db.from('notification_prefs').select('posts').eq('user_id', a.to).maybeSingle(),
    a.from ? db.from('profiles').select('display_name').eq('id', a.from).maybeSingle() : Promise.resolve({ data: null }),
  ]);
  if (!t || t.status !== 'approved' || t.author_id !== a.to) return json({ skipped: 'post gone' });
  if (prefs && prefs.posts === false) return json({ skipped: 'post notifications off' });
  const name = (who?.display_name || 'Someone').split(' ')[0];
  const message: PushMessage = {
    ...words(a.kind, count, name, String(t.title), a.snippet),
    data: { topic: 'posts', path: `/thread/${t.id}` },
  };
  try {
    const result = await sendToMembers(db, new Map([[a.to, message]]), { job: 'post_activity' });
    return json({ kind: a.kind, ...result });
  } catch (e) {
    return json({ error: (e as Error).message }, 500);
  }
});
