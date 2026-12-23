import type { ISODate, UUID } from './types';

export type Bounds = [west: number, south: number, east: number, north: number];

export type SearchDocKind = 'title' | 'place' | 'description' | 'fact' | 'note' | 'caption' | 'song' | 'member';

/** One searchable piece of text belonging to a trip. */
export interface SearchDoc {
  tripId: UUID;
  kind: SearchDocKind;
  text: string;
  refId?: UUID;
  day?: ISODate;
}

export interface SearchHit {
  kind: SearchDocKind;
  snippet: string;
  refId?: UUID;
  day?: ISODate;
}

export interface TripMatch {
  tripId: UUID;
  score: number;
  hits: SearchHit[];
}

const WEIGHT: Record<SearchDocKind, number> = { title: 6, place: 5, member: 4, fact: 3, description: 3, note: 2, song: 2, caption: 2 };

/** Lower-case and strip accents ("Štrbské Pleso" → "strbske pleso"), keeping a map back to the original. */
export function normalizeWithMap(text: string): { norm: string; map: number[] } {
  let norm = '';
  const map: number[] = [];
  let i = 0;
  for (const ch of text) {
    const n = ch.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
    for (let k = 0; k < n.length; k++) map.push(i);
    norm += n;
    i += ch.length;
  }
  return { norm, map };
}

export const normalize = (text: string): string => normalizeWithMap(text).norm;

export function tokenize(query: string): string[] {
  return [
    ...new Set(
      normalize(query)
        .split(/[^\p{L}\p{N}]+/u)
        .filter(Boolean),
    ),
  ];
}

/** ~100 characters of `text` around the match at original index `at`, on one line. */
function snippet(text: string, at: number, length: number): string {
  const start = Math.max(0, at - 40);
  const end = Math.min(text.length, at + length + 60);
  let s = text
    .slice(start, end)
    .replace(/[*_#>`]+/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (start > 0) s = `…${s.replace(/^\S*\s/, '')}`;
  if (end < text.length) s = `${s.replace(/\s\S*$/, '')}…`;
  return s;
}

/**
 * Full-text search over trips: every word of the query must appear somewhere in the trip
 * (title, description, facts, notes, captions, songs or member names); words match
 * anywhere inside a word, without regard to case or accents.
 */
export function searchTrips(docs: SearchDoc[], query: string, maxHits = 3): TripMatch[] {
  const tokens = tokenize(query);
  if (tokens.length === 0) return [];
  const byTrip = new Map<UUID, SearchDoc[]>();
  for (const d of docs) byTrip.set(d.tripId, [...(byTrip.get(d.tripId) ?? []), d]);

  const results: TripMatch[] = [];
  for (const [tripId, tripDocs] of byTrip) {
    const found = new Set<string>();
    const scored: { hit: SearchHit; matched: number; weight: number }[] = [];
    for (const d of tripDocs) {
      const { norm, map } = normalizeWithMap(d.text);
      let first = -1;
      let firstLen = 0;
      let matched = 0;
      for (const t of tokens) {
        const pos = norm.indexOf(t);
        if (pos < 0) continue;
        matched++;
        found.add(t);
        if (first < 0 || pos < first) {
          first = pos;
          firstLen = t.length;
        }
      }
      if (matched === 0) continue;
      const at = map[first] ?? 0;
      scored.push({
        hit: { kind: d.kind, snippet: snippet(d.text, at, firstLen), refId: d.refId, day: d.day },
        matched,
        weight: WEIGHT[d.kind],
      });
    }
    if (found.size < tokens.length) continue;
    scored.sort((a, b) => b.matched - a.matched || b.weight - a.weight);
    results.push({
      tripId,
      score: scored.reduce((s, x) => s + x.matched * x.weight, 0),
      hits: scored.slice(0, maxHits).map((x) => x.hit),
    });
  }
  return results.sort((a, b) => b.score - a.score);
}

/** Grows bounds by `km` on every side (so a place search also finds photos just outside it). */
export function padBounds([w, s, e, n]: Bounds, km: number): Bounds {
  const dLat = km / 111;
  const midLat = ((s + n) / 2) * (Math.PI / 180);
  const dLon = km / (111 * Math.max(0.2, Math.cos(midLat)));
  return [w - dLon, Math.max(-90, s - dLat), e + dLon, Math.min(90, n + dLat)];
}
