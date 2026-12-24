import { GEOCODER_URL, HOME_POINT, MAP_URL, REVERSE_GEOCODER_URL } from '@/config';
import {
  FEATURE_LABELS,
  matchesQuery,
  nameTokens,
  normalizeName,
  PLACES_VERSION,
  radiusKmFor,
  shardFor,
  type PlaceIndex,
  type PlaceRow,
  type TownRow,
} from '@/domain/placeIndex';
import { padBounds, type Bounds } from '@/domain/search';
import type { GeoPoint } from '@/domain/types';

/** A place found by name (mountain range, town, lake…). */
export interface Place {
  id: string;
  name: string;
  /** "mountain range · Slovakia" */
  detail: string;
  center: GeoPoint;
  bounds: Bounds;
}

interface PhotonFeature {
  geometry: { coordinates: [number, number] };
  properties: {
    osm_id?: number;
    osm_type?: string;
    osm_value?: string;
    name?: string;
    city?: string;
    county?: string;
    state?: string;
    country?: string;
    /** [west, north, east, south] */
    extent?: [number, number, number, number];
  };
}

/** Slovak names for common OpenStreetMap place types; other types are not shown. */
const PLACE_TYPES: Record<string, string> = {
  city: 'mesto',
  town: 'mesto',
  village: 'obec',
  hamlet: 'osada',
  suburb: 'mestská časť',
  neighbourhood: 'štvrť',
  locality: 'lokalita',
  island: 'ostrov',
  peak: 'vrchol',
  mountain_range: 'pohorie',
  saddle: 'sedlo',
  lake: 'jazero',
  river: 'rieka',
  water: 'vodná plocha',
  waterfall: 'vodopád',
  valley: 'dolina',
  forest: 'les',
  wood: 'les',
  national_park: 'národný park',
  nature_reserve: 'prírodná rezervácia',
  park: 'park',
  beach: 'pláž',
  cave_entrance: 'jaskyňa',
  castle: 'hrad',
  ruins: 'zrúcanina',
  church: 'kostol',
  museum: 'múzeum',
  attraction: 'atrakcia',
  viewpoint: 'vyhliadka',
  alpine_hut: 'horská chata',
  wilderness_hut: 'útulňa',
  hotel: 'hotel',
  guest_house: 'penzión',
  camp_site: 'kemp',
  restaurant: 'reštaurácia',
  cafe: 'kaviareň',
  bar: 'bar',
  pub: 'krčma',
  fast_food: 'rýchle občerstvenie',
  station: 'stanica',
  aerodrome: 'letisko',
  residential: 'ulica',
  primary: 'cesta',
  secondary: 'cesta',
  tertiary: 'cesta',
  country: 'krajina',
  state: 'kraj',
  region: 'región',
  county: 'okres',
};

/** Search radius (km) for places that come as a single point. */
function radiusKm(type: string | undefined): number {
  if (type === 'city' || type === 'town' || type === 'island') return 6;
  if (type === 'village' || type === 'suburb' || type === 'peak' || type === 'lake') return 2.5;
  return 1;
}

/**
 * Looks places up by name. With our own map files (MAP_URL): in the GeoNames index next to the
 * map, where only the first letters of one word decide which file is read. Otherwise on
 * OpenStreetMap (Photon), which gets the query text. Throws when offline.
 */
export async function geocodePlaces(query: string, signal?: AbortSignal): Promise<Place[]> {
  if (MAP_URL) return searchOwnIndex(MAP_URL, query, signal);
  const url = `${GEOCODER_URL}?q=${encodeURIComponent(query)}&limit=8&lat=${HOME_POINT.lat}&lon=${HOME_POINT.lon}`;
  const res = await fetch(url, { signal });
  if (!res.ok) throw new Error(`vyhľadávanie miest zlyhalo, ${res.status}`);
  const json = (await res.json()) as { features?: PhotonFeature[] };
  const seen = new Set<string>();
  const places: Place[] = [];
  for (const f of json.features ?? []) {
    const p = f.properties;
    if (!p.name) continue;
    const [lon, lat] = f.geometry.coordinates;
    const type = p.osm_value ? PLACE_TYPES[p.osm_value] : undefined;
    const detail = [type, p.city !== p.name ? p.city : null, p.state, p.country].filter(Boolean).join(' · ');
    const dedupe = `${p.name}|${p.country}|${Math.round(lat * 10)}|${Math.round(lon * 10)}`;
    if (seen.has(dedupe)) continue;
    seen.add(dedupe);
    const bounds: Bounds = p.extent
      ? padBounds([p.extent[0], p.extent[3], p.extent[2], p.extent[1]], 1)
      : padBounds([lon, lat, lon, lat], radiusKm(p.osm_value));
    places.push({ id: `${p.osm_type ?? ''}${p.osm_id ?? places.length}`, name: p.name, detail, center: { lat, lon }, bounds });
  }
  return places.slice(0, 5);
}

/**
 * A readable name for where a trip was ("Cortina d'Ampezzo, Veneto, Italia"), from its centre,
 * in the local language of the place (the service has no Slovak; local names suit Slovakia best).
 * The point is rounded to 2 decimals (~1 km) before it is sent. Throws when offline.
 */
export async function placeNameFor(point: GeoPoint): Promise<string | null> {
  if (MAP_URL) return ownPlaceNameFor(MAP_URL, point);
  const lat = point.lat.toFixed(2);
  const lon = point.lon.toFixed(2);
  const res = await fetch(`${REVERSE_GEOCODER_URL}?lat=${lat}&lon=${lon}&limit=1`);
  if (!res.ok) throw new Error(`vyhľadanie miesta zlyhalo, ${res.status}`);
  const json = (await res.json()) as { features?: PhotonFeature[] };
  const p = json.features?.[0]?.properties;
  if (!p) return null;
  const local = p.city ?? p.county ?? p.name;
  const parts = [local, p.state, p.country].filter((x, i, a): x is string => !!x && a.indexOf(x) === i);
  return parts.length ? parts.join(', ') : null;
}

// --- Our own GeoNames files (see src/domain/placeIndex.ts) ---

let indexPromise: Promise<{ index: PlaceIndex; split: Set<string> }> | null = null;
const shards = new Map<string, Promise<PlaceRow[]>>();

const countryNames = (() => {
  try {
    return new Intl.DisplayNames(['sk'], { type: 'region' });
  } catch {
    return null;
  }
})();
const countryName = (cc: string) => (cc ? (countryNames?.of(cc) ?? cc) : '');

async function getJson<T>(url: string, signal?: AbortSignal): Promise<T | null> {
  const res = await fetch(url, { signal });
  if (res.status === 404 || res.status === 403) return null; // no file for this prefix or cell
  if (!res.ok) throw new Error(`vyhľadávanie miest zlyhalo, ${res.status}`);
  return (await res.json()) as T;
}

function loadIndex(base: string) {
  indexPromise ??= getJson<PlaceIndex>(`${base}/places/${PLACES_VERSION}/index.json`).then((index) => {
    if (!index) throw new Error('vyhľadávanie miest nie je pripravené');
    return { index, split: new Set(index.split) };
  });
  indexPromise.catch(() => (indexPromise = null)); // retry next time (e.g. was offline)
  return indexPromise;
}

function loadShard(base: string, key: string): Promise<PlaceRow[]> {
  let p = shards.get(key);
  if (!p) {
    p = getJson<PlaceRow[]>(`${base}/places/${PLACES_VERSION}/s/${key}.json`).then((rows) => rows ?? []);
    p.catch(() => shards.delete(key));
    shards.set(key, p);
  }
  return p;
}

async function searchOwnIndex(base: string, query: string, signal?: AbortSignal): Promise<Place[]> {
  const words = nameTokens(query);
  const longest = words.reduce((a, b) => (b.length > a.length ? b : a), '');
  if (longest.length < 2) return [];
  const { index, split } = await loadIndex(base);
  const rows = await loadShard(base, shardFor(longest, split));
  signal?.throwIfAborted();
  const whole = normalizeName(query.trim());
  const exact = (r: PlaceRow) => normalizeName(r[1]) === whole || (r[2] !== '' && normalizeName(r[2]) === whole);
  return (
    rows
      .filter((r) => matchesQuery(words, r))
      // An exact name helps, but a well-known place still beats a hamlet with that exact name.
      .sort((a, b) => b[8] + (exact(b) ? 15 : 0) - (a[8] + (exact(a) ? 15 : 0)))
      .slice(0, 5)
      .map(([id, name, sk, lat, lon, code, cc, a1]) => {
        const region = index.admin1[`${cc}.${a1}`];
        const detail = [FEATURE_LABELS[code], code === 'ADM1' ? null : region, code === 'PCLI' ? null : countryName(cc)]
          .filter(Boolean)
          .join(' · ');
        return {
          id: String(id),
          name: sk || name,
          detail,
          center: { lat, lon },
          bounds: padBounds([lon, lat, lon, lat], radiusKmFor(code)),
        };
      })
  );
}

/** Nearest town or village to `point` (a bigger one wins when it is almost as near). */
async function ownPlaceNameFor(base: string, point: GeoPoint): Promise<string | null> {
  const { index } = await loadIndex(base);
  const la = Math.floor(point.lat);
  const lo = Math.floor(point.lon);
  const cells = [];
  for (const dLa of [-1, 0, 1]) for (const dLo of [-1, 0, 1]) cells.push(`${la + dLa}_${lo + dLo}`);
  const rows = (await Promise.all(cells.map((c) => getJson<TownRow[]>(`${base}/places/${PLACES_VERSION}/r/${c}.json`)))).flatMap(
    (r) => r ?? [],
  );
  const cosLat = Math.cos((point.lat * Math.PI) / 180);
  let best: TownRow | null = null;
  let bestCost = Infinity;
  for (const row of rows) {
    const km = Math.hypot(row[2] - point.lat, (row[3] - point.lon) * cosLat) * 111;
    if (km > 40) continue;
    // A town of 10 000 "costs" like a hamlet about 2.5× nearer.
    const cost = km / (1 + Math.log10(1 + row[6]) / 2.5);
    if (cost < bestCost) {
      bestCost = cost;
      best = row;
    }
  }
  if (!best) return null;
  const [name, sk, , , cc, a1] = best;
  const parts = [sk || name, index.admin1[`${cc}.${a1}`], countryName(cc)];
  return parts.filter((x, i, a): x is string => !!x && a.indexOf(x) === i).join(', ');
}
