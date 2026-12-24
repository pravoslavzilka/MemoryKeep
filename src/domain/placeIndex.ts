/**
 * Place search without a search server: GeoNames places, prepared once by
 * scripts/map/build-places.ts into small static JSON files next to the map.
 *
 *   places/v1/index.json         which name prefixes are split further, region names
 *   places/v1/s/<prefix>.json    places with a name word starting with <prefix>
 *   places/v1/r/<lat>_<lon>.json towns and villages in a 1°×1° cell (place name for a point)
 *
 * Only the first letters of a typed word decide which file is read, so the search text
 * itself never leaves the device.
 */

export const PLACES_VERSION = 'v1';

/** [geonameId, name, Slovak name or '', lat, lon, feature code, country code, admin1 code, score] */
export type PlaceRow = [number, string, string, number, number, string, string, string, number];

/** [name, Slovak name or '', lat, lon, country code, admin1 code, population] */
export type TownRow = [string, string, number, number, string, string, number];

export interface PlaceIndex {
  version: string;
  built: string;
  /** Prefixes whose file holds only the top places; longer prefixes have their own files. */
  split: string[];
  /** "SK.02" → region name (Slovak where GeoNames has it). */
  admin1: Record<string, string>;
}

const SPECIAL: Record<string, string> = { ß: 'ss', ł: 'l', ø: 'o', æ: 'ae', œ: 'oe', đ: 'd', ð: 'd', þ: 'th', ı: 'i', ħ: 'h' };

/** Lowercase, no accents, Latin letters and digits only. */
export function normalizeName(s: string): string {
  return s
    .toLowerCase()
    .replace(/[ßłøæœđðþıħ]/g, (c) => SPECIAL[c] ?? c)
    .normalize('NFD')
    .replace(/\p{M}/gu, '');
}

/** The words of a name, normalized ("Štrbské Pleso" → ["strbske", "pleso"]). */
export function nameTokens(s: string): string[] {
  return normalizeName(s)
    .split(/[^a-z0-9]+/)
    .filter((t) => t.length > 0);
}

/** Which prefix file holds places with a word starting with `token`. */
export function shardFor(token: string, split: ReadonlySet<string>): string {
  let key = token.slice(0, 2);
  while (split.has(key) && token.length > key.length) key = token.slice(0, key.length + 1);
  return key;
}

/** Whether every query word starts some word of the place's names. */
export function matchesQuery(queryTokens: string[], row: PlaceRow): boolean {
  const words = [...nameTokens(row[1]), ...nameTokens(row[2])];
  return queryTokens.every((q) => words.some((w) => w.startsWith(q)));
}

/** Slovak words for GeoNames feature codes (only codes that the index contains). */
export const FEATURE_LABELS: Record<string, string> = {
  PCLI: 'krajina',
  ADM1: 'kraj',
  PPLC: 'hlavné mesto',
  PPLA: 'mesto',
  PPLA2: 'mesto',
  PPLA3: 'obec',
  PPLA4: 'obec',
  PPL: 'obec',
  PPLX: 'mestská časť',
  PPLS: 'obec',
  PPLF: 'osada',
  PPLL: 'lokalita',
  MTS: 'pohorie',
  MT: 'vrch',
  PK: 'vrchol',
  PKS: 'vrcholy',
  HLL: 'kopec',
  PASS: 'sedlo',
  VAL: 'dolina',
  GRGE: 'tiesňava',
  ISL: 'ostrov',
  ISLS: 'ostrovy',
  PEN: 'polostrov',
  CAPE: 'mys',
  LK: 'jazero',
  LKS: 'jazerá',
  RSV: 'vodná nádrž',
  WTRF: 'vodopád',
  GLCR: 'ľadovec',
  BAY: 'záliv',
  STM: 'rieka',
  PRK: 'park',
  RESN: 'prírodná rezervácia',
  RGN: 'región',
  CSTL: 'hrad',
  RUIN: 'zrúcanina',
  HUT: 'horská chata',
  MUS: 'múzeum',
  MNST: 'kláštor',
  CAVE: 'jaskyňa',
  AIRP: 'letisko',
};

/** How far around a single point to look for photos (km), by feature code. */
export function radiusKmFor(code: string, population = 0): number {
  if (code === 'PCLI') return 200;
  if (code === 'ADM1' || code === 'MTS' || code === 'RGN') return 30;
  if (code === 'PPLC' || population > 200_000) return 10;
  if (code.startsWith('PPL')) return population > 20_000 ? 6 : 2.5;
  if (code === 'ISL' || code === 'LK' || code === 'RSV' || code === 'PRK' || code === 'RESN' || code === 'STM') return 5;
  if (code === 'VAL' || code === 'GLCR') return 4;
  return 1.5;
}
