import type { GeoPoint } from './types';

export function toGeoPoint(lat: number | null, lon: number | null): GeoPoint | null {
  return lat === null || lon === null ? null : { lat, lon };
}

export function isValidGeoPoint(p: GeoPoint): boolean {
  return (
    Number.isFinite(p.lat) && Number.isFinite(p.lon) && Math.abs(p.lat) <= 90 && Math.abs(p.lon) <= 180 && !(p.lat === 0 && p.lon === 0) // (0,0) is almost always a missing-GPS placeholder
  );
}

/**
 * Centre of a set of points (mean on the unit sphere, so trips crossing the
 * antimeridian don't end up on the other side of the world).
 */
export function centroid(points: GeoPoint[]): GeoPoint | null {
  if (points.length === 0) return null;
  let x = 0;
  let y = 0;
  let z = 0;
  for (const p of points) {
    const lat = (p.lat * Math.PI) / 180;
    const lon = (p.lon * Math.PI) / 180;
    x += Math.cos(lat) * Math.cos(lon);
    y += Math.cos(lat) * Math.sin(lon);
    z += Math.sin(lat);
  }
  const n = points.length;
  x /= n;
  y /= n;
  z /= n;
  const lon = Math.atan2(y, x);
  const lat = Math.atan2(z, Math.sqrt(x * x + y * y));
  return { lat: (lat * 180) / Math.PI, lon: (lon * 180) / Math.PI };
}

/** Great-circle distance in km. */
export function distanceKm(a: GeoPoint, b: GeoPoint): number {
  const R = 6371;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLon = toRad(b.lon - a.lon);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

/**
 * Points along a quadratic curve from `a` to `b`, bowed sideways by `bend` × its length
 * (positive bows to the left of the direction of travel). Computed on a local flat
 * projection, which is fine for the distances within a trip.
 */
export function curve(a: GeoPoint, b: GeoPoint, bend: number, steps = 24): GeoPoint[] {
  const k = Math.cos((((a.lat + b.lat) / 2) * Math.PI) / 180) || 1;
  const ax = a.lon * k;
  const bx = b.lon * k;
  const cx = (ax + bx) / 2 - bend * (b.lat - a.lat);
  const cy = (a.lat + b.lat) / 2 + bend * (bx - ax);
  const out: GeoPoint[] = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const u = 1 - t;
    out.push({ lat: u * u * a.lat + 2 * u * t * cy + t * t * b.lat, lon: (u * u * ax + 2 * u * t * cx + t * t * bx) / k });
  }
  return out;
}
