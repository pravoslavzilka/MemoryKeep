import { and, asc, eq, isNull, sql } from 'drizzle-orm';

import { people, tripPeople, trips } from '../db/schema';
import { memberColor } from '../domain/members';
import type { Person, UUID } from '../domain/types';
import { NotFoundError, PermissionError, ValidationError, type RepoContext } from './context';
import { assertAdmin } from './ownership';

type PersonRow = typeof people.$inferSelect;

/** Stable colour for members stored before colours existed. */
function fallbackColor(id: string): string {
  let h = 0;
  for (const ch of id) h = (h * 31 + ch.charCodeAt(0)) | 0;
  return memberColor(Math.abs(h));
}

const toPerson = (r: PersonRow): Person => ({
  id: r.id,
  createdAt: r.createdAt,
  updatedAt: r.updatedAt,
  deletedAt: r.deletedAt,
  name: r.name,
  color: r.color ?? fallbackColor(r.id),
});

function cleanName(name: string): string {
  const n = name.trim().replace(/\s+/g, ' ');
  if (!n) throw new ValidationError('Meno nesmie byť prázdne');
  return n;
}

export function createPeopleRepo(ctx: RepoContext) {
  const { db } = ctx;
  const live = isNull(people.deletedAt);

  async function get(id: UUID): Promise<Person | null> {
    const row = await db
      .select()
      .from(people)
      .where(and(eq(people.id, id), live))
      .get();
    return row ? toPerson(row) : null;
  }

  async function mustGet(id: UUID): Promise<Person> {
    const p = await get(id);
    if (!p) throw new NotFoundError('Person', id);
    return p;
  }

  async function findByName(name: string): Promise<Person | null> {
    const row = await db
      .select()
      .from(people)
      .where(and(live, sql`lower(${people.name}) = lower(${cleanName(name)})`))
      .get();
    return row ? toPerson(row) : null;
  }

  async function create(name: string, color?: string | null): Promise<Person> {
    const now = ctx.clock();
    // New members get the next palette colour (counting deleted ones keeps colours stable).
    const count = await db
      .select({ n: sql<number>`count(*)` })
      .from(people)
      .get();
    const row: PersonRow = {
      id: ctx.newId(),
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
      name: cleanName(name),
      color: color ?? memberColor(Number(count?.n ?? 0)),
    };
    await db.insert(people).values(row);
    ctx.events.emit({ topic: 'people', id: row.id });
    return toPerson(row);
  }

  async function addToTrip(tripId: UUID, personId: UUID): Promise<void> {
    const trip = await db
      .select({ id: trips.id })
      .from(trips)
      .where(and(eq(trips.id, tripId), isNull(trips.deletedAt)))
      .get();
    if (!trip) throw new NotFoundError('Trip', tripId);
    await mustGet(personId);
    const now = ctx.clock();
    // Re-adding someone who was removed revives the soft-deleted link.
    await db
      .insert(tripPeople)
      .values({ tripId, personId, createdAt: now, updatedAt: now, deletedAt: null })
      .onConflictDoUpdate({
        target: [tripPeople.tripId, tripPeople.personId],
        set: { deletedAt: null, updatedAt: now },
      });
    ctx.events.emit({ topic: 'people', tripId, id: personId });
  }

  return {
    get,
    mustGet,
    findByName,
    create,
    addToTrip,

    async list(): Promise<Person[]> {
      const rows = await db
        .select()
        .from(people)
        .where(live)
        .orderBy(asc(sql`lower(${people.name})`));
      return rows.map(toPerson);
    },

    async rename(id: UUID, name: string): Promise<Person> {
      await mustGet(id);
      await db
        .update(people)
        .set({ name: cleanName(name), updatedAt: ctx.clock() })
        .where(eq(people.id, id));
      ctx.events.emit({ topic: 'people', id });
      return mustGet(id);
    },

    async setColor(id: UUID, color: string): Promise<Person> {
      if (!/^#[0-9a-f]{6}$/i.test(color)) throw new ValidationError('Colour must look like #1971c2');
      await mustGet(id);
      await db.update(people).set({ color, updatedAt: ctx.clock() }).where(eq(people.id, id));
      ctx.events.emit({ topic: 'people', id });
      return mustGet(id);
    },

    /** Soft-deletes the person and their trip links. Accounts can't be deleted here (the admin scripts do that). */
    async softDelete(id: UUID): Promise<void> {
      await mustGet(id);
      if (ctx.actor?.()?.isAccount(id)) throw new PermissionError('Accounts are removed by the admin, not here');
      assertAdmin(ctx, 'delete members');
      const now = ctx.clock();
      await db.update(people).set({ deletedAt: now, updatedAt: now }).where(eq(people.id, id));
      await db
        .update(tripPeople)
        .set({ deletedAt: now, updatedAt: now })
        .where(and(eq(tripPeople.personId, id), isNull(tripPeople.deletedAt)));
      ctx.events.emit({ topic: 'people', id });
    },

    /**
     * Every account is also a person (same id), so photos and notes can name who added them.
     * Called after sign-in with the accounts from the server; keeps names in step, never deletes.
     */
    async upsertAccounts(accounts: { id: UUID; name: string }[]): Promise<void> {
      let changed = false;
      for (const a of accounts) {
        const name = cleanName(a.name);
        const row = await db.select().from(people).where(eq(people.id, a.id)).get();
        const now = ctx.clock();
        if (!row) {
          const count = await db
            .select({ n: sql<number>`count(*)` })
            .from(people)
            .get();
          await db.insert(people).values({
            id: a.id,
            createdAt: now,
            updatedAt: now,
            deletedAt: null,
            name,
            color: memberColor(Number(count?.n ?? 0)),
          });
          changed = true;
        } else if (row.name !== name || row.deletedAt) {
          await db.update(people).set({ name, deletedAt: null, updatedAt: now }).where(eq(people.id, a.id));
          changed = true;
        }
      }
      if (changed) ctx.events.emit({ topic: 'people' });
    },

    async listForTrip(tripId: UUID): Promise<Person[]> {
      const rows = await db
        .select({ p: people })
        .from(tripPeople)
        .innerJoin(people, eq(people.id, tripPeople.personId))
        .where(and(eq(tripPeople.tripId, tripId), isNull(tripPeople.deletedAt), live))
        .orderBy(asc(sql`lower(${people.name})`));
      return rows.map((r) => toPerson(r.p));
    },

    /** Adds an existing person (matched case-insensitively) or a new one to the trip. */
    async addByNameToTrip(tripId: UUID, name: string): Promise<Person> {
      const person = (await findByName(name)) ?? (await create(name));
      await addToTrip(tripId, person.id);
      return person;
    },

    async removeFromTrip(tripId: UUID, personId: UUID): Promise<void> {
      const now = ctx.clock();
      await db
        .update(tripPeople)
        .set({ deletedAt: now, updatedAt: now })
        .where(and(eq(tripPeople.tripId, tripId), eq(tripPeople.personId, personId), isNull(tripPeople.deletedAt)));
      ctx.events.emit({ topic: 'people', tripId, id: personId });
    },
  };
}

export type PeopleRepo = ReturnType<typeof createPeopleRepo>;
