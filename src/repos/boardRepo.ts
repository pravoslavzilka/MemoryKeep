import { and, asc, eq, isNull } from 'drizzle-orm';

import { dayPosts, trips } from '../db/schema';
import type { DayPost, ISODate, UUID } from '../domain/types';
import { NotFoundError, ValidationError, type RepoContext } from './context';
import { checkMember } from './memberCheck';
import { assertCanChange, ownerFor } from './ownership';
import { mustDay } from './validate';

export interface NewDayPost {
  tripId: UUID;
  day: ISODate;
  authorId?: UUID | null;
  body: string;
}

type PostRow = typeof dayPosts.$inferSelect;

const toPost = (r: PostRow): DayPost => ({
  id: r.id,
  createdAt: r.createdAt,
  updatedAt: r.updatedAt,
  deletedAt: r.deletedAt,
  tripId: r.tripId,
  day: r.day,
  authorId: r.authorId,
  body: r.body,
});

const MAX_POST = 2000;

function cleanBody(body: string): string {
  const b = body.trim();
  if (!b) throw new ValidationError('A board post must not be empty');
  if (b.length > MAX_POST) throw new ValidationError(`A board post can have at most ${MAX_POST} characters`);
  return b;
}

/** The per-day "note board" of a trip: short messages from members, oldest first. */
export function createBoardRepo(ctx: RepoContext) {
  const { db } = ctx;
  const live = isNull(dayPosts.deletedAt);

  async function mustGet(id: UUID): Promise<DayPost> {
    const row = await db
      .select()
      .from(dayPosts)
      .where(and(eq(dayPosts.id, id), live))
      .get();
    if (!row) throw new NotFoundError('Board post', id);
    return toPost(row);
  }

  return {
    mustGet,

    async listByTrip(tripId: UUID): Promise<DayPost[]> {
      const rows = await db
        .select()
        .from(dayPosts)
        .where(and(eq(dayPosts.tripId, tripId), live))
        .orderBy(asc(dayPosts.day), asc(dayPosts.createdAt), asc(dayPosts.id));
      return rows.map(toPost);
    },

    async listByDay(tripId: UUID, day: ISODate): Promise<DayPost[]> {
      const rows = await db
        .select()
        .from(dayPosts)
        .where(and(eq(dayPosts.tripId, tripId), eq(dayPosts.day, mustDay(day)), live))
        .orderBy(asc(dayPosts.createdAt), asc(dayPosts.id));
      return rows.map(toPost);
    },

    async create(input: NewDayPost): Promise<DayPost> {
      const trip = await db
        .select({ id: trips.id })
        .from(trips)
        .where(and(eq(trips.id, input.tripId), isNull(trips.deletedAt)))
        .get();
      if (!trip) throw new ValidationError(`Board post must belong to an existing trip (${input.tripId})`);
      const now = ctx.clock();
      const row: PostRow = {
        id: ctx.newId(),
        createdAt: now,
        updatedAt: now,
        deletedAt: null,
        tripId: input.tripId,
        day: mustDay(input.day),
        authorId: await checkMember(db, ownerFor(ctx, input.authorId)),
        body: cleanBody(input.body),
      };
      await db.insert(dayPosts).values(row);
      ctx.events.emit({ topic: 'board', tripId: row.tripId, id: row.id });
      return toPost(row);
    },

    async update(id: UUID, body: string): Promise<DayPost> {
      const p = await mustGet(id);
      assertCanChange(ctx, p.authorId, 'post');
      await db
        .update(dayPosts)
        .set({ body: cleanBody(body), updatedAt: ctx.clock() })
        .where(eq(dayPosts.id, id));
      ctx.events.emit({ topic: 'board', tripId: p.tripId, id });
      return mustGet(id);
    },

    async softDelete(id: UUID): Promise<void> {
      const p = await mustGet(id);
      assertCanChange(ctx, p.authorId, 'post');
      const now = ctx.clock();
      await db.update(dayPosts).set({ deletedAt: now, updatedAt: now }).where(eq(dayPosts.id, id));
      ctx.events.emit({ topic: 'board', tripId: p.tripId, id });
    },
  };
}

export type BoardRepo = ReturnType<typeof createBoardRepo>;
