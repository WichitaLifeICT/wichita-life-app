import { router } from 'expo-router';

import type { DirMapAction, DirPin } from '@/lib/directory';
import { openDirectionsTo } from '@/lib/event-actions';

/** A tap on a map pin's Details opens the business's page; Directions opens maps to it. */
export function runMapAction(a: DirMapAction, pins: DirPin[]) {
  const p = a.slug ? pins.find((x) => x.slug === a.slug) : undefined;
  if (!p) return;
  if (a.action === 'open') router.push({ pathname: '/biz/[slug]', params: { slug: p.slug } });
  else if (a.action === 'directions') openDirectionsTo(p.name, p.address, p.lat, p.lng);
}
