/**
 * Builds the place-search files (see src/domain/placeIndex.ts) from GeoNames dumps.
 *
 *   npm run map:places -- <geonames folder> <map folder>
 *
 * The GeoNames folder needs allCountries.zip, alternateNamesV2.zip and admin1CodesASCII.txt from
 * https://download.geonames.org/export/dump/ (CC BY 4.0). Writes <map folder>/places/v1/, which
 * must not exist yet.
 */
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createInterface } from 'node:readline';

import { FEATURE_LABELS, nameTokens, PLACES_VERSION, type PlaceIndex, type PlaceRow, type TownRow } from '../../src/domain/placeIndex';

/** Same area as the map extract: [west, south, east, north]. */
const BBOX = [-25, 34, 45, 72] as const;
/** Most places in one prefix file before it is split by the next letter. */
const SHARD_LIMIT = 2000;
/** How many of the best places a split prefix file still keeps (for short queries). */
const SPLIT_TOP = 300;
/** Towns and villages used for "place name for a point". */
const TOWN_CODES = new Set(['PPLC', 'PPLA', 'PPLA2', 'PPLA3', 'PPLA4', 'PPL', 'PPLS', 'PPLF']);

const WEIGHT: Record<string, number> = {
  PCLI: 100,
  PPLC: 60,
  ADM1: 45,
  MTS: 40,
  PPLA: 30,
  PPLA2: 18,
  RGN: 15,
  GLCR: 15,
  LK: 14,
  ISL: 14,
  PRK: 14,
  PK: 12,
  MT: 10,
  CSTL: 10,
  CAVE: 10,
  WTRF: 10,
  PASS: 9,
  VAL: 8,
  RSV: 8,
  HUT: 8,
  STM: 4,
  HLL: 2,
};
/** Searching from Slovakia: nearby countries first among equals. */
const HOME_BOOST: Record<string, number> = { SK: 12, CZ: 6, AT: 4, HU: 4, PL: 4 };

function lines(zip: string, member: string) {
  const child = spawn('unzip', ['-p', zip, member], { stdio: ['ignore', 'pipe', 'inherit'] });
  return createInterface({ input: child.stdout, crlfDelay: Infinity });
}

const round = (x: number) => Math.round(x * 1e4) / 1e4;

async function main() {
  const [src, out] = process.argv.slice(2);
  if (!src || !out) throw new Error('usage: build-places <geonames folder> <map folder>');
  const dest = join(out, 'places', PLACES_VERSION);
  if (existsSync(dest)) throw new Error(`${dest} exists already; choose a new map folder or move it away`);

  // 1. Slovak names.
  const sk = new Map<number, { name: string; preferred: boolean }>();
  for await (const line of lines(join(src, 'alternateNamesV2.zip'), 'alternateNamesV2.txt')) {
    const c = line.split('\t');
    if (c[2] !== 'sk' || c[6] === '1' || c[7] === '1' || c[9]) continue; // colloquial, historic, dated
    const id = Number(c[1]);
    const preferred = c[4] === '1';
    const had = sk.get(id);
    if (!had || (preferred && !had.preferred)) sk.set(id, { name: c[3]!, preferred });
  }
  console.log('Slovak names:', sk.size);

  // 2. Places in the map's area.
  const places: PlaceRow[] = [];
  const towns: TownRow[] = [];
  let read = 0;
  for await (const line of lines(join(src, 'allCountries.zip'), 'allCountries.txt')) {
    if (++read % 2_000_000 === 0) console.log('  read', read);
    const c = line.split('\t');
    const code = c[7]!;
    if (!(code in FEATURE_LABELS)) continue;
    const lat = Number(c[4]);
    const lon = Number(c[5]);
    if (lon < BBOX[0] || lat < BBOX[1] || lon > BBOX[2] || lat > BBOX[3]) continue;
    const id = Number(c[0]);
    const name = c[1]!;
    const skName = sk.get(id)?.name ?? '';
    const slovak = skName && skName !== name ? skName : '';
    const cc = c[8] ?? '';
    const a1 = c[10] ?? '';
    const pop = Number(c[14]) || 0;
    const score = Math.round((WEIGHT[code] ?? 5) + Math.log10(1 + pop) * 8 + (HOME_BOOST[cc] ?? 0) + (slovak ? 3 : 0));
    places.push([id, name, slovak, round(lat), round(lon), code, cc, a1, score]);
    if (TOWN_CODES.has(code)) towns.push([name, slovak, round(lat), round(lon), cc, a1, pop]);
  }
  console.log('places:', places.length, 'towns:', towns.length);

  // 3. Region names.
  const admin1: Record<string, string> = {};
  for (const line of readFileSync(join(src, 'admin1CodesASCII.txt'), 'utf8').split('\n')) {
    const [key, name, , id] = line.split('\t');
    if (key && name) admin1[key] = sk.get(Number(id))?.name ?? name;
  }

  // 4. Prefix files: every word of a place's names (≥ 2 letters) files it under its first letters.
  const byKey = new Map<string, Set<PlaceRow>>();
  const words = new Map<PlaceRow, string[]>();
  for (const p of places) {
    const w = [...new Set([...nameTokens(p[1]), ...nameTokens(p[2])])].filter((t) => t.length >= 2);
    words.set(p, w);
    for (const t of w) {
      const key = t.slice(0, 2);
      let set = byKey.get(key);
      if (!set) byKey.set(key, (set = new Set()));
      set.add(p);
    }
  }
  const split: string[] = [];
  const files = new Map<string, PlaceRow[]>();
  const place = (key: string, rows: Set<PlaceRow>) => {
    if (rows.size <= SHARD_LIMIT || key.length >= 8) {
      files.set(key, [...rows]);
      return;
    }
    split.push(key);
    files.set(key, [...rows].sort((a, b) => b[8] - a[8]).slice(0, SPLIT_TOP));
    const children = new Map<string, Set<PlaceRow>>();
    for (const p of rows)
      for (const t of words.get(p)!) {
        if (!t.startsWith(key) || t.length <= key.length) continue;
        const child = t.slice(0, key.length + 1);
        let set = children.get(child);
        if (!set) children.set(child, (set = new Set()));
        set.add(p);
      }
    for (const [child, set] of children) place(child, set);
  };
  for (const [key, rows] of byKey) place(key, rows);

  mkdirSync(join(dest, 's'), { recursive: true });
  mkdirSync(join(dest, 'r'), { recursive: true });
  let bytes = 0;
  for (const [key, rows] of files) {
    const json = JSON.stringify(rows.sort((a, b) => b[8] - a[8]));
    bytes += json.length;
    writeFileSync(join(dest, 's', `${key}.json`), json);
  }

  // 5. Town cells for "place name for a point".
  const cells = new Map<string, TownRow[]>();
  for (const t of towns) {
    const key = `${Math.floor(t[2])}_${Math.floor(t[3])}`;
    let list = cells.get(key);
    if (!list) cells.set(key, (list = []));
    list.push(t);
  }
  for (const [key, list] of cells) writeFileSync(join(dest, 'r', `${key}.json`), JSON.stringify(list));

  const index: PlaceIndex = { version: PLACES_VERSION, built: new Date().toISOString(), split: split.sort(), admin1 };
  writeFileSync(join(dest, 'index.json'), JSON.stringify(index));
  console.log(
    `wrote ${files.size} prefix files (${(bytes / 1e6).toFixed(0)} MB, largest split chain ${Math.max(...split.map((s) => s.length))}),`,
    `${cells.size} town cells, ${split.length} split prefixes →`,
    dest,
  );
}

main().catch((e: unknown) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
