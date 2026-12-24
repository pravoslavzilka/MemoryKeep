import { and, eq, inArray } from 'drizzle-orm';

import type { AppDb } from '../db/driver';
import { dayPosts, entries, media, mediaVariants, people, songs, tripDays, tripPeople, trips } from '../db/schema';
import type { ChangeTopic } from '../repos/events';

/**
 * What is synced, as one encrypted record per local row. Each record belongs to one trip.
 * Owned kinds can only be changed by the account that pushed them (server RLS + repositories);
 * shared kinds can be edited by any member of the trip.
 */
export type Kind = 'trip' | 'person' | 'tripPerson' | 'media' | 'variant' | 'entry' | 'song' | 'post' | 'day';

/** Parents before children, so foreign keys hold when applying pulled records. */
export const APPLY_ORDER: Kind[] = ['trip', 'person', 'tripPerson', 'media', 'variant', 'entry', 'song', 'post', 'day'];

export const OWNED = new Set<Kind>(['media', 'variant', 'entry', 'song', 'post']);

export const TOPIC: Record<Kind, ChangeTopic> = {
  trip: 'trips',
  person: 'people',
  tripPerson: 'people',
  media: 'media',
  variant: 'media',
  entry: 'entries',
  song: 'songs',
  post: 'board',
  day: 'days',
};

/** The column naming who added an owned row (its label). */
const OWNER_FIELD: Partial<Record<Kind, string>> = { media: 'addedById', entry: 'authorId', song: 'addedById', post: 'authorId' };

type Row = Record<string, unknown>;

export interface LocalRecord {
  kind: Kind;
  id: string;
  updatedAt: string;
  deletedAt: string | null;
  row: Row;
}

const rec = (kind: Kind, id: string, row: Row): LocalRecord => ({
  kind,
  id,
  updatedAt: row.updatedAt as string,
  deletedAt: (row.deletedAt as string | null) ?? null,
  row,
});

/** Everything of one trip, deleted rows included (deletes are synced too). */
export async function loadTrip(db: AppDb, tripId: string, accountIds: Set<string>): Promise<LocalRecord[]> {
  const out: LocalRecord[] = [];
  const trip = await db.select().from(trips).where(eq(trips.id, tripId)).get();
  if (!trip) return out;
  out.push(rec('trip', trip.id, trip));

  const links = await db.select().from(tripPeople).where(eq(tripPeople.tripId, tripId));
  for (const l of links) out.push(rec('tripPerson', l.personId, l));

  const m = await db.select().from(media).where(eq(media.tripId, tripId));
  for (const r of m) out.push(rec('media', r.id, r));
  const mediaIds = m.map((r) => r.id);
  if (mediaIds.length) {
    for (let i = 0; i < mediaIds.length; i += 500) {
      const vs = await db
        .select()
        .from(mediaVariants)
        .where(inArray(mediaVariants.mediaId, mediaIds.slice(i, i + 500)));
      for (const v of vs) out.push(rec('variant', `${v.mediaId}:${v.variant}`, v));
    }
  }
  const es = await db.select().from(entries).where(eq(entries.tripId, tripId));
  for (const r of es) out.push(rec('entry', r.id, r));
  const ss = await db.select().from(songs).where(eq(songs.tripId, tripId));
  for (const r of ss) out.push(rec('song', r.id, r));
  const ps = await db.select().from(dayPosts).where(eq(dayPosts.tripId, tripId));
  for (const r of ps) out.push(rec('post', r.id, r));
  const ds = await db.select().from(tripDays).where(eq(tripDays.tripId, tripId));
  for (const r of ds) out.push(rec('day', r.id, r));

  // People without an account who appear in this trip (participants, or named on a photo/note):
  // their names travel with the trip, encrypted with its key. Accounts come from the server's profiles.
  const named = new Set<string>(links.map((l) => l.personId));
  for (const r of m) for (const p of [r.addedById, r.locationSetById]) if (p) named.add(p);
  for (const r of [...es, ...ps]) if (r.authorId) named.add(r.authorId);
  for (const r of ss) if (r.addedById) named.add(r.addedById);
  const legacy = [...named].filter((id) => !accountIds.has(id));
  if (legacy.length) {
    const ppl = await db.select().from(people).where(inArray(people.id, legacy));
    for (const p of ppl) out.push(rec('person', p.id, p));
  }
  return out;
}

/** Ids of the media in a trip with their status and owner label, for gating pushes. */
export function mediaStatusOf(records: LocalRecord[]): Map<string, string> {
  const s = new Map<string, string>();
  for (const r of records) if (r.kind === 'media') s.set(r.id, r.row.status as string);
  return s;
}

/**
 * A pulled row's label must match who owns it on the server: a member can't push a photo
 * "by Anna". Labels naming a person without an account (from before sign-in) are kept.
 */
export function fixOwner(kind: Kind, row: Row, ownerId: string, accountIds: Set<string>): Row {
  const field = OWNER_FIELD[kind];
  if (!field) return row;
  const v = row[field] as string | null | undefined;
  if (v && !accountIds.has(v)) return row;
  return v === ownerId ? row : { ...row, [field]: ownerId };
}

/** Write a pulled row into the local table (insert or replace). */
export async function applyRow(db: AppDb, kind: Kind, row: Row, accountIds: Set<string>): Promise<void> {
  switch (kind) {
    case 'trip': {
      const r = row as typeof trips.$inferInsert;
      await db.insert(trips).values(r).onConflictDoUpdate({ target: trips.id, set: r });
      return;
    }
    case 'person': {
      const r = row as typeof people.$inferInsert;
      if (accountIds.has(r.id)) return; // accounts are named by their profile
      await db.insert(people).values(r).onConflictDoUpdate({ target: people.id, set: r });
      return;
    }
    case 'tripPerson': {
      const r = row as typeof tripPeople.$inferInsert;
      await db
        .insert(tripPeople)
        .values(r)
        .onConflictDoUpdate({ target: [tripPeople.tripId, tripPeople.personId], set: r });
      return;
    }
    case 'media': {
      const r = row as typeof media.$inferInsert;
      await db.insert(media).values(r).onConflictDoUpdate({ target: media.id, set: r });
      return;
    }
    case 'variant': {
      const r = row as typeof mediaVariants.$inferInsert;
      await db
        .insert(mediaVariants)
        .values(r)
        .onConflictDoUpdate({ target: [mediaVariants.mediaId, mediaVariants.variant], set: r });
      return;
    }
    case 'entry': {
      const r = row as typeof entries.$inferInsert;
      await db.insert(entries).values(r).onConflictDoUpdate({ target: entries.id, set: r });
      return;
    }
    case 'song': {
      const r = row as typeof songs.$inferInsert;
      await db.insert(songs).values(r).onConflictDoUpdate({ target: songs.id, set: r });
      return;
    }
    case 'post': {
      const r = row as typeof dayPosts.$inferInsert;
      await db.insert(dayPosts).values(r).onConflictDoUpdate({ target: dayPosts.id, set: r });
      return;
    }
    case 'day': {
      const r = row as typeof tripDays.$inferInsert;
      await db.insert(tripDays).values(r).onConflictDoUpdate({ target: tripDays.id, set: r });
      return;
    }
  }
}

/** Local trips (all, deleted ones too). */
export async function listLocalTrips(db: AppDb): Promise<{ id: string; deletedAt: string | null }[]> {
  return db.select({ id: trips.id, deletedAt: trips.deletedAt }).from(trips);
}

/** Account people linked to a trip (live links), for sharing the trip key with them. */
export async function tripAccountLinks(db: AppDb, tripId: string, accountIds: Set<string>) {
  const rows = await db
    .select()
    .from(tripPeople)
    .where(and(eq(tripPeople.tripId, tripId)));
  return rows.filter((r) => accountIds.has(r.personId)).map((r) => ({ userId: r.personId, deleted: r.deletedAt !== null }));
}
