import { isValidGeoPoint } from '../domain/geo';
import type { GeoPoint, ISODate, ISOInstant } from '../domain/types';
import { ValidationError } from './context';

/** Normalises any parseable instant to `YYYY-MM-DDTHH:mm:ss.sssZ` so string order = time order. */
export function normInstant(value: string | null | undefined): ISOInstant | null {
  if (value === null || value === undefined) return null;
  const t = Date.parse(value);
  if (Number.isNaN(t)) throw new ValidationError(`Invalid instant: ${value}`);
  return new Date(t).toISOString();
}

export function normDate(value: string | null | undefined): ISODate | null {
  if (value === null || value === undefined || value === '') return null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || Number.isNaN(Date.parse(value))) {
    throw new ValidationError(`Invalid date (expected YYYY-MM-DD): ${value}`);
  }
  return value;
}

export function normTzOffset(value: number | null | undefined): number | null {
  if (value === null || value === undefined) return null;
  if (!Number.isInteger(value) || Math.abs(value) > 14 * 60) {
    throw new ValidationError(`Invalid timezone offset: ${value}`);
  }
  return value;
}

export function normLocation(value: GeoPoint | null | undefined): GeoPoint | null {
  if (value === null || value === undefined) return null;
  if (!isValidGeoPoint(value)) throw new ValidationError(`Invalid location: ${JSON.stringify(value)}`);
  return { lat: value.lat, lon: value.lon };
}

/** A YYYY-MM-DD calendar day (validated), or throws. */
export function mustDay(day: string): string {
  const d = normDate(day);
  if (!d) throw new ValidationError('A day must be YYYY-MM-DD');
  return d;
}

/** A trip icon: one short emoji / symbol, or null. */
export function normIcon(icon: string | null | undefined): string | null {
  const t = (icon ?? '').trim();
  if (!t) return null;
  if ([...t].length > 8) throw new ValidationError('Trip icon must be a single emoji');
  return t;
}
