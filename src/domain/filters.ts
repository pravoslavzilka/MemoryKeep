import type { UUID } from './types';

export interface TripFilterable {
  tripId: UUID;
  startDate: string | null;
  endDate: string | null;
  firstTakenAt: string | null;
  lastTakenAt: string | null;
  personIds: UUID[];
}

/** Calendar years a trip touches (from its dates, else from its media). */
export function tripYears(t: Omit<TripFilterable, 'tripId' | 'personIds'>): number[] {
  const start = t.startDate ?? t.firstTakenAt;
  const end = t.endDate ?? t.lastTakenAt ?? start;
  if (!start) return [];
  const a = Number(start.slice(0, 4));
  const b = Math.max(a, Number((end ?? start).slice(0, 4)));
  const years: number[] = [];
  for (let y = a; y <= b && years.length < 50; y++) years.push(y);
  return years;
}

export interface TripFilter {
  years: number[];
  personIds: UUID[];
}

/**
 * A trip matches when it touches any selected year (or no year is selected)
 * and includes every selected person.
 */
export function matchesFilter(t: TripFilterable, f: TripFilter): boolean {
  if (f.years.length > 0) {
    const ys = tripYears(t);
    if (!ys.some((y) => f.years.includes(y))) return false;
  }
  return f.personIds.every((p) => t.personIds.includes(p));
}
