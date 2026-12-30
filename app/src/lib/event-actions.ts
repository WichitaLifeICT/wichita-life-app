import { Linking, Platform } from 'react-native';

import { env } from '@/lib/env';
import { shareLink } from '@/lib/share';
import type { EventItem } from '@/lib/types';
import { shortDay, timeLabel } from '@/lib/format';

export const CALENDAR_URL = 'https://events.wichitalifeict.com';
/** The calendar's own Add Event form. Submissions go through the calendar's approval queue. */
export const SUBMIT_EVENT_URL = 'https://add-event-form.netlify.app/embed?customer=1d8a8b55-7e64-4e6d-8b15-ab94af6a989b';

/** The event's page on the Wichita Life calendar, where it's actually posted. */
export const eventPageUrl = (e: EventItem) => e.url ?? CALENDAR_URL;

/** Shares a link to the event by text or any app, with your note (if any) at the top. */
export function shareEvent(e: EventItem, note?: string) {
  const when = `${shortDay(e.starts_at)}, ${timeLabel(e.starts_at, e.all_day, e.time_tbd)}`;
  const line = `${e.title} · ${when}${e.venue ? ` · ${e.venue}` : ''}`;
  return shareLink(eventPageUrl(e), note?.trim() ? `${note.trim()}\n\n${line}` : line);
}

/** A calendar file from the event-ics function; phones open it as "Add to Calendar". */
export function addToCalendar(e: EventItem) {
  return Linking.openURL(`${env.supabaseUrl}/functions/v1/event-ics?id=${e.id}`);
}

/** Directions to a place: its address when we have one, else its map pin (bank branches often have only a pin). */
export function openDirectionsTo(name: string, address: string | null, lat?: number | null, lng?: number | null) {
  if (address || lat == null || lng == null) return openDirections({ title: name, venue: name, address: address ?? '' });
  return Linking.openURL(
    Platform.OS === 'ios'
      ? `https://maps.apple.com/?ll=${lat},${lng}&q=${encodeURIComponent(name)}`
      : `https://www.google.com/maps/search/?api=1&query=${lat},${lng}`,
  );
}

/** Apple Maps on iPhone, Google Maps everywhere else. */
export function openDirections(e: Pick<EventItem, 'title' | 'venue' | 'address'>) {
  const place = [e.venue, e.address].filter(Boolean).join(', ') || e.title;
  const q = encodeURIComponent(/wichita/i.test(place) ? place : `${place}, Wichita, KS`);
  return Linking.openURL(
    Platform.OS === 'ios' ? `https://maps.apple.com/?q=${q}` : `https://www.google.com/maps/search/?api=1&query=${q}`,
  );
}
