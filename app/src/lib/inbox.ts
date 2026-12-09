import * as Notifications from 'expo-notifications';
import { useEffect, useState } from 'react';
import { AppState, Platform } from 'react-native';

import { supabase } from '@/lib/supabase';

/**
 * The Notifications screen (🔔 in the header): every push a member was sent in the last 60 days, saved by
 * the push functions whether or not it reached a phone. So one they swiped away, or one sent while
 * notifications were off (or to the website), can still be read.
 */
export type InboxItem = {
  id: number;
  title: string;
  body: string;
  data: { path?: string; url?: string; reply_to?: string; topic?: string; notice?: string };
  job: string | null;
  created_at: string;
  read_at: string | null;
};

export async function getInbox(): Promise<InboxItem[]> {
  if (!supabase) return [];
  const { data, error } = await supabase
    .from('inbox')
    .select('id, title, body, data, job, created_at, read_at')
    .order('created_at', { ascending: false })
    .limit(100);
  if (error) throw new Error(error.message);
  return (data ?? []) as InboxItem[];
}

/** Marks one send read (a tapped push), or everything (opening the Notifications screen). */
export async function markInboxRead(notice?: string) {
  if (!supabase) return;
  await supabase.rpc('mark_inbox_read', { p_notice: notice ?? null });
  refreshUnread();
}

// One unread count for every 🔔 on screen (each tab has its own header), fetched once and shared.
let unread = 0;
const listeners = new Set<(n: number) => void>();
let inflight: Promise<void> | null = null;

/** Fetches the unread count again and updates every bell. */
export function refreshUnread() {
  if (!supabase || inflight) return inflight ?? Promise.resolve();
  const db = supabase;
  inflight = (async () => {
    const { data: s } = await db.auth.getSession();
    let n = 0;
    if (s.session) {
      const { count } = await db.from('inbox').select('id', { count: 'exact', head: true }).is('read_at', null);
      n = count ?? 0;
    }
    unread = n;
    listeners.forEach((l) => l(n));
  })()
    .catch(() => {})
    .finally(() => {
      inflight = null;
    });
  return inflight;
}

/**
 * How many notifications you haven't seen, kept fresh when the app comes back to the front and a few
 * seconds after a push arrives (the push is saved to the list just after it goes out).
 */
export function useUnreadCount(userId?: string) {
  const [n, setN] = useState(unread);
  useEffect(() => {
    if (!userId) return;
    listeners.add(setN);
    refreshUnread();
    const app = AppState.addEventListener('change', (s) => {
      if (s === 'active') refreshUnread();
    });
    const received =
      Platform.OS === 'web' ? null : Notifications.addNotificationReceivedListener(() => setTimeout(refreshUnread, 5000));
    return () => {
      listeners.delete(setN);
      app.remove();
      received?.remove();
    };
  }, [userId]);
  return userId ? n : 0;
}
