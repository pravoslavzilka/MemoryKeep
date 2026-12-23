import { formatOffset, localDay, localTime } from './time';
import type { ISODate, ISOInstant } from './types';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

function parts(day: ISODate) {
  const [y, m, d] = day.split('-').map(Number) as [number, number, number];
  return { y, m, d, weekday: new Date(Date.UTC(y, m - 1, d)).getUTCDay() };
}

/** "Tue 14 Jul 2026" */
export function formatDayLong(day: ISODate): string {
  const p = parts(day);
  return `${WEEKDAYS[p.weekday]} ${p.d} ${MONTHS[p.m - 1]} ${p.y}`;
}

/** "14 Jul" */
export function formatDayShort(day: ISODate): string {
  const p = parts(day);
  return `${p.d} ${MONTHS[p.m - 1]}`;
}

/** "10–20 Jul 2026", "28 Jun – 3 Jul 2026", "14 Jul 2026" */
export function formatDateRange(start: ISODate | null, end: ISODate | null): string {
  if (!start && !end) return '';
  if (!start || !end || start === end) {
    const p = parts((start ?? end)!);
    return `${p.d} ${MONTHS[p.m - 1]} ${p.y}`;
  }
  const a = parts(start);
  const b = parts(end);
  if (a.y === b.y && a.m === b.m) return `${a.d}–${b.d} ${MONTHS[a.m - 1]} ${a.y}`;
  if (a.y === b.y) return `${a.d} ${MONTHS[a.m - 1]} – ${b.d} ${MONTHS[b.m - 1]} ${a.y}`;
  return `${a.d} ${MONTHS[a.m - 1]} ${a.y} – ${b.d} ${MONTHS[b.m - 1]} ${b.y}`;
}

/** "Tue 14 Jul 2026, 18:31 (UTC+09:00)" — local time where it was taken. */
export function formatMoment(instant: ISOInstant, tzOffsetMin: number | null): string {
  const day = formatDayLong(localDay(instant, tzOffsetMin));
  const time = localTime(instant, tzOffsetMin);
  return tzOffsetMin === null ? `${day}, ${time}` : `${day}, ${time} (UTC${formatOffset(tzOffsetMin)})`;
}

export function formatDuration(seconds: number): string {
  const s = Math.round(seconds);
  const m = Math.floor(s / 60);
  return `${m}:${String(s % 60).padStart(2, '0')}`;
}

export function formatCoord(lat: number, lon: number): string {
  return `${Math.abs(lat).toFixed(4)}°${lat >= 0 ? 'N' : 'S'}, ${Math.abs(lon).toFixed(4)}°${lon >= 0 ? 'E' : 'W'}`;
}

export function plural(n: number, one: string, many = `${one}s`): string {
  return `${n} ${n === 1 ? one : many}`;
}
