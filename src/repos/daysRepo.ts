import { and, desc, eq, isNull } from 'drizzle-orm';

import { media, tripDays, trips } from '../db/schema';
import type { ISODate, TripDay, UUID } from '../domain/types';
import { ValidationError, type RepoContext } from './context';
import { mustDay } from './validate';

type DayRow = typeof tripDays.$inferSelect;

const toDay = (r: DayRow): TripDay => ({
  id: r.id,
  createdAt: r.createdAt,
  updatedAt: r.updatedAt,
  deletedAt: r.deletedAt,
  tripId: r.tripId,
  day: r.day,
  coverMediaId: r.coverMediaId,
});

/** Per-day settings of a trip, e.g. the day's cover photo. */
export function createDaysRepo(ctx: RepoContext) {
  const { db } = ctx;
  const live = isNull(tripDays.deletedAt);

  /** The newest row for a day (SYNC: several devices may each have created one). */
  async function find(tripId: UUID, day: ISODate): Promise<TripDay | null> {
    const row = await db
      .select()
      .from(tripDays)
      .where(and(eq(tripDays.tripId, tripId), eq(tripDays.day, day), live))
      .orderBy(desc(tripDays.updatedAt))
      .get();
    return row ? toDay(row) : null;
  }

  return {
    get: (tripId: UUID, day: ISODate) => find(tripId, mustDay(day)),

    /** One entry per day (newest row wins). */
    async listByTrip(tripId: UUID): Promise<TripDay[]> {
      const rows = await db
        .select()
        .from(tripDays)
        .where(and(eq(tripDays.tripId, tripId), live))
        .orderBy(desc(tripDays.updatedAt));
      const byDay = new Map<ISODate, TripDay>();
      for (const r of rows) if (!byDay.has(r.day)) byDay.set(r.day, toDay(r));
      return [...byDay.values()].sort((a, b) => a.day.localeCompare(b.day));
    },

    /** Sets (or clears, with null) the photo shown at the top of a day. */
    async setCover(tripId: UUID, day: ISODate, mediaId: UUID | null): Promise<TripDay> {
      const d = mustDay(day);
      const trip = await db
        .select({ id: trips.id })
        .from(trips)
        .where(and(eq(trips.id, tripId), isNull(trips.deletedAt)))
        .get();
      if (!trip) throw new ValidationError(`Neznámy výlet ${tripId}`);
      if (mediaId) {
        const m = await db
          .select({ id: media.id })
          .from(media)
          .where(and(eq(media.id, mediaId), eq(media.tripId, tripId), isNull(media.deletedAt)))
          .get();
        if (!m) throw new ValidationError('Titulná fotka dňa musí byť z tohto výletu');
      }
      const now = ctx.clock();
      const existing = await find(tripId, d);
      if (existing) {
        await db.update(tripDays).set({ coverMediaId: mediaId, updatedAt: now }).where(eq(tripDays.id, existing.id));
      } else {
        await db
          .insert(tripDays)
          .values({ id: ctx.newId(), createdAt: now, updatedAt: now, deletedAt: null, tripId, day: d, coverMediaId: mediaId });
      }
      ctx.events.emit({ topic: 'days', tripId });
      return (await find(tripId, d))!;
    },
  };
}

export type DaysRepo = ReturnType<typeof createDaysRepo>;
