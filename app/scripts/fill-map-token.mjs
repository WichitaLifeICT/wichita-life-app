// Fills the Mapbox token into the built map pages (dist/map/index.html, the guides' map dist/map/guide/, the
// directory's map dist/map/directory/, and
// beta maps under dist/beta/),
// after `expo export`. Netlify keeps the token in its MAPBOX_TOKEN setting (Site configuration →
// Environment variables), not in this repo: GitHub blocks Mapbox tokens from being pushed. It's a public
// token (pk.…) restricted to app.wichitalifeict.com. Without it the maps still work, on OpenStreetMap's tiles.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';

const PAGES = ['../dist/map/index.html', '../dist/map/guide/index.html', '../dist/map/directory/index.html', '../dist/beta/wheres-marquis/index.html'];
const token = (process.env.MAPBOX_TOKEN ?? '').trim();

if (!/^pk\.[\w-]+\.[\w-]+$/.test(token)) {
  console.warn('fill-map-token: MAPBOX_TOKEN is missing or not a public (pk.) token; the maps will use OpenStreetMap tiles.');
} else {
  for (const page of PAGES) {
    const file = new URL(page, import.meta.url);
    if (!existsSync(file)) {
      console.warn(`fill-map-token: ${page} wasn't built; nothing to do.`);
      continue;
    }
    const html = readFileSync(file, 'utf8');
    if (!html.includes('__MAPBOX_TOKEN__')) {
      console.warn(`fill-map-token: no __MAPBOX_TOKEN__ placeholder in ${page}; nothing to do.`);
      continue;
    }
    writeFileSync(file, html.replaceAll('__MAPBOX_TOKEN__', token));
    console.log(`fill-map-token: Mapbox token added to ${page}.`);
  }
}
