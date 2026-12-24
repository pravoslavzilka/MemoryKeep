import { and, eq, inArray, isNotNull, isNull, sql } from 'drizzle-orm';

import { media, mediaVariants, trips } from '../db/schema';
import { toGeoPoint } from '../domain/geo';
import type {
  GeoPoint,
  ISOInstant,
  Media,
  MediaKind,
  MediaStatus,
  MediaStatusReason,
  MediaVariant,
  TakenAtSource,
  UUID,
  VariantKind,
} from '../domain/types';
import { extForMime, mediaStorageKey } from '../storage/keys';
import type { FileSource } from '../storage/types';
import { NotFoundError, PermissionError, ValidationError, type RepoContext } from './context';
import { checkMember } from './memberCheck';
import { assertCanChange, ownerFor } from './ownership';
import { normInstant, normLocation, normTzOffset } from './validate';

export interface NewMedia {
  tripId: UUID;
  kind: MediaKind;
  mime: string;
  originalFilename: string;
  bytes: number;
  takenAt?: ISOInstant | null;
  takenAtSource?: TakenAtSource | null;
  tzOffsetMin?: number | null;
  /** Location read from the file (EXIF). */
  location?: GeoPoint | null;
  width?: number | null;
  height?: number | null;
  durationS?: number | null;
  /** Member who took / added it. */
  addedById?: UUID | null;
}

/** Fields the import pipeline fills in after reading metadata. */
export type MediaMetadataPatch = Partial<
  Pick<NewMedia, 'mime' | 'takenAt' | 'takenAtSource' | 'tzOffsetMin' | 'location' | 'width' | 'height' | 'durationS'>
>;

export interface VariantMeta {
  mime: string;
  width?: number | null;
  height?: number | null;
}

type MediaRow = typeof media.$inferSelect;
type VariantRow = typeof mediaVariants.$inferSelect;

const toMedia = (r: MediaRow): Media => ({
  id: r.id,
  createdAt: r.createdAt,
  updatedAt: r.updatedAt,
  deletedAt: r.deletedAt,
  tripId: r.tripId,
  kind: r.kind,
  mime: r.mime,
  originalFilename: r.originalFilename,
  takenAt: r.takenAt,
  takenAtSource: r.takenAtSource,
  tzOffsetMin: r.tzOffsetMin,
  location: toGeoPoint(r.lat, r.lon),
  locationSource: r.locationSource,
  width: r.width,
  height: r.height,
  durationS: r.durationS,
  bytes: r.bytes,
  caption: r.caption,
  addedById: r.addedById,
  locationSetById: r.locationSetById,
  status: r.status,
  statusReason: r.statusReason,
});

const toVariant = (r: VariantRow): MediaVariant => ({
  mediaId: r.mediaId,
  variant: r.variant,
  storageKey: r.storageKey,
  mime: r.mime,
  width: r.width,
  height: r.height,
  bytes: r.bytes,
});

/** Time order: by instant, undated last, then by creation. */
const timeOrder = [sql`${media.takenAt} IS NULL`, media.takenAt, media.createdAt, media.id] as const;

export function createMediaRepo(ctx: RepoContext) {
  const { db } = ctx;
  const live = isNull(media.deletedAt);

  async function get(id: UUID): Promise<Media | null> {
    const row = await db
      .select()
      .from(media)
      .where(and(eq(media.id, id), live))
      .get();
    return row ? toMedia(row) : null;
  }

  async function mustGet(id: UUID): Promise<Media> {
    const m = await get(id);
    if (!m) throw new NotFoundError('Media', id);
    return m;
  }

  async function write(id: UUID, tripId: UUID, set: Partial<MediaRow>): Promise<Media> {
    await db
      .update(media)
      .set({ ...set, updatedAt: ctx.clock() })
      .where(eq(media.id, id));
    ctx.events.emit({ topic: 'media', tripId, id });
    return mustGet(id);
  }

  return {
    get,
    mustGet,

    /** All live media of a trip in time order (any status). */
    async listByTrip(tripId: UUID): Promise<Media[]> {
      const rows = await db
        .select()
        .from(media)
        .where(and(eq(media.tripId, tripId), live))
        .orderBy(...timeOrder);
      return rows.map(toMedia);
    },

    async listGeotagged(tripId: UUID): Promise<Media[]> {
      const rows = await db
        .select()
        .from(media)
        .where(and(eq(media.tripId, tripId), live, isNotNull(media.lat), isNotNull(media.lon)))
        .orderBy(...timeOrder);
      return rows.map(toMedia);
    },

    async listByIds(ids: UUID[]): Promise<Media[]> {
      if (ids.length === 0) return [];
      const rows = await db
        .select()
        .from(media)
        .where(and(inArray(media.id, ids), live));
      const byId = new Map(rows.map((r) => [r.id, toMedia(r)]));
      return ids.flatMap((id) => byId.get(id) ?? []);
    },

    async countByTrip(tripId: UUID): Promise<number> {
      const row = await db
        .select({ n: sql<number>`count(*)` })
        .from(media)
        .where(and(eq(media.tripId, tripId), live))
        .get();
      return Number(row?.n ?? 0);
    },

    /** Same trip + same filename + same size + same takenAt (both null counts as equal). */
    async findDuplicate(tripId: UUID, key: { originalFilename: string; bytes: number; takenAt: ISOInstant | null }): Promise<Media | null> {
      const takenAt = normInstant(key.takenAt);
      const row = await db
        .select()
        .from(media)
        .where(
          and(
            eq(media.tripId, tripId),
            live,
            eq(media.originalFilename, key.originalFilename),
            eq(media.bytes, key.bytes),
            takenAt === null ? isNull(media.takenAt) : eq(media.takenAt, takenAt),
            sql`${media.status} != 'failed'`,
          ),
        )
        .get();
      return row ? toMedia(row) : null;
    },

    /** Creates the record in status 'importing'. */
    async create(input: NewMedia): Promise<Media> {
      const trip = await db
        .select({ id: trips.id })
        .from(trips)
        .where(and(eq(trips.id, input.tripId), isNull(trips.deletedAt)))
        .get();
      if (!trip) throw new ValidationError(`Fotka musí patriť k existujúcemu výletu (${input.tripId})`);
      if (!Number.isInteger(input.bytes) || input.bytes < 0) throw new ValidationError('Neplatná veľkosť súboru');

      const now = ctx.clock();
      const location = normLocation(input.location);
      const takenAt = normInstant(input.takenAt);
      const row: MediaRow = {
        id: ctx.newId(),
        createdAt: now,
        updatedAt: now,
        deletedAt: null,
        tripId: input.tripId,
        kind: input.kind,
        mime: input.mime,
        originalFilename: input.originalFilename,
        takenAt,
        takenAtSource: takenAt ? (input.takenAtSource ?? 'exif') : null,
        tzOffsetMin: normTzOffset(input.tzOffsetMin),
        lat: location?.lat ?? null,
        lon: location?.lon ?? null,
        locationSource: location ? 'exif' : null,
        width: input.width ?? null,
        height: input.height ?? null,
        durationS: input.durationS ?? null,
        bytes: input.bytes,
        caption: '',
        addedById: await checkMember(db, ownerFor(ctx, input.addedById)),
        locationSetById: null,
        status: 'importing',
        statusReason: null,
      };
      await db.insert(media).values(row);
      ctx.events.emit({ topic: 'media', tripId: row.tripId, id: row.id });
      return toMedia(row);
    },

    /** Metadata read from the file during import. */
    async setMetadata(id: UUID, patch: MediaMetadataPatch): Promise<Media> {
      const m = await mustGet(id);
      const set: Partial<MediaRow> = {};
      if (patch.mime !== undefined) set.mime = patch.mime;
      if (patch.takenAt !== undefined) {
        set.takenAt = normInstant(patch.takenAt);
        set.takenAtSource = set.takenAt ? (patch.takenAtSource ?? 'exif') : null;
      }
      if (patch.tzOffsetMin !== undefined) set.tzOffsetMin = normTzOffset(patch.tzOffsetMin);
      if (patch.location !== undefined) {
        const loc = normLocation(patch.location);
        set.lat = loc?.lat ?? null;
        set.lon = loc?.lon ?? null;
        set.locationSource = loc ? 'exif' : null;
      }
      if (patch.width !== undefined) set.width = patch.width;
      if (patch.height !== undefined) set.height = patch.height;
      if (patch.durationS !== undefined) set.durationS = patch.durationS;
      return write(id, m.tripId, set);
    },

    async setStatus(id: UUID, status: MediaStatus, reason: MediaStatusReason | null = null): Promise<Media> {
      const m = await mustGet(id);
      return write(id, m.tripId, { status, statusReason: reason });
    },

    async setCaption(id: UUID, caption: string): Promise<Media> {
      const m = await mustGet(id);
      // A photo's details are its uploader's (the server only accepts their changes).
      assertCanChange(ctx, m.addedById, 'photo');
      return write(id, m.tripId, { caption });
    },

    /** User-set location (null clears it); `byId` = member who set it. */
    async setLocation(id: UUID, location: GeoPoint | null, byId: UUID | null = null): Promise<Media> {
      const m = await mustGet(id);
      // A photo's details are its uploader's (the server only accepts their changes).
      assertCanChange(ctx, m.addedById, 'photo');
      const loc = normLocation(location);
      return write(id, m.tripId, {
        lat: loc?.lat ?? null,
        lon: loc?.lon ?? null,
        locationSource: loc ? 'manual' : null,
        locationSetById: loc ? await checkMember(db, byId) : null,
      });
    },

    /**
     * "Photo by": the member who took / added it (null = unknown).
     * With sign-in on, only the admin can relabel photos from before sign-in; nobody can give theirs away.
     */
    async setAddedBy(id: UUID, personId: UUID | null): Promise<Media> {
      const m = await mustGet(id);
      const actor = ctx.actor?.();
      if (actor && (m.addedById === actor.id ? personId !== actor.id : !actor.isAdmin)) {
        throw new PermissionError('The uploader of a photo cannot be changed');
      }
      assertCanChange(ctx, m.addedById, 'photo');
      return write(id, m.tripId, { addedById: await checkMember(db, personId) });
    },

    /** Live media with the given status reason, across trips (e.g. HEIC that still needs converting). */
    async listByStatusReason(reason: MediaStatusReason): Promise<Media[]> {
      const rows = await db
        .select()
        .from(media)
        .where(and(live, eq(media.statusReason, reason)))
        .orderBy(...timeOrder);
      return rows.map(toMedia);
    },

    /** User-corrected capture time. */
    async setTakenAt(id: UUID, takenAt: ISOInstant | null, tzOffsetMin: number | null): Promise<Media> {
      const m = await mustGet(id);
      // A photo's details are its uploader's (the server only accepts their changes).
      assertCanChange(ctx, m.addedById, 'photo');
      const t = normInstant(takenAt);
      return write(id, m.tripId, {
        takenAt: t,
        tzOffsetMin: normTzOffset(tzOffsetMin),
        takenAtSource: t ? 'manual' : null,
      });
    },

    /**
     * Stores a file (original or derived) and records it. Re-putting a variant replaces it.
     * The original must never be replaced once written.
     */
    async putVariant(mediaId: UUID, variant: VariantKind, source: FileSource, meta: VariantMeta): Promise<MediaVariant> {
      const m = await mustGet(mediaId);
      const existing = await db
        .select()
        .from(mediaVariants)
        .where(and(eq(mediaVariants.mediaId, mediaId), eq(mediaVariants.variant, variant)))
        .get();
      if (variant === 'original' && existing && existing.deletedAt === null) {
        throw new ValidationError('Originál fotky sa nikdy neprepisuje');
      }

      const key = mediaStorageKey(mediaId, variant, extForMime(meta.mime, m.originalFilename));
      // E2E: encrypt with the key of trip m.tripId before storing.
      // SYNC: enqueue upload of `key` (originals first-class, variants optional).
      const { bytes } = await ctx.files.put(key, source);
      if (existing && existing.storageKey !== key) await ctx.files.delete(existing.storageKey);

      const now = ctx.clock();
      const row: VariantRow = {
        mediaId,
        variant,
        storageKey: key,
        mime: meta.mime,
        width: meta.width ?? null,
        height: meta.height ?? null,
        bytes,
        createdAt: existing?.createdAt ?? now,
        updatedAt: now,
        deletedAt: null,
      };
      await db
        .insert(mediaVariants)
        .values(row)
        .onConflictDoUpdate({
          target: [mediaVariants.mediaId, mediaVariants.variant],
          set: {
            storageKey: row.storageKey,
            mime: row.mime,
            width: row.width,
            height: row.height,
            bytes: row.bytes,
            updatedAt: now,
            deletedAt: null,
          },
        });
      ctx.events.emit({ topic: 'media', tripId: m.tripId, id: mediaId });
      return toVariant(row);
    },

    async listVariants(mediaId: UUID): Promise<MediaVariant[]> {
      const rows = await db
        .select()
        .from(mediaVariants)
        .where(and(eq(mediaVariants.mediaId, mediaId), isNull(mediaVariants.deletedAt)));
      return rows.map(toVariant);
    },

    /** URL of the first available variant in `prefer` order, e.g. ['thumb', 'preview', 'original']. */
    async getVariantUrl(mediaId: UUID, prefer: VariantKind[]): Promise<{ url: string; variant: MediaVariant } | null> {
      if (prefer.length === 0) return null;
      const rows = await db
        .select()
        .from(mediaVariants)
        .where(and(eq(mediaVariants.mediaId, mediaId), inArray(mediaVariants.variant, prefer), isNull(mediaVariants.deletedAt)));
      for (const kind of prefer) {
        const row = rows.find((r) => r.variant === kind);
        if (!row) continue;
        const url = await ctx.files.getUrl(row.storageKey);
        if (url) return { url, variant: toVariant(row) };
      }
      return null;
    },

    /** Reads a stored file's bytes (e.g. the original for re-generating variants). */
    async readVariant(mediaId: UUID, variant: VariantKind): Promise<Blob | null> {
      const row = await db
        .select()
        .from(mediaVariants)
        .where(and(eq(mediaVariants.mediaId, mediaId), eq(mediaVariants.variant, variant), isNull(mediaVariants.deletedAt)))
        .get();
      return row ? ctx.files.get(row.storageKey) : null;
    },

    /**
     * Soft-deletes the item. Files are kept for now so an undo/sync can restore them.
     * SYNC: a later garbage-collection pass deletes files of rows deleted long ago.
     */
    async softDelete(id: UUID): Promise<void> {
      const m = await mustGet(id);
      assertCanChange(ctx, m.addedById, 'photo');
      const now = ctx.clock();
      await db.update(media).set({ deletedAt: now, updatedAt: now }).where(eq(media.id, id));
      await db
        .update(trips)
        .set({ coverMediaId: null, updatedAt: now })
        .where(and(eq(trips.id, m.tripId), eq(trips.coverMediaId, id)));
      ctx.events.emit({ topic: 'media', tripId: m.tripId, id });
      ctx.events.emit({ topic: 'trips', tripId: m.tripId, id: m.tripId });
    },
  };
}

export type MediaRepo = ReturnType<typeof createMediaRepo>;
