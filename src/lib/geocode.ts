import { GEOCODER_URL, HOME_POINT, REVERSE_GEOCODER_URL } from '@/config';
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
 * Looks places up on OpenStreetMap (Photon). Only the query text is sent; results lean
 * towards Slovakia. Throws when offline.
 */
export async function geocodePlaces(query: string, signal?: AbortSignal): Promise<Place[]> {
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
