/**
 * Monthly business reports (public.business_reports, built each morning by the business-reports
 * function). Staff see them all in Staff tools; each business gets a private link to its own.
 */
import { supabase } from '@/lib/supabase';

export type ReportItem = {
  item: string;
  views: number;
  /** People who saw this listing (unique). */
  people: number;
  taps: number;
  saves: number;
  plan_adds: number;
  entrants: number;
  /** Visits to their directory page (from Jan 2027). */
  page_views?: number;
  reviews?: number;
  /** An event held there this month. */
  event?: boolean;
};

export type ReportMetrics = {
  views: number;
  taps: number;
  directions: number;
  website: number;
  shares: number;
  opened: number;
  calendar: number;
  saves: number;
  plan_adds: number;
  entrants: number;
  entries: number;
  /** The most people any one listing reached. */
  reach: number;
  /** Directory page numbers (from Jan 2027). */
  page_views?: number;
  calls?: number;
  reviews?: number;
  /** Events held there that month on the Wichita Life calendar. */
  events_listed?: number;
  items: ReportItem[];
};

export type BusinessReport = {
  id: string;
  business: string;
  /** "2026-11-01" */
  month: string;
  metrics: ReportMetrics;
  /** False until the PostHog numbers (views and taps) are in. */
  with_app_stats: boolean;
  share_code: string;
  updated_at: string;
};

export type SharedReport = Omit<BusinessReport, 'id' | 'share_code'>;

function db() {
  if (!supabase) throw new Error('Supabase is not connected yet.');
  return supabase;
}

export const reportUrl = (code: string) => `https://app.wichitalifeict.com/report/${code}`;

/** "November 2026" */
export const monthTitle = (month: string) =>
  new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', month: 'long', year: 'numeric' }).format(new Date(`${month.slice(0, 7)}-15T12:00:00Z`));

/** This month and the two before it in Wichita, newest first, as "2026-12-01". */
export function recentMonths(now = new Date()) {
  const [y, m] = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Chicago', year: 'numeric', month: '2-digit' })
    .format(now)
    .split('-')
    .map(Number);
  return [0, 1, 2].map((back) => {
    const d = new Date(Date.UTC(y, m - 1 - back, 1));
    return d.toISOString().slice(0, 10);
  });
}

/** A rough "how much we did for them" score, to sort the staff list. */
export const reportScore = (m: ReportMetrics) => m.views + (m.page_views ?? 0) + m.taps * 10 + m.saves * 10 + m.plan_adds * 10 + m.entrants;

export async function getBusinessReports(month: string): Promise<BusinessReport[]> {
  const { data, error } = await db()
    .from('business_reports')
    .select('id, business, month, metrics, with_app_stats, share_code, updated_at')
    .eq('month', month);
  if (error) throw error;
  return ((data ?? []) as BusinessReport[]).sort((a, b) => reportScore(b.metrics) - reportScore(a.metrics));
}

/** Rebuilds a month's reports now (staff). */
export async function updateBusinessReports(month: string) {
  const { data, error } = await db().functions.invoke('business-reports', { body: { month: month.slice(0, 7) } });
  if (error) throw error;
  return data as { results: { month: string; reports: number; app_rows: number; note?: string }[] };
}

export async function getSharedReport(code: string): Promise<SharedReport | null> {
  const { data, error } = await db().rpc('get_business_report', { code });
  if (error) throw error;
  return data;
}

export type ListingReport = Pick<BusinessReport, 'month' | 'metrics' | 'with_app_stats' | 'share_code' | 'updated_at'>;

/** The owner's own reports for a claimed listing, newest first (null if they don't own it). */
export async function getMyListingReports(slug: string): Promise<ListingReport[] | null> {
  const { data, error } = await db().rpc('my_listing_reports', { listing_slug: slug });
  if (error) throw error;
  return data;
}
