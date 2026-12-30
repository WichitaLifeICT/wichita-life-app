/**
 * The business directory: every Wichita business by category and neighborhood. It's a private beta until staff
 * switch directory_settings.live on; until then the database answers only staff and beta testers (each function
 * returns null for everyone else), so a null here means "not open to you yet".
 */
import { supabase } from '@/lib/supabase';

export type DirSettings = { live: boolean; price_monthly: number; price_yearly: number; neighborhood_min: number };
export type DirCategory = { slug: string; name: string; group: string; parent: string | null; icon: string | null; count: number };
export type DirNeighborhood = { slug: string; name: string; kind: 'district' | 'suburb' | 'area'; count: number };
export type DirHome = { total: number; settings: DirSettings; categories: DirCategory[]; neighborhoods: DirNeighborhood[] };

/** A business as lists show it. */
export type DirCard = {
  slug: string;
  name: string;
  kind: string;
  category: string | null;
  neighborhood: string | null;
  address: string | null;
  phone: string | null;
  website: string | null;
  chain: boolean;
  featured: boolean;
  blurb: string | null;
  logo: string | null;
  lat: number | null;
  lng: number | null;
};
export type DirList = { total: number; items: DirCard[] };

/** A business's own page. */
export type DirBusiness = DirCard & {
  description: string | null;
  email: string | null;
  opening_hours: string | null;
  claimed: boolean;
  local_pick: boolean;
  category_slug: string | null;
  neighborhood_slug: string | null;
  also: { slug: string; name: string }[];
  nearby: DirCard[];
  price_monthly: number | null;
};

export type DirFilter = { category?: string; neighborhood?: string; query?: string; local?: boolean; limit?: number; offset?: number };

/** Directory pages show this many at a time; "Show more" loads the next. */
export const PAGE_SIZE = 40;

function db() {
  if (!supabase) throw new Error('Supabase is not connected yet.');
  return supabase;
}

/** Whether the directory is open to whoever is signed in (staff, beta testers, or everyone once live). */
export async function getDirectoryStatus(): Promise<{ open: boolean; live: boolean }> {
  const { data, error } = await db().rpc('directory_status');
  if (error) throw error;
  return (data as { open: boolean; live: boolean }) ?? { open: false, live: false };
}

export async function getDirectoryHome(): Promise<DirHome | null> {
  const { data, error } = await db().rpc('directory_home');
  if (error) throw error;
  return (data as DirHome) ?? null;
}

export async function listDirectory(f: DirFilter): Promise<DirList | null> {
  const { data, error } = await db().rpc('directory_list', {
    p_category: f.category ?? null,
    p_neighborhood: f.neighborhood ?? null,
    p_query: f.query?.trim() || null,
    p_local: !!f.local,
    p_limit: f.limit ?? PAGE_SIZE,
    p_offset: f.offset ?? 0,
  });
  if (error) throw error;
  return (data as DirList) ?? null;
}

/** A business page, or `{ redirect }` when the slug belongs to a second copy of a place (go to the listed one). */
export async function getBusiness(slug: string): Promise<DirBusiness | { redirect: string } | null> {
  const { data, error } = await db().rpc('directory_business', { p_slug: slug });
  if (error) throw error;
  return (data as DirBusiness | { redirect: string }) ?? null;
}

/** The directory front page's quick filters: popular categories, and a few "eats" by neighborhood. */
export const QUICK_FILTERS: { label?: string; category?: string; neighborhood?: string }[] = [
  { category: 'restaurants' },
  { category: 'breakfast' },
  { category: 'coffee-shops' },
  { category: 'bars-breweries' },
  { category: 'bakeries-desserts' },
  { category: 'salons-barbershops' },
  { category: 'auto-repair' },
  { category: 'dentists' },
  { label: 'Old Town eats', category: 'restaurants', neighborhood: 'old-town' },
  { label: 'Delano eats', category: 'restaurants', neighborhood: 'delano' },
  { label: 'College Hill eats', category: 'restaurants', neighborhood: 'college-hill' },
  { label: 'Derby eats', category: 'restaurants', neighborhood: 'derby' },
];

/** How a neighborhood is described under its name. */
export const HOOD_KIND: Record<DirNeighborhood['kind'], string> = {
  district: 'Wichita district',
  suburb: 'Town near Wichita',
  area: 'Part of Wichita',
};

export const bizUrl = (slug: string) => `https://app.wichitalifeict.com/biz/${slug}`;
