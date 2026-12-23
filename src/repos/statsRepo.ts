import { and, eq, isNotNull, isNull, sql } from 'drizzle-orm';

import { dayPosts, entries, media, people, tripPeople, trips } from '../db/schema';
import type { Contribution, StatItem } from '../domain/stats';
import type { UUID } from '../domain/types';
import type { RepoContext } from './context';

/** Read-only aggregates for the dashboard and "who added what". */
export function createStatsRepo(ctx: RepoContext) {
  const { db } = ctx;
  const liveTrip = isNull(trips.deletedAt);

  return {
    /**
     * Per trip and member: photos/videos added, notes written, places set
     * (notes with a place + photo locations set by hand) and board posts.
     */
    async contributions(tripId?: UUID): Promise<Contribution[]> {
      const byTrip = <T>(col: T) => (tripId ? eq(col as never, tripId) : undefined);
      const mediaRows = await db
        .select({
          tripId: media.tripId,
          personId: media.addedById,
          photos: sql<number>`sum(case when ${media.kind} = 'photo' then 1 else 0 end)`,
          videos: sql<number>`sum(case when ${media.kind} = 'video' then 1 else 0 end)`,
        })
        .from(media)
        .innerJoin(trips, eq(trips.id, media.tripId))
        .where(and(isNull(media.deletedAt), liveTrip, isNotNull(media.addedById), byTrip(media.tripId)))
        .groupBy(media.tripId, media.addedById);
      const placeRows = await db
        .select({ tripId: media.tripId, personId: media.locationSetById, n: sql<number>`count(*)` })
        .from(media)
        .innerJoin(trips, eq(trips.id, media.tripId))
        .where(and(isNull(media.deletedAt), liveTrip, isNotNull(media.locationSetById), byTrip(media.tripId)))
        .groupBy(media.tripId, media.locationSetById);
      const entryRows = await db
        .select({
          tripId: entries.tripId,
          personId: entries.authorId,
          notes: sql<number>`count(*)`,
          places: sql<number>`sum(case when ${entries.lat} is not null then 1 else 0 end)`,
        })
        .from(entries)
        .innerJoin(trips, eq(trips.id, entries.tripId))
        .where(and(isNull(entries.deletedAt), liveTrip, isNotNull(entries.authorId), byTrip(entries.tripId)))
        .groupBy(entries.tripId, entries.authorId);
      const postRows = await db
        .select({ tripId: dayPosts.tripId, personId: dayPosts.authorId, n: sql<number>`count(*)` })
        .from(dayPosts)
        .innerJoin(trips, eq(trips.id, dayPosts.tripId))
        .where(and(isNull(dayPosts.deletedAt), liveTrip, isNotNull(dayPosts.authorId), byTrip(dayPosts.tripId)))
        .groupBy(dayPosts.tripId, dayPosts.authorId);

      const out = new Map<string, Contribution>();
      const at = (t: UUID, p: UUID) => {
        const k = `${t}|${p}`;
        let c = out.get(k);
        if (!c) {
          c = { tripId: t, personId: p, photos: 0, videos: 0, notes: 0, places: 0, posts: 0 };
          out.set(k, c);
        }
        return c;
      };
      for (const r of mediaRows) {
        const c = at(r.tripId, r.personId!);
        c.photos += Number(r.photos);
        c.videos += Number(r.videos);
      }
      for (const r of placeRows) at(r.tripId, r.personId!).places += Number(r.n);
      for (const r of entryRows) {
        const c = at(r.tripId, r.personId!);
        c.notes += Number(r.notes);
        c.places += Number(r.places);
      }
      for (const r of postRows) at(r.tripId, r.personId!).posts += Number(r.n);

      // Drop contributions of deleted members.
      const alive = new Set((await db.select({ id: people.id }).from(people).where(isNull(people.deletedAt))).map((p) => p.id));
      return [...out.values()].filter((c) => alive.has(c.personId));
    },

    /** Every dated or geotagged moment (photos, videos, notes) of live trips, for the dashboard. */
    async items(): Promise<StatItem[]> {
      const m = await db
        .select({ tripId: media.tripId, at: media.takenAt, tz: media.tzOffsetMin, lat: media.lat, lon: media.lon, kind: media.kind })
        .from(media)
        .innerJoin(trips, eq(trips.id, media.tripId))
        .where(and(isNull(media.deletedAt), liveTrip, sql`${media.status} != 'failed'`));
      const e = await db
        .select({ tripId: entries.tripId, at: entries.happenedAt, tz: entries.tzOffsetMin, lat: entries.lat, lon: entries.lon })
        .from(entries)
        .innerJoin(trips, eq(trips.id, entries.tripId))
        .where(and(isNull(entries.deletedAt), liveTrip));
      return [...m, ...e.map((x) => ({ ...x, kind: 'note' as const }))];
    },

    /** Trip ↔ member links ("who was there"). */
    async tripMembers(): Promise<{ tripId: UUID; personId: UUID }[]> {
      return db
        .select({ tripId: tripPeople.tripId, personId: tripPeople.personId })
        .from(tripPeople)
        .innerJoin(people, eq(people.id, tripPeople.personId))
        .innerJoin(trips, eq(trips.id, tripPeople.tripId))
        .where(and(isNull(tripPeople.deletedAt), isNull(people.deletedAt), liveTrip));
    },
  };
}

export type StatsRepo = ReturnType<typeof createStatsRepo>;
