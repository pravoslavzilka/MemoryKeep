import { formatOffset, localDay, localTime } from './time';
import type { ISODate, ISOInstant } from './types';

/** Month names in the genitive, as Slovak dates use them ("14. júla"). */
const MONTHS = [
  'januára',
  'februára',
  'marca',
  'apríla',
  'mája',
  'júna',
  'júla',
  'augusta',
  'septembra',
  'októbra',
  'novembra',
  'decembra',
];
const WEEKDAYS = ['nedeľa', 'pondelok', 'utorok', 'streda', 'štvrtok', 'piatok', 'sobota'];

function parts(day: ISODate) {
  const [y, m, d] = day.split('-').map(Number) as [number, number, number];
  return { y, m, d, weekday: new Date(Date.UTC(y, m - 1, d)).getUTCDay() };
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** "Utorok 14. júla 2026" */
export function formatDayLong(day: ISODate): string {
  const p = parts(day);
  return `${cap(WEEKDAYS[p.weekday]!)} ${p.d}. ${MONTHS[p.m - 1]} ${p.y}`;
}

/** "14. júla" */
export function formatDayShort(day: ISODate): string {
  const p = parts(day);
  return `${p.d}. ${MONTHS[p.m - 1]}`;
}

/** "10.–20. júla 2026", "28. júna – 3. júla 2026", "14. júla 2026" */
export function formatDateRange(start: ISODate | null, end: ISODate | null): string {
  if (!start && !end) return '';
  if (!start || !end || start === end) {
    const p = parts((start ?? end)!);
    return `${p.d}. ${MONTHS[p.m - 1]} ${p.y}`;
  }
  const a = parts(start);
  const b = parts(end);
  if (a.y === b.y && a.m === b.m) return `${a.d}.–${b.d}. ${MONTHS[a.m - 1]} ${a.y}`;
  if (a.y === b.y) return `${a.d}. ${MONTHS[a.m - 1]} – ${b.d}. ${MONTHS[b.m - 1]} ${a.y}`;
  return `${a.d}. ${MONTHS[a.m - 1]} ${a.y} – ${b.d}. ${MONTHS[b.m - 1]} ${b.y}`;
}

/** "Utorok 14. júla 2026, 18:31 (UTC+09:00)" — local time where it was taken. */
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

/** "46,5350° s. š., 12,0100° v. d." */
export function formatCoord(lat: number, lon: number): string {
  const n = (v: number) => Math.abs(v).toFixed(4).replace('.', ',');
  return `${n(lat)}° ${lat >= 0 ? 's.' : 'j.'} š., ${n(lon)}° ${lon >= 0 ? 'v.' : 'z.'} d.`;
}

/** Slovak noun forms: [1, 2–4, 0 and 5+]. */
export type NounForms = readonly [one: string, few: string, many: string];

const NOUNS = {
  trip: ['výlet', 'výlety', 'výletov'],
  photo: ['fotka', 'fotky', 'fotiek'],
  video: ['video', 'videá', 'videí'],
  media: ['fotka alebo video', 'fotky a videá', 'fotiek a videí'],
  note: ['poznámka', 'poznámky', 'poznámok'],
  song: ['pieseň', 'piesne', 'piesní'],
  place: ['miesto', 'miesta', 'miest'],
  member: ['člen', 'členovia', 'členov'],
  day: ['deň', 'dni', 'dní'],
  photoOrNote: ['fotka alebo poznámka', 'fotky a poznámky', 'fotiek a poznámok'],
} as const satisfies Record<string, NounForms>;

export type Noun = keyof typeof NOUNS;

/** The right form for a count: 1 → one, 2–4 → few, otherwise many. */
export function pluralForm(n: number, forms: NounForms): string {
  const a = Math.abs(n);
  return a === 1 ? forms[0] : a >= 2 && a <= 4 ? forms[1] : forms[2];
}

/** "1 fotka", "3 fotky", "12 fotiek" */
export function plural(n: number, noun: Noun | NounForms): string {
  return `${n} ${pluralForm(n, typeof noun === 'string' ? NOUNS[noun] : noun)}`;
}
