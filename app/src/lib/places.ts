/**
 * Places to eat, for "Where should I eat?". Started from OpenStreetMap and curated by staff
 * (Staff tools > Restaurants); the database's random_place() does the picking.
 */
import { supabase } from '@/lib/supabase';

export type Place = {
  id: string;
  name: string;
  kind: 'restaurant' | 'fast_food' | 'cafe' | 'dessert' | 'pub';
  cuisine: string[];
  categories: string[];
  address: string | null;
  website: string | null;
  phone: string | null;
  opening_hours: string | null;
  chain: boolean;
  status: 'active' | 'hidden' | 'closed';
  local_pick: boolean;
  note: string | null;
  source: 'osm' | 'staff';
};

/**
 * Food trucks: places with this in categories. They're in the directory (Food Trucks) but not in Where should I eat?
 * (random_place_in skips them unless asked), so only Staff tools offers this tag.
 */
export const FOOD_TRUCK_CATEGORY = { id: 'food_truck', label: '🚚 Food truck' };

/** The cuisine chips, matching the groups sync-places assigns. */
export const EAT_CATEGORIES: { id: string; label: string }[] = [
  { id: 'mexican', label: '🌮 Mexican & Latin' },
  { id: 'bbq', label: '🍖 BBQ' },
  { id: 'pizza', label: '🍕 Pizza' },
  { id: 'burgers', label: '🍔 Burgers' },
  { id: 'asian', label: '🍜 Asian' },
  { id: 'breakfast', label: '🥞 Breakfast' },
  { id: 'coffee', label: '☕ Coffee & drinks' },
  { id: 'dessert', label: '🍦 Dessert' },
  { id: 'sandwiches', label: '🥪 Sandwiches' },
  { id: 'italian', label: '🍝 Italian' },
  { id: 'mediterranean', label: '🥙 Mediterranean' },
  { id: 'indian', label: '🍛 Indian' },
  { id: 'chicken', label: '🍗 Chicken' },
  { id: 'steak_seafood', label: '🥩 Steak & seafood' },
  { id: 'american', label: '🇺🇸 American' },
  { id: 'international', label: '🌍 International' },
  { id: 'bar', label: '🍺 Pubs & bar food' },
];

const PLACE_FIELDS =
  'id, name, kind, cuisine, categories, address, website, phone, opening_hours, chain, status, local_pick, note, source';

/** A random open place in any of the chosen cuisine groups (none chosen = anything), skipping ones already shown. */
export async function randomPlace(categories: string[], localOnly: boolean, skip: string[]): Promise<Place | null> {
  if (!supabase) throw new Error('Supabase is not connected yet.');
  const { data, error } = await supabase
    .rpc('random_place_in', { want_categories: categories, local_only: localOnly, skip })
    .select(PLACE_FIELDS);
  if (error) throw error;
  return (data as Place[])[0] ?? null;
}

/** Open places whose name matches, local picks first (for adding a restaurant to a plan). */
export async function searchPlaces(query: string): Promise<Place[]> {
  if (!supabase) throw new Error('Supabase is not connected yet.');
  const q = query.trim().replace(/[%_,()]/g, ' ');
  if (q.length < 2) return [];
  const { data, error } = await supabase
    .from('places')
    .select(PLACE_FIELDS)
    .eq('status', 'active')
    .ilike('name', `%${q}%`)
    .order('local_pick', { ascending: false })
    .order('chain')
    .order('name')
    .limit(8);
  if (error) throw error;
  return data as Place[];
}

/** "Mexican · Tacos", from OpenStreetMap's cuisine values. */
export function cuisineLabel(p: Pick<Place, 'cuisine' | 'kind'>) {
  const words = p.cuisine.slice(0, 2).map((c) => c.replace(/_/g, ' ').replace(/^\w/, (m) => m.toUpperCase()));
  if (words.length) return words.join(' · ');
  return { restaurant: 'Restaurant', fast_food: 'Quick bite', cafe: 'Café', dessert: 'Dessert', pub: 'Pub' }[p.kind];
}
