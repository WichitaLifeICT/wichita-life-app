/**
 * Restaurants (places) and things to do (activities) a member saved to try later. Only they can see
 * their list; staff reports count saves per spot. See supabase/migrations/*_saved_spots.sql.
 */
import { cuisineLabel, type Place } from '@/lib/places';
import { supabase } from '@/lib/supabase';

export type SpotKind = 'place' | 'activity';

export type SavedSpot = {
  id: string;
  kind: SpotKind;
  /** The place's or activity's id (for Add to plan). */
  ref_id: string;
  name: string;
  /** "Mexican · Tacos", or the activity's blurb. */
  about: string | null;
  address: string | null;
  website: string | null;
};

function db() {
  if (!supabase) throw new Error('Supabase is not connected yet.');
  return supabase;
}

// Lists on screen (Explore, Account) reload when a spot is saved or removed anywhere in the app.
const listeners = new Set<() => void>();
export function onSavedSpotsChanged(fn: () => void) {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

const column = (kind: SpotKind) => (kind === 'place' ? 'place_id' : 'activity_id');

export async function isSpotSaved(kind: SpotKind, id: string) {
  const { count, error } = await db().from('saved_spots').select('id', { count: 'exact', head: true }).eq(column(kind), id);
  if (error) throw error;
  return (count ?? 0) > 0;
}

export async function setSpotSaved(kind: SpotKind, id: string, saved: boolean) {
  const { error } = saved
    ? await db().from('saved_spots').insert(kind === 'place' ? { place_id: id } : { activity_id: id })
    : await db().from('saved_spots').delete().eq(column(kind), id);
  // Saving twice (two phones, a double tap) is fine.
  if (error && error.code !== '23505') throw error;
  listeners.forEach((fn) => fn());
}

type Row = {
  id: string;
  place: { id: string; name: string; address: string | null; website: string | null; cuisine: string[]; kind: Place['kind'] } | null;
  activity: { id: string; name: string; address: string; website: string | null; blurb: string } | null;
};

/** Your saved spots, newest first. Ones that closed or came off the list drop out. */
export async function getSavedSpots(): Promise<SavedSpot[]> {
  const { data, error } = await db()
    .from('saved_spots')
    .select('id, place:places(id, name, address, website, cuisine, kind), activity:activities(id, name, address, website, blurb)')
    .order('created_at', { ascending: false })
    .returns<Row[]>();
  if (error) throw error;
  return (data ?? []).flatMap((r): SavedSpot[] => {
    if (r.place)
      return [
        {
          id: r.id,
          kind: 'place',
          ref_id: r.place.id,
          name: r.place.name,
          about: cuisineLabel(r.place),
          address: r.place.address,
          website: r.place.website,
        },
      ];
    if (r.activity)
      return [
        {
          id: r.id,
          kind: 'activity',
          ref_id: r.activity.id,
          name: r.activity.name,
          about: r.activity.blurb || null,
          address: r.activity.address || null,
          website: r.activity.website,
        },
      ];
    return [];
  });
}
