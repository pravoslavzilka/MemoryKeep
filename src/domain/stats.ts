import { centroid, distanceKm } from './geo';
import { compareInstants, localDay } from './time';
import type { GeoPoint, ISODate, UUID } from './types';

/** What one member added to one trip. */
export interface Contribution {
  tripId: UUID;
  personId: UUID;
  photos: number;
  videos: number;
  notes: number;
  /** Notes with a place + photo locations set by hand. */
  places: number;
  /** Songs added. */
  songs: number;
}

/** A photo, video or note, reduced to when and where. */
export interface StatItem {
  tripId: UUID;
  at: string | null;
  tz: number | null;
  lat: number | null;
  lon: number | null;
  kind: 'photo' | 'video' | 'note';
}

export interface StatTrip {
  id: UUID;
  startDate: ISODate | null;
  endDate: ISODate | null;
}

export interface MemberStat {
  personId: UUID;
  trips: number;
  photos: number;
  videos: number;
  notes: number;
  places: number;
  songs: number;
  /** Activity score: every photo/video 1, note 3, place 2, song 1. */
  score: number;
}

export interface Overview {
  trips: number;
  days: number;
  photos: number;
  videos: number;
  notes: number;
  songs: number;
  /** Distance along all trips' places in time order. */
  km: number;
  /** Members by activity, most active first. */
  members: MemberStat[];
  mostTravelled: MemberStat | null;
  longestTrip: { tripId: UUID; days: number } | null;
  biggestTrip: { tripId: UUID; items: number } | null;
  busiestDay: { tripId: UUID; day: ISODate; count: number } | null;
  topYear: { year: number; trips: number } | null;
  farthestTrip: { tripId: UUID; km: number } | null;
}

export const activityScore = (c: Omit<MemberStat, 'score' | 'personId' | 'trips'>): number =>
  c.photos + c.videos + 3 * c.notes + 2 * c.places + c.songs;

function daysBetween(a: ISODate, b: ISODate): number {
  return Math.round((Date.parse(b) - Date.parse(a)) / 86400000) + 1;
}

/** Length of a trip in days: its date range, else the distinct days of its content. */
export function tripDayCount(trip: StatTrip, itemDays: Set<ISODate>): number {
  if (trip.startDate && trip.endDate) return Math.max(1, daysBetween(trip.startDate, trip.endDate));
  return itemDays.size;
}

/** Distance (km) along the places of one trip in time order. */
export function trackKm(items: Pick<StatItem, 'at' | 'lat' | 'lon'>[]): number {
  const pts = items
    .filter((i) => i.at && i.lat !== null && i.lon !== null)
    .sort((a, b) => compareInstants(a.at, b.at))
    .map((i) => ({ lat: i.lat!, lon: i.lon! }));
  let km = 0;
  for (let i = 1; i < pts.length; i++) km += distanceKm(pts[i - 1]!, pts[i]!);
  return km;
}

export function computeOverview(input: {
  trips: StatTrip[];
  items: StatItem[];
  contributions: Contribution[];
  tripMembers: { tripId: UUID; personId: UUID }[];
  /** Reference point for "farthest trip" (e.g. the centre of Slovakia). */
  home: GeoPoint;
}): Overview {
  const { trips, items, contributions, tripMembers, home } = input;
  const tripIds = new Set(trips.map((t) => t.id));
  const byTrip = new Map<UUID, StatItem[]>();
  for (const i of items) {
    if (!tripIds.has(i.tripId)) continue;
    const list = byTrip.get(i.tripId) ?? [];
    list.push(i);
    byTrip.set(i.tripId, list);
  }

  let days = 0;
  let km = 0;
  let longestTrip: Overview['longestTrip'] = null;
  let biggestTrip: Overview['biggestTrip'] = null;
  let busiestDay: Overview['busiestDay'] = null;
  let farthestTrip: Overview['farthestTrip'] = null;
  const yearCounts = new Map<number, number>();

  for (const t of trips) {
    const its = byTrip.get(t.id) ?? [];
    const perDay = new Map<ISODate, number>();
    for (const i of its) {
      if (!i.at) continue;
      const d = localDay(i.at, i.tz);
      perDay.set(d, (perDay.get(d) ?? 0) + (i.kind === 'note' ? 0 : 1));
    }
    const n = tripDayCount(t, new Set(perDay.keys()));
    days += n;
    if (n > 0 && (!longestTrip || n > longestTrip.days)) longestTrip = { tripId: t.id, days: n };
    const media = its.filter((i) => i.kind !== 'note').length;
    if (media > 0 && (!biggestTrip || media > biggestTrip.items)) biggestTrip = { tripId: t.id, items: media };
    for (const [day, count] of perDay)
      if (count > 0 && (!busiestDay || count > busiestDay.count)) busiestDay = { tripId: t.id, day, count };
    km += trackKm(its);
    const center = centroid(its.flatMap((i) => (i.lat !== null && i.lon !== null ? [{ lat: i.lat, lon: i.lon }] : [])));
    if (center) {
      const d = distanceKm(home, center);
      if (!farthestTrip || d > farthestTrip.km) farthestTrip = { tripId: t.id, km: d };
    }
    const firstDay = t.startDate ?? [...perDay.keys()].sort()[0];
    if (firstDay) {
      const y = Number(firstDay.slice(0, 4));
      yearCounts.set(y, (yearCounts.get(y) ?? 0) + 1);
    }
  }

  const members = new Map<UUID, MemberStat>();
  const member = (id: UUID) => {
    let m = members.get(id);
    if (!m) {
      m = { personId: id, trips: 0, photos: 0, videos: 0, notes: 0, places: 0, songs: 0, score: 0 };
      members.set(id, m);
    }
    return m;
  };
  for (const l of tripMembers) if (tripIds.has(l.tripId)) member(l.personId).trips++;
  for (const c of contributions) {
    if (!tripIds.has(c.tripId)) continue;
    const m = member(c.personId);
    m.photos += c.photos;
    m.videos += c.videos;
    m.notes += c.notes;
    m.places += c.places;
    m.songs += c.songs;
  }
  for (const m of members.values()) m.score = activityScore(m);
  const ranked = [...members.values()].sort((a, b) => b.score - a.score || b.trips - a.trips);
  const mostTravelled = [...members.values()].sort((a, b) => b.trips - a.trips || b.score - a.score)[0] ?? null;

  let topYear: Overview['topYear'] = null;
  for (const [year, n] of yearCounts)
    if (!topYear || n > topYear.trips || (n === topYear.trips && year > topYear.year)) topYear = { year, trips: n };

  const its = items.filter((i) => tripIds.has(i.tripId));
  return {
    trips: trips.length,
    days,
    photos: its.filter((i) => i.kind === 'photo').length,
    videos: its.filter((i) => i.kind === 'video').length,
    notes: its.filter((i) => i.kind === 'note').length,
    songs: contributions.filter((c) => tripIds.has(c.tripId)).reduce((s, c) => s + c.songs, 0),
    km,
    members: ranked,
    mostTravelled: mostTravelled && mostTravelled.trips > 0 ? mostTravelled : null,
    longestTrip,
    biggestTrip,
    busiestDay,
    topYear,
    farthestTrip,
  };
}
