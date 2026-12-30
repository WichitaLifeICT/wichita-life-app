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
  /** Its directory page, when the directory is open to you and it's listed there. */
  slug?: string | null;
};

/** A review you left, for your history. */
export type MyReview = {
  id: string;
  place_id: string;
  name: string;
  slug: string | null;
  category: string | null;
  neighborhood: string | null;
  rating: number;
  body: string | null;
  dish: string | null;
  price: number | null;
  /** YYYY-MM-DD, when you went (if you said). */
  visited_on: string | null;
  created_at: string;
  hidden: boolean;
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

type SpotRow = {
  id: string;
  kind: SpotKind;
  ref_id: string;
  name: string;
  slug?: string | null;
  category?: string | null;
  neighborhood?: string | null;
  cuisine?: string[] | null;
  place_kind?: Place['kind'];
  about?: string | null;
  address: string | null;
  website: string | null;
};

/**
 * Your To try list (newest first) and the reviews you've left (newest visit first). Places listed only in the
 * directory come through too, which reading the places table directly would miss.
 */
export async function getMySpots(): Promise<{ toTry: SavedSpot[]; reviews: MyReview[] }> {
  const { data, error } = await db().rpc('my_spots');
  if (error) throw error;
  const d = (data as { to_try: SpotRow[]; reviews: MyReview[] } | null) ?? { to_try: [], reviews: [] };
  return {
    toTry: d.to_try.map((r) => ({
      id: r.id,
      kind: r.kind,
      ref_id: r.ref_id,
      name: r.name,
      about:
        r.kind === 'activity'
          ? (r.about ?? null)
          : (r.category ?? (r.place_kind ? cuisineLabel({ cuisine: r.cuisine ?? [], kind: r.place_kind }) : null) ?? null),
      address: r.address,
      website: r.website,
      slug: r.slug ?? null,
    })),
    reviews: d.reviews,
  };
}

/** Your saved spots, newest first. Ones that closed or came off the list drop out. */
export async function getSavedSpots(): Promise<SavedSpot[]> {
  return (await getMySpots()).toTry;
}
