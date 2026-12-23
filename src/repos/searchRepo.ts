import { and, eq, isNull, ne, sql } from 'drizzle-orm';

import { entries, media, people, songs, tripPeople, trips } from '../db/schema';
import type { Bounds, SearchDoc } from '../domain/search';
import type { UUID } from '../domain/types';
import type { RepoContext } from './context';

/**
 * Data for the home search. Matching itself happens in domain/search.ts (accent-insensitive,
 * which SQLite's LIKE can't do for Slovak/Czech text).
 * E2E: once text is encrypted, this is the only place that needs decrypted text — search stays on device.
 */
export function createSearchRepo(ctx: RepoContext) {
  const { db } = ctx;
  const liveTrip = isNull(trips.deletedAt);

  return {
    /** All searchable text of live trips. */
    async documents(): Promise<SearchDoc[]> {
      const docs: SearchDoc[] = [];
      for (const t of await db.select().from(trips).where(liveTrip)) {
        docs.push({ tripId: t.id, kind: 'title', text: t.title });
        if (t.place) docs.push({ tripId: t.id, kind: 'place', text: t.place });
        if (t.description) docs.push({ tripId: t.id, kind: 'description', text: t.description });
        for (const f of t.facts) docs.push({ tripId: t.id, kind: 'fact', text: `${f.label}: ${f.value}` });
      }
      const es = await db
        .select({ tripId: entries.tripId, id: entries.id, body: entries.body, at: entries.happenedAt, tz: entries.tzOffsetMin })
        .from(entries)
        .innerJoin(trips, eq(trips.id, entries.tripId))
        .where(and(isNull(entries.deletedAt), liveTrip, ne(entries.body, '')));
      for (const e of es) docs.push({ tripId: e.tripId, kind: 'note', text: e.body, refId: e.id });
      const ms = await db
        .select({ tripId: media.tripId, id: media.id, caption: media.caption })
        .from(media)
        .innerJoin(trips, eq(trips.id, media.tripId))
        .where(and(isNull(media.deletedAt), liveTrip, ne(media.caption, '')));
      for (const m of ms) docs.push({ tripId: m.tripId, kind: 'caption', text: m.caption, refId: m.id });
      const ss = await db
        .select({ tripId: songs.tripId, id: songs.id, title: songs.title, artist: songs.artist, day: songs.day })
        .from(songs)
        .innerJoin(trips, eq(trips.id, songs.tripId))
        .where(and(isNull(songs.deletedAt), liveTrip));
      for (const s of ss)
        docs.push({
          tripId: s.tripId,
          kind: 'song',
          text: s.artist ? `${s.title} — ${s.artist}` : s.title,
          refId: s.id,
          day: s.day ?? undefined,
        });
      const names = await db
        .select({ tripId: tripPeople.tripId, name: people.name })
        .from(tripPeople)
        .innerJoin(people, eq(people.id, tripPeople.personId))
        .innerJoin(trips, eq(trips.id, tripPeople.tripId))
        .where(and(isNull(tripPeople.deletedAt), isNull(people.deletedAt), liveTrip));
      for (const n of names) docs.push({ tripId: n.tripId, kind: 'member', text: n.name });
      return docs;
    },

    /** Trips with photos or notes inside `bounds`, with how many. */
    async tripsWithin([w, s, e, n]: Bounds): Promise<{ tripId: UUID; count: number }[]> {
      // Bounds crossing the antimeridian (w > e) wrap around.
      const lonIn = (col: typeof media.lon | typeof entries.lon) =>
        w <= e ? sql`${col} between ${w} and ${e}` : sql`(${col} >= ${w} or ${col} <= ${e})`;
      const m = await db
        .select({ tripId: media.tripId, n: sql<number>`count(*)` })
        .from(media)
        .innerJoin(trips, eq(trips.id, media.tripId))
        .where(and(isNull(media.deletedAt), liveTrip, sql`${media.lat} between ${s} and ${n}`, lonIn(media.lon)))
        .groupBy(media.tripId);
      const en = await db
        .select({ tripId: entries.tripId, n: sql<number>`count(*)` })
        .from(entries)
        .innerJoin(trips, eq(trips.id, entries.tripId))
        .where(and(isNull(entries.deletedAt), liveTrip, sql`${entries.lat} between ${s} and ${n}`, lonIn(entries.lon)))
        .groupBy(entries.tripId);
      const counts = new Map<UUID, number>();
      for (const r of [...m, ...en]) counts.set(r.tripId, (counts.get(r.tripId) ?? 0) + Number(r.n));
      return [...counts].map(([tripId, count]) => ({ tripId, count })).sort((a, b) => b.count - a.count);
    },
  };
}

export type SearchRepo = ReturnType<typeof createSearchRepo>;
