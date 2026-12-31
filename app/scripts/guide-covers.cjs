/* global __dirname */
// Guide and Spotlight cover images (1200×632, app/public/press/<file>.jpg), all in one style: a gold-framed card,
// "Wichita Life" in script, the title and a line under it, and emoji on the right. The card's color says what kind
// of guide it is (owner, Dec 24, 2026):
//   food      deep red    places to eat and drink
//   activity  green       things to do and places to go
//   events    navy        what's on: seasons, holidays, a month's events
//   spotlight blue        a Wichitan, business or group; their photo or logo stands in for the emoji
//
// Add or change a cover in COVERS below, then from app/:
//   NODE_PATH=$(npm root -g) node scripts/guide-covers.cjs [file ...]      (no files: all of them)
// It needs Playwright (preinstalled in the cloud sessions) and the fonts in node_modules/@expo-google-fonts.
// A Spotlight photo goes in public/press/people/ and is named in `photo`; until there is one, its emoji is used.

const path = require('path');
const fs = require('fs');
const os = require('os');
const { chromium } = require('playwright');

const THEMES = {
  food: { card: '#7A2C31', page: '#5C2026', dots: '#7d3a40', sub: '#F6D9D2' },
  activity: { card: '#1F5238', page: '#173F2B', dots: '#2c5c43', sub: '#D3EBDC' },
  events: { card: '#15294A', page: '#15284B', dots: '#2a3d63', sub: '#C9D7F2' },
  spotlight: { card: '#2D5291', page: '#223F72', dots: '#3a5c96', sub: '#D9E5F8' },
};

const COVERS = [
  { file: 'january-2027', theme: 'events', title: ['January in', 'Wichita'], sub: 'What to expect in 2027: games, shows and more', emoji: ['🏒', '🎭'] },
  { file: 'open-on-christmas-2026', theme: 'events', title: ['Open on', 'Christmas'], sub: 'Food, movies & things to do, Dec. 24–25', emoji: ['🎄', '🍽️'] },
  { file: 'new-years-eve-2026', theme: 'events', title: ['New Year’s Eve', 'in Wichita'], sub: 'Parties, shows, family countdowns & Jan. 1', emoji: ['🎆', '🥂'] },
  { file: 'cocktail-bars', theme: 'food', title: ['Best Cocktail', 'Bars'], sub: 'Speakeasies, tiki, martinis and more in Wichita', emoji: ['🥃', '🍸'] },
  { file: 'holiday-pop-up-bars', theme: 'food', title: ['Holiday Pop-Up', 'Bars'], sub: 'Wichita’s themed Christmas bars, 2026', emoji: ['🎄', '🍸'] },
  { file: 'coffee-shops', theme: 'food', title: ['Local Coffee', 'Shops'], sub: 'Wichita’s own cafés and roasters', emoji: ['☕', '🥐'] },
  { file: 'pizza', theme: 'food', title: ['Best Local', 'Pizza'], sub: 'Wichita’s own pizzerias, from Delano to Derby', emoji: ['🍕', '🧀'] },
  { file: 'pizza-styles', theme: 'food', title: ['Wichita Pizza,', 'Style by Style'], sub: 'Neapolitan, New York, Detroit, tavern & more', emoji: ['🍕', '🔥'] },
  { file: 'gluten-free', theme: 'food', title: ['Gluten-Free', 'in Wichita'], sub: 'Bakeries, GF pizza crusts & menus that mark it', emoji: ['🌾', '🧁'] },
  { file: 'winter-break-kids-2026', theme: 'activity', title: ['Winter Break', 'with Kids'], sub: 'Skating, museums & indoor fun, Dec. 21–Jan. 4', emoji: ['⛸️', '🧤'] },
  { file: 'gift-guide-2026', theme: 'activity', title: ['Experience', 'Gift Guide 2026'], sub: 'Shows, classes, spa days, staycations & more', emoji: ['🎁', '🎟️'] },
  { file: 'live-music', theme: 'activity', title: ['Live Music', 'in Wichita'], sub: 'Venues, bars & where to hear a band', emoji: ['🎸', '🎤'] },
  {
    file: 'spotlight-hips-brent', theme: 'spotlight', brand: 'Wichita Life Spotlight',
    title: ['Brent of Hidden', 'In Plain Sight'], sub: 'Treasure hunts, local shout-outs and Brent’s family favorites',
    emoji: ['🔎', '🍽️'], photo: 'people/hips-ks.jpg', zoom: 1.12, // the logo is a circle on black: fill the frame with it
  },
];

const FONTS = path.join(__dirname, '..', 'node_modules', '@expo-google-fonts');
const PRESS = path.join(__dirname, '..', 'public', 'press');
const esc = (s) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

function page(c) {
  const t = THEMES[c.theme];
  const photo = c.photo && fs.existsSync(path.join(PRESS, c.photo)) ? `file://${path.join(PRESS, c.photo)}` : null;
  const art = photo
    ? `<div class="photo" style="background-image:url('${photo}');background-size:${c.zoom ? `${c.zoom * 100}%` : 'cover'}"></div>`
    : `<div class="e">${c.emoji.map(esc).join('<br>')}</div>`;
  return `<!doctype html><html><head><meta charset="utf-8"><style>
@font-face{font-family:P;src:url(file://${FONTS}/poppins/700Bold/Poppins_700Bold.ttf);font-weight:700}
@font-face{font-family:P;src:url(file://${FONTS}/poppins/600SemiBold/Poppins_600SemiBold.ttf);font-weight:600}
@font-face{font-family:C;src:url(file://${FONTS}/caveat-brush/400Regular/CaveatBrush_400Regular.ttf)}
html,body{margin:0;width:1200px;height:632px;background:${t.page};background-image:radial-gradient(${t.dots} 1.4px,transparent 1.4px);background-size:22px 22px}
.card{position:absolute;left:70px;top:70px;width:1060px;height:492px;border:4px solid #F4BE6E;border-radius:26px;background:${t.card};box-sizing:border-box}
.brand{position:absolute;left:70px;top:96px;font-family:C;font-size:46px;color:#F4BE6E}
.t{position:absolute;left:70px;top:158px;width:700px;font-family:P;font-weight:700;font-size:72px;line-height:1.1;color:#FFF8EE;white-space:nowrap}
.s{position:absolute;left:70px;top:350px;width:720px;font-family:P;font-weight:600;font-size:28px;line-height:1.3;color:${t.sub}}
.e{position:absolute;right:66px;top:42px;font-size:148px;line-height:1.18;text-align:center;font-family:'Noto Color Emoji'}
.photo{position:absolute;right:62px;top:92px;width:300px;height:300px;border-radius:50%;border:6px solid #F4BE6E;background-size:cover;background-position:center}
</style></head><body><div class="card"><div class="brand">${esc(c.brand || 'Wichita Life')}</div>
<div class="t">${c.title.map(esc).join('<br>')}</div><div class="s">${esc(c.sub)}</div>${art}</div></body></html>`;
}

(async () => {
  const only = process.argv.slice(2);
  const covers = only.length ? COVERS.filter((c) => only.includes(c.file)) : COVERS;
  const browser = await chromium.launch();
  const tab = await browser.newPage({ viewport: { width: 1200, height: 632 } });
  // Loaded from a file so the page may read the font files next to it.
  const tmp = path.join(os.tmpdir(), 'wl-guide-cover.html');
  for (const c of covers) {
    fs.writeFileSync(tmp, page(c));
    await tab.goto(`file://${tmp}`, { waitUntil: 'load' });
    await tab.evaluate(() => document.fonts.ready);
    await tab.screenshot({ path: path.join(PRESS, `${c.file}.jpg`), type: 'jpeg', quality: 88 });
    console.log(`press/${c.file}.jpg (${c.theme})`);
  }
  await browser.close();
})();
