// Fills the Mapbox token into the built map page (dist/map/index.html), after `expo export`. Netlify keeps
// the token in its MAPBOX_TOKEN setting (Site configuration → Environment variables), not in this repo:
// GitHub blocks Mapbox tokens from being pushed. It's a public token (pk.…) restricted to
// app.wichitalifeict.com. Without it the map still works, on OpenStreetMap's tiles.
import { readFileSync, writeFileSync } from 'node:fs';

const file = new URL('../dist/map/index.html', import.meta.url);
const token = (process.env.MAPBOX_TOKEN ?? '').trim();
const html = readFileSync(file, 'utf8');

if (!html.includes('__MAPBOX_TOKEN__')) {
  console.warn('fill-map-token: no __MAPBOX_TOKEN__ placeholder in dist/map/index.html; nothing to do.');
} else if (!/^pk\.[\w-]+\.[\w-]+$/.test(token)) {
  console.warn('fill-map-token: MAPBOX_TOKEN is missing or not a public (pk.) token; the map will use OpenStreetMap tiles.');
} else {
  writeFileSync(file, html.replaceAll('__MAPBOX_TOKEN__', token));
  console.log('fill-map-token: Mapbox token added to the map.');
}
