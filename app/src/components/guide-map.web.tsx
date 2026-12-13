import { Brand } from '@/constants/theme';

/**
 * Web version of the map at the top of a guide: the guide map page in an iframe. Its links open in a new
 * tab, and ⤢ opens the full-screen map in this tab (with a link back to the guide).
 */
export function GuideMap({ slug, height = 240 }: { slug: string; height?: number }) {
  return (
    <iframe
      src={`/map/guide/?${new URLSearchParams({ slug })}`}
      title="Map of the guide’s spots"
      loading="lazy"
      style={{ width: '100%', height, border: `2px solid ${Brand.navy}`, borderRadius: 14, display: 'block' }}
    />
  );
}
