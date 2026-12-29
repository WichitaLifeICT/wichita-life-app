// Businesses for the directory from OpenStreetMap (via the Overpass API): shops, services, health care, things to
// do. Food places come from sync-places (_shared/places.ts) and are left out here. Each OpenStreetMap tag maps to a
// directory category slug (public.directory_categories); anything unmapped is skipped and counted, so the map can grow.

/** The Wichita metro: Goddard to Andover, Derby to Valley Center. */
export const DIRECTORY_BBOX = '37.50,-97.62,37.87,-97.06';

export const DIRECTORY_QUERY = `[out:json][timeout:170][bbox:${DIRECTORY_BBOX}];
(
  nwr["shop"]["name"];
  nwr["craft"~"^(brewery|winery|distillery|plumber|electrician|hvac|carpenter|roofer|painter|builder|gardener|cleaning|floorer|tiler|glaziery|locksmith)$"]["name"];
  nwr["office"~"^(insurance|estate_agent|lawyer|accountant|tax_advisor|coworking)$"]["name"];
  nwr["amenity"~"^(dentist|doctors|clinic|pharmacy|veterinary|bank|car_wash|bar|nightclub|cinema|theatre|arts_centre|events_venue|childcare|kindergarten|music_school|dancing_school)$"]["name"];
  nwr["leisure"~"^(fitness_centre|sports_centre|bowling_alley|amusement_arcade|escape_game|trampoline_park|miniature_golf|golf_course|ice_rink|dance)$"]["name"];
  nwr["healthcare"~"^(dentist|doctor|clinic|centre|optometrist|pharmacy|alternative|physiotherapist)$"]["name"];
  nwr["tourism"~"^(museum|gallery)$"]["name"];
);
out center tags;`;

export type OsmElement = {
  type: string;
  id: number;
  lat?: number;
  lon?: number;
  center?: { lat: number; lon: number };
  tags?: Record<string, string>;
};

const SHOP: Record<string, string> = {
  clothes: 'boutiques-clothing', boutique: 'boutiques-clothing', fashion: 'boutiques-clothing', shoes: 'boutiques-clothing',
  bag: 'boutiques-clothing', fashion_accessories: 'boutiques-clothing', bridal: 'boutiques-clothing',
  gift: 'gifts-home', interior_decoration: 'gifts-home', houseware: 'gifts-home', furniture: 'gifts-home', art: 'gifts-home',
  craft: 'gifts-home', fabric: 'gifts-home', toys: 'gifts-home', games: 'gifts-home', stationery: 'gifts-home',
  party: 'gifts-home', frame: 'gifts-home', candles: 'gifts-home', kitchen: 'gifts-home',
  books: 'bookstores',
  second_hand: 'thrift-vintage', charity: 'thrift-vintage', antiques: 'thrift-vintage',
  jewelry: 'jewelry', watches: 'jewelry',
  florist: 'florists',
  garden_centre: 'garden-centers',
  sports: 'sporting-goods', outdoor: 'sporting-goods', bicycle: 'sporting-goods', golf: 'sporting-goods', hunting: 'sporting-goods',
  supermarket: 'specialty-food-grocery', grocery: 'specialty-food-grocery', greengrocer: 'specialty-food-grocery',
  butcher: 'specialty-food-grocery', deli: 'specialty-food-grocery', cheese: 'specialty-food-grocery',
  seafood: 'specialty-food-grocery', health_food: 'specialty-food-grocery', spices: 'specialty-food-grocery',
  farm: 'specialty-food-grocery', tea: 'specialty-food-grocery',
  coffee: 'coffee-shops',
  bakery: 'bakeries-desserts', pastry: 'bakeries-desserts', confectionery: 'bakeries-desserts', chocolate: 'bakeries-desserts',
  alcohol: 'liquor-stores', wine: 'liquor-stores', beverages: 'liquor-stores',
  hairdresser: 'salons-barbershops', barber: 'salons-barbershops',
  massage: 'spas-massage', cosmetics: 'spas-massage',
  tattoo: 'tattoo', piercing: 'tattoo',
  optician: 'eye-care',
  chemist: 'pharmacies',
  pet: 'pet-stores', pet_grooming: 'pet-grooming-boarding',
  car_repair: 'auto-repair', car_parts: 'auto-repair',
  tyres: 'tires',
  car: 'car-dealerships',
};
const AMENITY: Record<string, string> = {
  dentist: 'dentists', doctors: 'doctors-clinics', clinic: 'doctors-clinics', pharmacy: 'pharmacies',
  veterinary: 'veterinarians', bank: 'banks-credit-unions', car_wash: 'car-washes',
  bar: 'bars-breweries', nightclub: 'bars-breweries', cinema: 'movie-theaters',
  theatre: 'event-venues', arts_centre: 'arts-classes', events_venue: 'event-venues',
  childcare: 'childcare-schools', kindergarten: 'childcare-schools',
  music_school: 'arts-classes', dancing_school: 'arts-classes',
};
const LEISURE: Record<string, string> = {
  fitness_centre: 'gyms-fitness', sports_centre: 'pickleball-sports', bowling_alley: 'bowling-arcades',
  amusement_arcade: 'bowling-arcades', escape_game: 'bowling-arcades', trampoline_park: 'jump-climb',
  miniature_golf: 'mini-golf-go-karts', golf_course: 'golf', ice_rink: 'skating', dance: 'arts-classes',
};
const HEALTHCARE: Record<string, string> = {
  dentist: 'dentists', doctor: 'doctors-clinics', clinic: 'doctors-clinics', centre: 'doctors-clinics',
  optometrist: 'eye-care', pharmacy: 'pharmacies', physiotherapist: 'doctors-clinics',
};
const OFFICE: Record<string, string> = {
  insurance: 'insurance', estate_agent: 'real-estate', lawyer: 'legal', accountant: 'accounting',
  tax_advisor: 'accounting', coworking: 'coworking',
};
const CRAFT: Record<string, string> = {
  brewery: 'bars-breweries', winery: 'bars-breweries', distillery: 'bars-breweries',
  plumber: 'plumbing-hvac', electrician: 'plumbing-hvac', hvac: 'plumbing-hvac',
  carpenter: 'contractors', roofer: 'contractors', painter: 'contractors', builder: 'contractors', floorer: 'contractors',
  tiler: 'contractors', glaziery: 'contractors', locksmith: 'contractors',
  gardener: 'landscaping', cleaning: 'cleaning',
};

// Never listed: CBD and cannabis (owner's rule for gift guides, kept here too), vape and adult shops.
const NEVER = /\b(cbd|cannabis|hemp|kratom|vape|vapor|smoke shop|adult|erotic)\b/i;
const NEVER_SHOP = new Set(['cannabis', 'e-cigarette', 'tobacco', 'erotic', 'pawn', 'weapons']);
// Not businesses people browse for: care homes and apartments (tagged as clinics or offices), and a big store's
// garden department (the store itself is listed).
const NOT_A_LISTING = /\b(nursing|retirement|assisted living|senior living|apartments?)\b|^(walmart|lowe'?s|(the )?home depot) garden cent(er|re)$/i;

/** The directory category for an OpenStreetMap place, or null to skip it (with the tag that was unmapped). */
export function categoryFor(t: Record<string, string>): { slug: string | null; unmapped?: string } {
  if (t.shop) {
    if (NEVER_SHOP.has(t.shop)) return { slug: null };
    if (t.shop === 'beauty') return { slug: /nail/i.test(t.beauty ?? '') ? 'nail-salons' : 'spas-massage' };
    return SHOP[t.shop] ? { slug: SHOP[t.shop] } : { slug: null, unmapped: `shop=${t.shop}` };
  }
  if (t.amenity && AMENITY[t.amenity]) return { slug: AMENITY[t.amenity] };
  if (t.leisure && LEISURE[t.leisure]) {
    if (t.leisure === 'fitness_centre' && /yoga|pilates/i.test(t.sport ?? '')) return { slug: 'yoga-pilates' };
    return { slug: LEISURE[t.leisure] };
  }
  if (t.healthcare === 'alternative') {
    return /chiropract/i.test(t['healthcare:speciality'] ?? '') ? { slug: 'chiropractors' } : { slug: null, unmapped: 'healthcare=alternative' };
  }
  if (t.healthcare && HEALTHCARE[t.healthcare]) return { slug: HEALTHCARE[t.healthcare] };
  if (t.office && OFFICE[t.office]) return { slug: OFFICE[t.office] };
  if (t.craft && CRAFT[t.craft]) return { slug: CRAFT[t.craft] };
  if (t.tourism === 'museum' || t.tourism === 'gallery') return { slug: 'museums' };
  return { slug: null, unmapped: Object.keys(t).find((k) => ['shop', 'amenity', 'leisure', 'healthcare', 'office', 'craft', 'tourism'].includes(k)) };
}

export type BusinessRow = {
  osm_id: string;
  name: string;
  category: string;
  address: string | null;
  lat: number | null;
  lng: number | null;
  website: string | null;
  phone: string | null;
  opening_hours: string | null;
  brand: string | null;
  branded: boolean;
};

/** "123 N Main St, Andover, KS 67002"; Wichita is implied when OpenStreetMap leaves the city out. */
function addressOf(t: Record<string, string>) {
  const street = [t['addr:housenumber'], t['addr:street']].filter(Boolean).join(' ');
  if (!street) return null;
  const city = t['addr:city'] || 'Wichita';
  const zip = t['addr:postcode'] ? ` ${t['addr:postcode'].slice(0, 5)}` : '';
  return `${street}, ${city}, KS${zip}`;
}

export function parseBusinesses(json: { elements?: OsmElement[] }) {
  const rows: BusinessRow[] = [];
  const unmapped = new Map<string, number>();
  let skipped = 0;
  for (const el of json.elements ?? []) {
    const t = el.tags ?? {};
    const name = (t.name ?? '').trim();
    if (!name || name.length > 120) continue;
    if (/\b(closed|permanently closed)\b/i.test(name) || t.opening_hours === 'closed' || t['disused:shop'] || t['disused:amenity']) continue;
    if (NEVER.test(name) || NEVER.test(t.shop ?? '') || NOT_A_LISTING.test(name)) { skipped++; continue; }
    const { slug, unmapped: tag } = categoryFor(t);
    if (!slug) {
      if (tag) unmapped.set(tag, (unmapped.get(tag) ?? 0) + 1);
      skipped++;
      continue;
    }
    const point = el.center ?? (el.lat != null && el.lon != null ? { lat: el.lat, lon: el.lon } : null);
    const website = t.website ?? t['contact:website'] ?? null;
    rows.push({
      osm_id: `${el.type}/${el.id}`,
      name,
      category: slug,
      address: addressOf(t),
      lat: point?.lat ?? null,
      lng: point?.lon ?? null,
      website: website && /^https?:\/\//.test(website) ? website : null,
      phone: t.phone ?? t['contact:phone'] ?? null,
      opening_hours: t.opening_hours ?? null,
      brand: t.brand ?? null,
      branded: Boolean(t.brand || t['brand:wikidata']),
    });
  }
  return { rows, unmapped, skipped };
}
