import type { MapLine, MapPoint } from '@/components/Map';
import { buildDayHubs } from '@/domain/hubs';
import { buildDayTracks, type TimelineDay } from '@/domain/timeline';
import type { ISODate } from '@/domain/types';
import { dayColor } from '@/theme';

const ROUTE_COLOR = '#8a7560';
const UNDATED_COLOR = '#868e96';
export const DAY_PIN_PREFIX = 'day:';

/** The day a map id like "day:2025-07-14" stands for, or null for photos and notes. */
export const dayOfPin = (id: string): ISODate | null => (id.startsWith(DAY_PIN_PREFIX) ? id.slice(DAY_PIN_PREFIX.length) : null);

/**
 * A trip on the map: one numbered pin per day at the day's centre, its photos and notes
 * around it, thin lines out to excursions (hikes…), and a dashed route from day to day.
 * `focusedDay` fades the other days.
 */
export function buildTripMap(days: TimelineDay[], focusedDay: ISODate | null = null) {
  const hubs = buildDayHubs(buildDayTracks(days));
  const points: MapPoint[] = [];
  const lines: MapLine[] = [];
  if (hubs.length > 1) {
    lines.push({ id: 'route', color: ROUTE_COLOR, coords: hubs.map((h) => h.center), style: 'route', dim: focusedDay !== null });
  }
  for (const h of hubs) {
    const color = dayColor(h.index);
    const dim = focusedDay !== null && focusedDay !== h.day;
    for (const p of [...h.near, ...h.branches.flat()]) {
      points.push({ id: p.id, lat: p.location.lat, lon: p.location.lon, kind: p.kind, color, dim });
    }
    h.branches.forEach((b, k) =>
      lines.push({ id: `branch:${h.day}:${k}`, color, coords: [h.center, ...b.map((p) => p.location)], style: 'branch', dim }),
    );
  }
  // Day pins last, so they sit on top of their photos.
  for (const h of hubs) {
    points.push({
      id: `${DAY_PIN_PREFIX}${h.day}`,
      lat: h.center.lat,
      lon: h.center.lon,
      kind: 'day',
      color: dayColor(h.index),
      title: String(h.index + 1),
      dim: focusedDay !== null && focusedDay !== h.day,
    });
  }
  // Geotagged but undated items still belong on the map.
  for (const i of days.find((d) => d.day === null)?.items ?? []) {
    const loc = i.kind === 'media' ? i.media.location : i.entry.location;
    if (loc) {
      points.push({
        id: i.kind === 'media' ? i.media.id : i.entry.id,
        lat: loc.lat,
        lon: loc.lon,
        kind: i.kind,
        color: UNDATED_COLOR,
        dim: focusedDay !== null,
      });
    }
  }
  return { hubs, points, lines };
}
