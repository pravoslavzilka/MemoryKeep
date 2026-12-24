import { and, eq, inArray, isNotNull, isNull, sql } from 'drizzle-orm';

import { entries, media, trips } from '../db/schema';
import { toGeoPoint } from '../domain/geo';
import type { Entry, GeoPoint, ISOInstant, UUID } from '../domain/types';
import { NotFoundError, ValidationError, type RepoContext } from './context';
import { checkMember } from './memberCheck';
import { assertCanChange, ownerFor } from './ownership';
import { normInstant, normLocation, normTzOffset } from './validate';

export interface NewEntry {
  tripId: UUID;
  body: string;
  happenedAt?: ISOInstant | null;
  tzOffsetMin?: number | null;
  location?: GeoPoint | null;
  mediaIds?: UUID[];
  authorId?: UUID | null;
}

export type EntryPatch = Partial<Omit<NewEntry, 'tripId'>>;

type EntryRow = typeof entries.$inferSelect;

const toEntry = (r: EntryRow): Entry => ({
  id: r.id,
  createdAt: r.createdAt,
  updatedAt: r.updatedAt,
  deletedAt: r.deletedAt,
  tripId: r.tripId,
  body: r.body,
  happenedAt: r.happenedAt,
  tzOffsetMin: r.tzOffsetMin,
  location: toGeoPoint(r.lat, r.lon),
  mediaIds: r.mediaIds,
  authorId: r.authorId,
});

const timeOrder = [sql`${entries.happenedAt} IS NULL`, entries.happenedAt, entries.createdAt, entries.id] as const;

export function createEntriesRepo(ctx: RepoContext) {
  const { db } = ctx;
  const live = isNull(entries.deletedAt);

  async function get(id: UUID): Promise<Entry | null> {
    const row = await db
      .select()
      .from(entries)
      .where(and(eq(entries.id, id), live))
      .get();
    return row ? toEntry(row) : null;
  }

  async function mustGet(id: UUID): Promise<Entry> {
    const e = await get(id);
    if (!e) throw new NotFoundError('Entry', id);
    return e;
  }

  /** Attached media must be live and in the same trip (a trip is the unit of sharing). */
  async function checkMedia(tripId: UUID, ids: UUID[]): Promise<UUID[]> {
    const unique = [...new Set(ids)];
    if (unique.length === 0) return [];
    const found = await db
      .select({ id: media.id })
      .from(media)
      .where(and(inArray(media.id, unique), eq(media.tripId, tripId), isNull(media.deletedAt)));
    if (found.length !== unique.length) {
      throw new ValidationError('Priložené fotky musia patriť k rovnakému výletu ako poznámka');
    }
    return unique;
  }

  return {
    get,
    mustGet,

    async listByTrip(tripId: UUID): Promise<Entry[]> {
      const rows = await db
        .select()
        .from(entries)
        .where(and(eq(entries.tripId, tripId), live))
        .orderBy(...timeOrder);
      return rows.map(toEntry);
    },

    async listWithLocation(tripId: UUID): Promise<Entry[]> {
      const rows = await db
        .select()
        .from(entries)
        .where(and(eq(entries.tripId, tripId), live, isNotNull(entries.lat), isNotNull(entries.lon)))
        .orderBy(...timeOrder);
      return rows.map(toEntry);
    },

    async create(input: NewEntry): Promise<Entry> {
      const trip = await db
        .select({ id: trips.id })
        .from(trips)
        .where(and(eq(trips.id, input.tripId), isNull(trips.deletedAt)))
        .get();
      if (!trip) throw new ValidationError(`Poznámka musí patriť k existujúcemu výletu (${input.tripId})`);
      const now = ctx.clock();
      const location = normLocation(input.location);
      const row: EntryRow = {
        id: ctx.newId(),
        createdAt: now,
        updatedAt: now,
        deletedAt: null,
        tripId: input.tripId,
        body: input.body,
        happenedAt: normInstant(input.happenedAt),
        tzOffsetMin: normTzOffset(input.tzOffsetMin),
        lat: location?.lat ?? null,
        lon: location?.lon ?? null,
        mediaIds: await checkMedia(input.tripId, input.mediaIds ?? []),
        authorId: await checkMember(db, ownerFor(ctx, input.authorId)),
      };
      // E2E: body is encrypted with the trip key.
      await db.insert(entries).values(row);
      ctx.events.emit({ topic: 'entries', tripId: row.tripId, id: row.id });
      return toEntry(row);
    },

    async update(id: UUID, patch: EntryPatch): Promise<Entry> {
      const current = await mustGet(id);
      assertCanChange(ctx, current.authorId, 'note');
      const set: Partial<EntryRow> = { updatedAt: ctx.clock() };
      if (patch.body !== undefined) set.body = patch.body;
      if (patch.happenedAt !== undefined) set.happenedAt = normInstant(patch.happenedAt);
      if (patch.tzOffsetMin !== undefined) set.tzOffsetMin = normTzOffset(patch.tzOffsetMin);
      if (patch.location !== undefined) {
        const loc = normLocation(patch.location);
        set.lat = loc?.lat ?? null;
        set.lon = loc?.lon ?? null;
      }
      if (patch.mediaIds !== undefined) set.mediaIds = await checkMedia(current.tripId, patch.mediaIds);
      // With sign-in on the author is the account and stays so.
      if (patch.authorId !== undefined && !ctx.actor?.()) set.authorId = await checkMember(db, patch.authorId);
      await db.update(entries).set(set).where(eq(entries.id, id));
      ctx.events.emit({ topic: 'entries', tripId: current.tripId, id });
      return mustGet(id);
    },

    async softDelete(id: UUID): Promise<void> {
      const e = await mustGet(id);
      assertCanChange(ctx, e.authorId, 'note');
      const now = ctx.clock();
      await db.update(entries).set({ deletedAt: now, updatedAt: now }).where(eq(entries.id, id));
      ctx.events.emit({ topic: 'entries', tripId: e.tripId, id });
    },
  };
}

export type EntriesRepo = ReturnType<typeof createEntriesRepo>;
