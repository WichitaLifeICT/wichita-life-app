import Constants from 'expo-constants';
import { Platform } from 'react-native';

import { supabase } from '@/lib/supabase';

export type FeedbackKind = 'idea' | 'bug' | 'love' | 'other' | 'spotlight';

/** Anyone can send feedback; signed-in members are linked to it. Only staff can read it. */
export async function sendFeedback(input: { kind: FeedbackKind; message: string; contactEmail?: string; screen?: string }) {
  if (!supabase) throw new Error('Supabase is not connected yet.');
  const { data } = await supabase.auth.getSession();
  const { error } = await supabase.from('feedback').insert({
    user_id: data.session?.user.id ?? null,
    kind: input.kind,
    message: input.message.trim(),
    contact_email: input.contactEmail?.trim() || null,
    screen: input.screen ?? null,
    platform: Platform.OS,
    app_version: Constants.expoConfig?.version ?? null,
  });
  if (error) throw new Error(error.message);
}

export type FeedbackReply = { id: string; body: string; created_at: string };
export type MyFeedback = {
  id: string;
  /** push_reply: their reply to a Wichita Life notification. */
  kind: FeedbackKind | 'push_reply';
  message: string;
  created_at: string;
  replies: FeedbackReply[];
};

/** A notification Wichita Life sent, as its message screen shows it (signed-in members). */
export type PushMessage = {
  id: string;
  title: string;
  body: string;
  opens: string;
  allow_replies: boolean;
  sent_at: string | null;
  group_slug: string | null;
};

export async function getPushMessage(id: string): Promise<PushMessage | null> {
  if (!supabase) return null;
  const { data, error } = await supabase.rpc('push_message', { p_id: id });
  if (error) throw new Error(error.message);
  return ((data ?? []) as PushMessage[])[0] ?? null;
}

/** Replies to a notification. It goes to the Wichita Life team only (Staff tools → Feedback). */
export async function replyToPush(id: string, message: string) {
  if (!supabase) throw new Error('Supabase is not connected yet.');
  const { error } = await supabase.rpc('reply_to_push', {
    p_id: id,
    p_message: message.trim(),
    p_platform: Platform.OS,
    p_app_version: Constants.expoConfig?.version ?? null,
  });
  if (error) throw new Error(error.message);
}

/**
 * Where a push's `opens` points, the same way the send-push function reads it: an app screen or a web page.
 * A group push with nothing picked opens the group.
 */
export function pushTarget(opens: string, groupSlug?: string | null): { path?: string; url?: string } {
  const o = opens.trim();
  if (!o || o === 'app') return groupSlug ? { path: `/group/${groupSlug}` } : {};
  if (o === 'shop') return { path: '/shop?from=push' };
  if (o.startsWith('/')) return { path: o };
  if (/^https?:\/\//i.test(o)) {
    const own = /^https?:\/\/app\.wichitalifeict\.com(\/[^#]*)?(#.*)?$/i.exec(o);
    if (own) return own[1] && own[1] !== '/' ? { path: own[1] } : {};
    return { url: o };
  }
  // Anything else is a product handle from an older push: its Shopify page.
  return { url: `https://wichitalifeshop.myshopify.com/products/${encodeURIComponent(o)}` };
}

/** Your own feedback and Wichita Life's replies to it, newest conversation first (signed-in members). */
export async function getMyFeedback(): Promise<MyFeedback[]> {
  if (!supabase) return [];
  const { data, error } = await supabase.rpc('my_feedback');
  if (error) throw new Error(error.message);
  return (data ?? []) as MyFeedback[];
}

/** A Spotlight nomination goes to the same staff inbox as feedback, tagged as a nomination. */
export function nominateSpotlight(input: {
  who: string;
  why: string;
  link?: string;
  /** Their favorite Wichita spots, for the "top picks" part of a Spotlight. */
  picks?: string;
  /** They're nominating themselves. */
  self?: boolean;
  contactEmail?: string;
}) {
  const lines = [`Nominee: ${input.who.trim()}${input.self ? ' (nominated themselves)' : ''}`];
  if (input.link?.trim()) lines.push(`Link: ${input.link.trim()}`);
  lines.push('', input.why.trim());
  if (input.picks?.trim()) lines.push('', `Top Wichita picks: ${input.picks.trim()}`);
  return sendFeedback({ kind: 'spotlight', message: lines.join('\n'), contactEmail: input.contactEmail, screen: 'spotlight' });
}
