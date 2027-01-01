import { supabase } from '@/lib/supabase';

export type ClaimRole = 'owner' | 'manager' | 'agency';
export type ClaimStatus = 'pending' | 'approved' | 'rejected';

export const CLAIM_ROLES: { id: ClaimRole; label: string }[] = [
  { id: 'owner', label: 'Owner' },
  { id: 'manager', label: 'Manager or employee' },
  { id: 'agency', label: 'Marketing agency' },
];

/** A claim on a listing, or a request to add a business that isn't listed. */
export type ListingClaim = {
  id: string;
  kind: 'claim' | 'add';
  place_id: string | null;
  user_id: string;
  contact_name: string;
  role: ClaimRole;
  phone: string | null;
  email: string | null;
  all_locations: boolean;
  business_name: string | null;
  business_kind: string | null;
  address: string | null;
  website: string | null;
  note: string | null;
  status: ClaimStatus;
  staff_note: string | null;
  created_at: string;
  reviewed_at: string | null;
  /** The listing it's for (claims only). */
  place: { name: string; slug: string; address: string | null } | null;
};

export type ClaimInput = {
  contact_name: string;
  role: ClaimRole;
  phone?: string;
  email?: string;
  note?: string;
} & (
  | { kind: 'claim'; place_id: string; all_locations: boolean }
  | { kind: 'add'; business_name: string; business_kind?: string; address?: string; website?: string }
);

function db() {
  if (!supabase) throw new Error('Supabase is not connected yet.');
  return supabase;
}

const SELECT =
  'id, kind, place_id, user_id, contact_name, role, phone, email, all_locations, business_name, business_kind, address, website, note, status, staff_note, created_at, reviewed_at, place:places(name, slug, address)';

/** Send a claim (or an "add my business"). Signed-in members only; staff review it. */
export async function sendClaim(input: ClaimInput) {
  // Blank optional fields go in as nothing (the database tidies them too).
  const row: Record<string, string | boolean | null> = {};
  for (const [k, v] of Object.entries(input)) row[k] = typeof v === 'string' ? v.trim() || null : v;
  const { error } = await db().from('listing_claims').insert(row);
  if (error) throw new Error(error.message);
}

/** Your own claim on a listing, newest first (to show "We got your claim" instead of the form). */
export async function getMyClaim(placeId: string): Promise<ListingClaim | null> {
  const { data: auth } = await db().auth.getSession();
  const me = auth.session?.user.id;
  if (!me) return null;
  const { data, error } = await db()
    .from('listing_claims')
    .select(SELECT)
    .eq('place_id', placeId)
    .eq('user_id', me)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) throw new Error(error.message);
  return data as ListingClaim | null;
}

/** Staff: claims waiting, or the ones already decided (newest first). */
export async function getClaims(status: ClaimStatus | 'decided'): Promise<ListingClaim[]> {
  let q = db().from('listing_claims').select(SELECT);
  q = status === 'decided' ? q.neq('status', 'pending').order('reviewed_at', { ascending: false }).limit(50) : q.eq('status', status).order('created_at');
  const { data, error } = await q;
  if (error) throw new Error(error.message);
  return (data ?? []) as unknown as ListingClaim[];
}

/** Staff: how many are waiting (for the Staff tools to-do list). */
export async function countPendingClaims(): Promise<number> {
  const { count, error } = await db().from('listing_claims').select('id', { count: 'exact', head: true }).eq('status', 'pending');
  if (error) throw new Error(error.message);
  return count ?? 0;
}

/** Staff: approve (the listing becomes Claimed, with them as its owner) or turn down, with an optional note. */
export async function reviewClaim(id: string, approve: boolean, note?: string): Promise<{ status: ClaimStatus; listings: number }> {
  const { data, error } = await db().rpc('review_listing_claim', { p_id: id, p_approve: approve, p_note: note?.trim() || null });
  if (error) throw new Error(error.message);
  return data as { status: ClaimStatus; listings: number };
}
