import { distanceKm } from './geo';
import type { DayTrack } from './timeline';
import type { GeoPoint } from './types';

export type TrackPoint = DayTrack['points'][number];

/** A day reduced to one centre (where the day "happened") and excursions branching off it. */
export interface DayHub {
  day: DayTrack['day'];
  index: number;
  center: GeoPoint;
  /** Places close to the centre (the town, the hut…). */
  near: TrackPoint[];
  /** Excursions such as hikes: runs of consecutive places away from the centre, in time order. */
  branches: TrackPoint[][];
}

/** A place counts as an excursion when it is farther than this from the day's centre… */
export const BRANCH_MIN_KM = 1;
/** …and farther than twice the distance of the closest 30 % of the day's places (so a city day doesn't sprout branches). */
const BRANCH_SPREAD = 2;
const CORE_SHARE = 0.3;
const MIN_WEIGHT_MIN = 10;
/** A gap between two photos counts for at most 3 hours. */
const MAX_GAP_MIN = 180;
/** The day's first and last places are usually where you slept: they count as 3 extra hours. */
const NIGHT_MIN = 180;

/**
 * Weight of each place in minutes: half the time since the previous photo or note plus
 * half the time until the next one (each gap up to 3 h), and extra for the first and last
 * place of the day. Places where the day was spent count more than a burst of trail photos.
 */
export function placeWeights(points: TrackPoint[]): number[] {
  const gap = (a: TrackPoint | undefined, b: TrackPoint | undefined) => {
    if (!a?.at || !b?.at) return 0;
    const min = (Date.parse(b.at) - Date.parse(a.at)) / 60000;
    return Number.isFinite(min) ? Math.min(MAX_GAP_MIN, Math.max(0, min)) : 0;
  };
  return points.map((p, i) => {
    const night = (i === 0 ? NIGHT_MIN : 0) + (i === points.length - 1 ? NIGHT_MIN : 0);
    return Math.max(MIN_WEIGHT_MIN, gap(points[i - 1], p) / 2 + gap(p, points[i + 1]) / 2 + night);
  });
}

/**
 * The day's centre: a weighted mean of its places. It is refined a few times, giving
 * far-away places less pull each round, so one long hike doesn't drag the centre into
 * the middle of nowhere (it settles where most of the day's time was spent).
 */
export function dayCenter(points: GeoPoint[], weights: number[]): GeoPoint | null {
  if (points.length === 0) return null;
  const mean = (w: number[]): GeoPoint => {
    let sum = 0;
    let lat = 0;
    let lon = 0;
    points.forEach((p, i) => {
      sum += w[i]!;
      lat += p.lat * w[i]!;
      lon += p.lon * w[i]!;
    });
    return { lat: lat / sum, lon: lon / sum };
  };
  let c = mean(weights);
  for (let k = 0; k < 30; k++) {
    // 200 m floor: places at the centre don't get infinite pull.
    c = mean(points.map((p, i) => weights[i]! / Math.max(0.2, distanceKm(p, c))));
  }
  return c;
}

/** One hub per day that has geotagged places. */
export function buildDayHubs(tracks: DayTrack[]): DayHub[] {
  return tracks.flatMap((t) => {
    const center = dayCenter(
      t.points.map((p) => p.location),
      placeWeights(t.points),
    );
    if (!center) return [];
    const dist = t.points.map((p) => distanceKm(p.location, center));
    const sorted = [...dist].sort((a, b) => a - b);
    const core = sorted[Math.floor((sorted.length - 1) * CORE_SHARE)]!;
    const reach = Math.max(BRANCH_MIN_KM, BRANCH_SPREAD * core);
    const near: TrackPoint[] = [];
    const branches: TrackPoint[][] = [];
    let run: TrackPoint[] = [];
    t.points.forEach((p, i) => {
      if (dist[i]! > reach) {
        run.push(p);
        return;
      }
      near.push(p);
      if (run.length) branches.push(run);
      run = [];
    });
    if (run.length) branches.push(run);
    return [{ day: t.day, index: t.index, center, near, branches }];
  });
}
