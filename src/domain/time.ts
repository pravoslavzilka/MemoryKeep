import type { ISODate, ISOInstant } from './types';

export const nowIso = (): ISOInstant => new Date().toISOString();

/**
 * Local wall-clock Date parts for an instant, as seen at the place it was recorded.
 * If the offset is unknown we fall back to the device's current timezone.
 * Returns a Date whose UTC fields hold the local wall-clock values.
 */
export function wallClock(instant: ISOInstant, tzOffsetMin: number | null): Date {
  const t = Date.parse(instant);
  const offset = tzOffsetMin ?? -new Date(t).getTimezoneOffset();
  return new Date(t + offset * 60_000);
}

/** "2026-07-14": the local day (at the original place) an instant belongs to. */
export function localDay(instant: ISOInstant, tzOffsetMin: number | null): ISODate {
  return wallClock(instant, tzOffsetMin).toISOString().slice(0, 10);
}

/** "09:31" local time at the original place. */
export function localTime(instant: ISOInstant, tzOffsetMin: number | null): string {
  return wallClock(instant, tzOffsetMin).toISOString().slice(11, 16);
}

/** "+02:00" style label for an offset in minutes. */
export function formatOffset(tzOffsetMin: number): string {
  const sign = tzOffsetMin < 0 ? '-' : '+';
  const abs = Math.abs(tzOffsetMin);
  return `${sign}${String(Math.floor(abs / 60)).padStart(2, '0')}:${String(abs % 60).padStart(2, '0')}`;
}

/** Ascending compare of nullable instants; nulls sort last. */
export function compareInstants(a: ISOInstant | null, b: ISOInstant | null): number {
  if (a === b) return 0;
  if (a === null) return 1;
  if (b === null) return -1;
  return Date.parse(a) - Date.parse(b);
}
