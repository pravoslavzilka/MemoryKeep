import { compareInstants, localDay } from './time';
import type { Entry, GeoPoint, ISODate, ISOInstant, Media, UUID } from './types';

export type TimelineItem =
  | { kind: 'media'; at: ISOInstant | null; tz: number | null; media: Media }
  | { kind: 'entry'; at: ISOInstant | null; tz: number | null; entry: Entry };

export interface TimelineDay {
  /** Local day at the place it happened; null = undated. */
  day: ISODate | null;
  /** 0-based index among dated days (stable colour per day); -1 for undated. */
  index: number;
  items: TimelineItem[];
  media: Media[];
  entries: Entry[];
}

/** Media + entries merged in time order, grouped by local day; undated last. */
export function buildTimeline(media: Media[], entries: Entry[]): TimelineDay[] {
  const items: TimelineItem[] = [
    ...media.map((m): TimelineItem => ({ kind: 'media', at: m.takenAt, tz: m.tzOffsetMin, media: m })),
    ...entries.map((e): TimelineItem => ({ kind: 'entry', at: e.happenedAt, tz: e.tzOffsetMin, entry: e })),
  ];
  items.sort((a, b) => compareInstants(a.at, b.at) || (a.kind === b.kind ? 0 : a.kind === 'entry' ? -1 : 1));

  const byDay = new Map<string, TimelineItem[]>();
  for (const item of items) {
    const key = item.at ? localDay(item.at, item.tz) : '';
    const list = byDay.get(key) ?? [];
    list.push(item);
    byDay.set(key, list);
  }
  const keys = [...byDay.keys()].filter(Boolean).sort();
  const days: TimelineDay[] = keys.map((day, index) => toDay(day, index, byDay.get(day)!));
  const undated = byDay.get('');
  if (undated) days.push(toDay(null, -1, undated));
  return days;
}

function toDay(day: ISODate | null, index: number, items: TimelineItem[]): TimelineDay {
  return {
    day,
    index,
    items,
    media: items.flatMap((i) => (i.kind === 'media' ? [i.media] : [])),
    entries: items.flatMap((i) => (i.kind === 'entry' ? [i.entry] : [])),
  };
}

export interface DayTrack {
  day: ISODate;
  index: number;
  /** Geotagged places of the day in time order (media and entries). */
  points: { id: UUID; kind: 'media' | 'entry'; at: ISOInstant | null; location: GeoPoint }[];
}

/** Per-day sequences of places, used to draw "where we went" lines on the trip map. */
export function buildDayTracks(days: TimelineDay[]): DayTrack[] {
  return days.flatMap((d) => {
    if (d.day === null) return [];
    const points = d.items.flatMap((i) => {
      const loc = i.kind === 'media' ? i.media.location : i.entry.location;
      if (!loc) return [];
      const id = i.kind === 'media' ? i.media.id : i.entry.id;
      return [{ id, kind: i.kind, at: i.at, location: loc }];
    });
    return points.length ? [{ day: d.day, index: d.index, points }] : [];
  });
}

/** [west, south, east, north] of the given points, or null. */
export function boundsOf(points: GeoPoint[]): [number, number, number, number] | null {
  if (points.length === 0) return null;
  let w = Infinity;
  let s = Infinity;
  let e = -Infinity;
  let n = -Infinity;
  for (const p of points) {
    w = Math.min(w, p.lon);
    e = Math.max(e, p.lon);
    s = Math.min(s, p.lat);
    n = Math.max(n, p.lat);
  }
  // A single point (or a tiny cluster) gets a sensible neighbourhood around it.
  const minSpan = 0.01;
  if (e - w < minSpan) {
    const c = (e + w) / 2;
    w = c - minSpan / 2;
    e = c + minSpan / 2;
  }
  if (n - s < minSpan) {
    const c = (n + s) / 2;
    s = c - minSpan / 2;
    n = c + minSpan / 2;
  }
  return [w, s, e, n];
}

/**
 * Keeps only the items passing `keep` (e.g. one member's photos), dropping days left empty.
 * Day indices (and so colours / "Day N") stay those of the full trip.
 */
export function filterTimeline(days: TimelineDay[], keep: (item: TimelineItem) => boolean): TimelineDay[] {
  return days.flatMap((d) => {
    const items = d.items.filter(keep);
    return items.length ? [toDay(d.day, d.index, items)] : [];
  });
}
