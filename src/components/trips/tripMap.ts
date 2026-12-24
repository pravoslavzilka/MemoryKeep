import type { MapLine, MapPoint } from '@/components/Map';
import { curve, distanceKm } from '@/domain/geo';
import { buildDayHubs } from '@/domain/hubs';
import { buildDayTracks, type TimelineDay } from '@/domain/timeline';
import type { ISODate } from '@/domain/types';
import { dayColor } from '@/theme';

const ROUTE_COLOR = '#8a7560';
const UNDATED_COLOR = '#868e96';
export const DAY_PIN_PREFIX = 'day:';

/** The day a map id like "day:2025-07-14" stands for, or null for photos and notes. */
export const dayOfPin = (id: string): ISODate | null => (id.startsWith(DAY_PIN_PREFIX) ? id.slice(DAY_PIN_PREFIX.length) : null);

/** Bend of the day-to-day arrows and of the capillaries, as a share of their length. */
const ROUTE_BEND = 0.12;
const CAPILLARY_BEND = 0.3;
/** Photos closer than this to the day's centre get no capillary (it would be a dot). */
const MIN_CAPILLARY_KM = 0.02;

/**
 * A trip on the map: one numbered pin per day at the day's centre, curved arrows from day
 * to day in order, and a thin, more curved capillary from each day's centre to every
 * photo and note of that day. Photos at the same spot are clustered by the map.
 * `focusedDay` fades the other days.
 */
export function buildTripMap(days: TimelineDay[], focusedDay: ISODate | null = null) {
  const hubs = buildDayHubs(buildDayTracks(days));
  const points: MapPoint[] = [];
  const lines: MapLine[] = [];
  hubs.slice(1).forEach((h, i) => {
    const from = hubs[i]!;
    lines.push({
      id: `route:${from.day}`,
      color: ROUTE_COLOR,
      coords: curve(from.center, h.center, ROUTE_BEND),
      style: 'route',
      dim: focusedDay !== null && focusedDay !== from.day && focusedDay !== h.day,
    });
  });
  for (const h of hubs) {
    const color = dayColor(h.index);
    const dim = focusedDay !== null && focusedDay !== h.day;
    const all = [...h.near, ...h.branches.flat()];
    all.forEach((p, i) => {
      points.push({ id: p.id, lat: p.location.lat, lon: p.location.lon, kind: p.kind, color, dim });
      if (distanceKm(h.center, p.location) < MIN_CAPILLARY_KM) return;
      // Alternate the side, so a day's capillaries fan out instead of swirling one way.
      const bend = i % 2 === 0 ? CAPILLARY_BEND : -CAPILLARY_BEND;
      lines.push({ id: `cap:${p.id}`, color, coords: curve(h.center, p.location, bend, 16), style: 'branch', dim });
    });
  }
  // Day pins (drawn above everything else by the map).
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
