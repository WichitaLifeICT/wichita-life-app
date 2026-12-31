import { Linking, Platform } from 'react-native';

import { openLink } from '@/lib/links';
import { WEB_URL } from '@/lib/referral';
import { shareLink } from '@/lib/share';
import { supabase } from '@/lib/supabase';

/** Where a musician can be found online. Any may be missing. */
export type MusicianLinks = Partial<Record<LinkKind, string>>;
export type LinkKind =
  | 'website'
  | 'instagram'
  | 'facebook'
  | 'tiktok'
  | 'youtube'
  | 'spotify'
  | 'apple_music'
  | 'bandcamp'
  | 'soundcloud'
  | 'other';

export type Musician = {
  slug: string;
  name: string;
  genre: string | null;
  genre_group: string | null;
  hometown: string | null;
  description: string | null;
  links: MusicianLinks;
  /** Staff only: not approved yet, so the public doesn't see it. */
  pending: boolean;
  upcoming: number;
  next_show: {
    id: string;
    title: string;
    venue: string | null;
    starts_at: string;
    time_tbd: boolean;
    all_day: boolean;
  } | null;
};

/** Buttons in this order, with these labels. */
export const LINK_KINDS: { kind: LinkKind; label: string }[] = [
  { kind: 'website', label: 'Website' },
  { kind: 'instagram', label: 'Instagram' },
  { kind: 'facebook', label: 'Facebook' },
  { kind: 'tiktok', label: 'TikTok' },
  { kind: 'youtube', label: 'YouTube' },
  { kind: 'spotify', label: 'Spotify' },
  { kind: 'apple_music', label: 'Apple Music' },
  { kind: 'bandcamp', label: 'Bandcamp' },
  { kind: 'soundcloud', label: 'SoundCloud' },
  { kind: 'other', label: 'Booking page' },
];

/** The genre chips, in this order (only the ones with musicians show). */
export const GENRE_GROUPS = [
  'Rock',
  'Country',
  'Party & covers',
  'Singer-songwriter',
  'Jazz & blues',
  'Soul & funk',
  'Folk & Americana',
  'Hip-hop',
  'Metal & punk',
  'Indie & pop',
  'Electronic',
  'Other',
];

/** Approved local musicians (staff also get pending ones), each with its next show on the calendar. */
export async function getLocalMusicians(): Promise<Musician[]> {
  if (!supabase) throw new Error('Supabase is not connected yet.');
  const { data, error } = await supabase.rpc('local_musicians');
  if (error) throw error;
  return ((data as { items: Musician[] } | null)?.items ?? []).map((m) => ({ ...m, links: m.links ?? {} }));
}

/**
 * Social and streaming pages open in their own app when it's installed (the in-app browser would show a login
 * wall); websites and booking pages open in the in-app browser like other links.
 */
export async function openMusicianLink(kind: LinkKind, url: string) {
  if (Platform.OS === 'web' || kind === 'website' || kind === 'other') return openLink(url);
  try {
    await Linking.openURL(url);
  } catch {
    await openLink(url);
  }
}

/** The musician's own page on the web app (what search engines and shared links open). */
export const musicianPageUrl = (slug: string) => `${WEB_URL}/musicians/${slug}`;

export function shareMusician(m: Pick<Musician, 'slug' | 'name' | 'genre' | 'hometown'>) {
  const about = [m.genre, m.hometown].filter(Boolean).join(' · ');
  return shareLink(musicianPageUrl(m.slug), `🎸 ${m.name}${about ? ` (${about})` : ''} on Wichita Life`);
}

/** The local acts an event's title names (empty for most events), for the event page. */
export async function getEventMusicians(eventId: string): Promise<Musician[]> {
  if (!supabase) return [];
  const { data, error } = await supabase.rpc('musicians_for_event', { p_event: eventId });
  if (error) throw error;
  return ((data as Omit<Musician, 'upcoming' | 'next_show'>[] | null) ?? []).map((m) => ({
    ...m,
    links: m.links ?? {},
    upcoming: 0,
    next_show: null,
  }));
}
