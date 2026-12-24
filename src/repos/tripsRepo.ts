import { and, desc, eq, isNotNull, isNull, sql } from 'drizzle-orm';

import { media, people, tripPeople, trips } from '../db/schema';
import { centroid } from '../domain/geo';
import { boundsOf } from '../domain/timeline';
import type { GeoPoint, ISODate, ISOInstant, Trip, TripFact, UUID } from '../domain/types';
import { NotFoundError, ValidationError, type RepoContext } from './context';
import { assertAdmin } from './ownership';
import { normDate, normIcon } from './validate';

export interface NewTrip {
  title: string;
  description?: string;
  startDate?: ISODate | null;
  endDate?: ISODate | null;
  icon?: string | null;
  place?: string | null;
}

export type TripPatch = Partial<
  Pick<Trip, 'title' | 'description' | 'startDate' | 'endDate' | 'coverMediaId' | 'facts' | 'icon' | 'place'>
>;

export interface TripSummary {
  trip: Trip;
  photoCount: number;
  videoCount: number;
  /** trip.coverMediaId, or the earliest ready photo when no cover was chosen. */
  coverMediaId: UUID | null;
  /** A few more photos for previews (spread over the trip, cover excluded). */
  previewMediaIds: UUID[];
  /** Centre of all geotagged media, for the all-trips map. */
  center: GeoPoint | null;
  /** [west, south, east, north] of all geotagged media, for zooming in on the trip. */
  bounds: [number, number, number, number] | null;
  firstTakenAt: ISOInstant | null;
  lastTakenAt: ISOInstant | null;
  personIds: UUID[];
}

type TripRow = typeof trips.$inferSelect;

const toTrip = (r: TripRow): Trip => ({
  id: r.id,
  createdAt: r.createdAt,
  updatedAt: r.updatedAt,
  deletedAt: r.deletedAt,
  title: r.title,
  description: r.description,
  startDate: r.startDate,
  endDate: r.endDate,
  coverMediaId: r.coverMediaId,
  icon: r.icon,
  place: r.place,
  facts: r.facts,
});

const MAX_PLACE = 120;
function cleanPlace(place: string | null | undefined): string | null {
  const p = (place ?? '').trim();
  if (!p) return null;
  if (p.length > MAX_PLACE) throw new ValidationError(`Miesto výletu môže mať najviac ${MAX_PLACE} znakov`);
  return p;
}

/** Up to `n` items spread evenly over the list (first and last included). */
function spread<T>(list: T[], n: number): T[] {
  if (list.length <= n) return list;
  return Array.from({ length: n }, (_, i) => list[Math.round((i * (list.length - 1)) / (n - 1))]!);
}

function cleanTitle(title: string): string {
  const t = title.trim();
  if (!t) throw new ValidationError('Názov výletu nesmie byť prázdny');
  return t;
}

function cleanFacts(facts: TripFact[]): TripFact[] {
  return facts.map((f) => ({ label: f.label.trim(), value: f.value.trim() })).filter((f) => f.label || f.value);
}

function checkRange(start: ISODate | null, end: ISODate | null) {
  if (start && end && start > end) throw new ValidationError('Koniec výletu je pred jeho začiatkom');
}

const PREVIEWS = 6;

export function createTripsRepo(ctx: RepoContext) {
  const { db } = ctx;

  async function get(id: UUID): Promise<Trip | null> {
    const row = await db
      .select()
      .from(trips)
      .where(and(eq(trips.id, id), isNull(trips.deletedAt)))
      .get();
    return row ? toTrip(row) : null;
  }

  async function mustGet(id: UUID): Promise<Trip> {
    const trip = await get(id);
    if (!trip) throw new NotFoundError('Trip', id);
    return trip;
  }

  async function list(): Promise<Trip[]> {
    const rows = await db
      .select()
      .from(trips)
      .where(isNull(trips.deletedAt))
      .orderBy(sql`${trips.startDate} IS NULL`, desc(trips.startDate), desc(trips.createdAt));
    return rows.map(toTrip);
  }

  return {
    get,
    mustGet,
    list,

    async listSummaries(): Promise<TripSummary[]> {
      const all = await list();
      const live = isNull(media.deletedAt);
      const stats = await db
        .select({
          tripId: media.tripId,
          photoCount: sql<number>`sum(case when ${media.kind} = 'photo' then 1 else 0 end)`,
          videoCount: sql<number>`sum(case when ${media.kind} = 'video' then 1 else 0 end)`,
          first: sql<string | null>`min(${media.takenAt})`,
          last: sql<string | null>`max(${media.takenAt})`,
        })
        .from(media)
        .where(live)
        .groupBy(media.tripId);
      const firstPhotos = await db
        .select({ tripId: media.tripId, id: media.id })
        .from(media)
        .where(and(live, eq(media.kind, 'photo'), eq(media.status, 'ready')))
        .orderBy(media.tripId, sql`${media.takenAt} IS NULL`, media.takenAt, media.createdAt);
      const points = await db
        .select({ tripId: media.tripId, lat: media.lat, lon: media.lon })
        .from(media)
        .where(and(live, isNotNull(media.lat), isNotNull(media.lon)));

      const links = await db
        .select({ tripId: tripPeople.tripId, personId: tripPeople.personId })
        .from(tripPeople)
        .innerJoin(people, eq(people.id, tripPeople.personId))
        .where(and(isNull(tripPeople.deletedAt), isNull(people.deletedAt)));
      const peopleBy = new Map<UUID, UUID[]>();
      for (const l of links) peopleBy.set(l.tripId, [...(peopleBy.get(l.tripId) ?? []), l.personId]);

      const statsBy = new Map(stats.map((s) => [s.tripId, s]));
      const photosBy = new Map<UUID, UUID[]>();
      for (const p of firstPhotos) photosBy.set(p.tripId, [...(photosBy.get(p.tripId) ?? []), p.id]);
      const pointsBy = new Map<UUID, GeoPoint[]>();
      for (const p of points) {
        const arr = pointsBy.get(p.tripId) ?? [];
        arr.push({ lat: p.lat!, lon: p.lon! });
        pointsBy.set(p.tripId, arr);
      }

      return all.map((trip) => {
        const s = statsBy.get(trip.id);
        const photos = photosBy.get(trip.id) ?? [];
        const cover = trip.coverMediaId ?? photos[0] ?? null;
        return {
          trip,
          photoCount: Number(s?.photoCount ?? 0),
          videoCount: Number(s?.videoCount ?? 0),
          coverMediaId: cover,
          previewMediaIds: spread(
            photos.filter((id) => id !== cover),
            PREVIEWS,
          ),
          center: centroid(pointsBy.get(trip.id) ?? []),
          bounds: boundsOf(pointsBy.get(trip.id) ?? []),
          firstTakenAt: s?.first ?? null,
          lastTakenAt: s?.last ?? null,
          personIds: peopleBy.get(trip.id) ?? [],
        };
      });
    },

    async create(input: NewTrip): Promise<Trip> {
      const now = ctx.clock();
      const startDate = normDate(input.startDate);
      const endDate = normDate(input.endDate);
      checkRange(startDate, endDate);
      const row: TripRow = {
        id: ctx.newId(),
        createdAt: now,
        updatedAt: now,
        deletedAt: null,
        title: cleanTitle(input.title),
        description: input.description ?? '',
        startDate,
        endDate,
        coverMediaId: null,
        icon: normIcon(input.icon),
        place: cleanPlace(input.place),
        facts: [],
      };
      // E2E: a new trip will get its own symmetric key here.
      await db.insert(trips).values(row);
      ctx.events.emit({ topic: 'trips', tripId: row.id, id: row.id });
      return toTrip(row);
    },

    async update(id: UUID, patch: TripPatch): Promise<Trip> {
      const current = await mustGet(id);
      const next: Trip = {
        ...current,
        ...patch,
        title: patch.title !== undefined ? cleanTitle(patch.title) : current.title,
        startDate: patch.startDate !== undefined ? normDate(patch.startDate) : current.startDate,
        endDate: patch.endDate !== undefined ? normDate(patch.endDate) : current.endDate,
        facts: patch.facts !== undefined ? cleanFacts(patch.facts) : current.facts,
        icon: patch.icon !== undefined ? normIcon(patch.icon) : current.icon,
        place: patch.place !== undefined ? cleanPlace(patch.place) : current.place,
        updatedAt: ctx.clock(),
      };
      checkRange(next.startDate, next.endDate);
      if (patch.coverMediaId) {
        const m = await db
          .select({ id: media.id })
          .from(media)
          .where(and(eq(media.id, patch.coverMediaId), eq(media.tripId, id), isNull(media.deletedAt)))
          .get();
        if (!m) throw new ValidationError('Titulná fotka musí patriť k tomuto výletu');
      }
      await db
        .update(trips)
        .set({
          title: next.title,
          description: next.description,
          startDate: next.startDate,
          endDate: next.endDate,
          coverMediaId: next.coverMediaId,
          icon: next.icon,
          place: next.place,
          facts: next.facts,
          updatedAt: next.updatedAt,
        })
        .where(eq(trips.id, id));
      ctx.events.emit({ topic: 'trips', tripId: id, id });
      return next;
    },

    /** Soft-deletes the trip; its media and entries become unreachable with it. */
    async softDelete(id: UUID): Promise<void> {
      await mustGet(id);
      // A trip holds everyone's photos, so with sign-in on only the admin can delete it.
      assertAdmin(ctx, 'delete a trip');
      const now = ctx.clock();
      await db.update(trips).set({ deletedAt: now, updatedAt: now }).where(eq(trips.id, id));
      ctx.events.emit({ topic: 'trips', tripId: id, id });
    },
  };
}

export type TripsRepo = ReturnType<typeof createTripsRepo>;
