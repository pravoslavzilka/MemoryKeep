import { and, asc, eq, isNull, sql } from 'drizzle-orm';

import { entries, songs, trips } from '../db/schema';
import type { ISODate, Song, UUID } from '../domain/types';
import { NotFoundError, ValidationError, type RepoContext } from './context';
import { checkMember } from './memberCheck';
import { assertCanChange, ownerFor } from './ownership';
import { normDate } from './validate';

export interface NewSong {
  tripId: UUID;
  day?: ISODate | null;
  entryId?: UUID | null;
  title: string;
  artist?: string;
  url?: string | null;
  addedById?: UUID | null;
}

export type SongPatch = Partial<Pick<NewSong, 'title' | 'artist' | 'url' | 'day'>>;

/** A song as edited in a note: `id` set for songs that already exist. */
export interface SongDraft {
  id?: UUID;
  title: string;
  artist: string;
  url: string | null;
}

type SongRow = typeof songs.$inferSelect;

const toSong = (r: SongRow): Song => ({
  id: r.id,
  createdAt: r.createdAt,
  updatedAt: r.updatedAt,
  deletedAt: r.deletedAt,
  tripId: r.tripId,
  day: r.day,
  entryId: r.entryId,
  title: r.title,
  artist: r.artist,
  url: r.url,
  addedById: r.addedById,
});

const MAX = 200;

function cleanTitle(title: string): string {
  const t = title.trim();
  if (!t) throw new ValidationError('Pieseň potrebuje názov');
  if (t.length > MAX) throw new ValidationError(`Názov piesne môže mať najviac ${MAX} znakov`);
  return t;
}

function cleanArtist(artist: string | undefined): string {
  const a = (artist ?? '').trim();
  if (a.length > MAX) throw new ValidationError(`Interpret môže mať najviac ${MAX} znakov`);
  return a;
}

/** Only http(s) links (they are opened in the browser / music app). */
function cleanUrl(url: string | null | undefined): string | null {
  const u = (url ?? '').trim();
  if (!u) return null;
  if (!/^https?:\/\/\S+$/i.test(u) || u.length > 1000) throw new ValidationError('Odkaz na pieseň musí začínať http:// alebo https://');
  return u;
}

const order = [sql`${songs.day} IS NULL`, asc(songs.day), asc(songs.createdAt), asc(songs.id)] as const;

/** "What we listened to": songs per trip day, optionally attached to a note. */
export function createSongsRepo(ctx: RepoContext) {
  const { db } = ctx;
  const live = isNull(songs.deletedAt);

  async function mustGet(id: UUID): Promise<Song> {
    const row = await db
      .select()
      .from(songs)
      .where(and(eq(songs.id, id), live))
      .get();
    if (!row) throw new NotFoundError('Song', id);
    return toSong(row);
  }

  async function checkTrip(tripId: UUID) {
    const t = await db
      .select({ id: trips.id })
      .from(trips)
      .where(and(eq(trips.id, tripId), isNull(trips.deletedAt)))
      .get();
    if (!t) throw new ValidationError(`Pieseň musí patriť k existujúcemu výletu (${tripId})`);
  }

  async function checkEntry(tripId: UUID, entryId: UUID | null | undefined): Promise<UUID | null> {
    if (!entryId) return null;
    const e = await db
      .select({ id: entries.id })
      .from(entries)
      .where(and(eq(entries.id, entryId), eq(entries.tripId, tripId), isNull(entries.deletedAt)))
      .get();
    if (!e) throw new ValidationError('Pieseň sa dá priložiť len k poznámke z toho istého výletu');
    return entryId;
  }

  async function create(input: NewSong): Promise<Song> {
    await checkTrip(input.tripId);
    const now = ctx.clock();
    const row: SongRow = {
      id: ctx.newId(),
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
      tripId: input.tripId,
      day: normDate(input.day),
      entryId: await checkEntry(input.tripId, input.entryId),
      title: cleanTitle(input.title),
      artist: cleanArtist(input.artist),
      url: cleanUrl(input.url),
      addedById: await checkMember(db, ownerFor(ctx, input.addedById)),
    };
    await db.insert(songs).values(row);
    ctx.events.emit({ topic: 'songs', tripId: row.tripId, id: row.id });
    return toSong(row);
  }

  async function update(id: UUID, patch: SongPatch): Promise<Song> {
    const s = await mustGet(id);
    assertCanChange(ctx, s.addedById, 'song');
    return updateRow(s, patch);
  }

  async function updateRow(s: Song, patch: SongPatch): Promise<Song> {
    const id = s.id;
    await db
      .update(songs)
      .set({
        title: patch.title !== undefined ? cleanTitle(patch.title) : s.title,
        artist: patch.artist !== undefined ? cleanArtist(patch.artist) : s.artist,
        url: patch.url !== undefined ? cleanUrl(patch.url) : s.url,
        day: patch.day !== undefined ? normDate(patch.day) : s.day,
        updatedAt: ctx.clock(),
      })
      .where(eq(songs.id, id));
    ctx.events.emit({ topic: 'songs', tripId: s.tripId, id });
    return mustGet(id);
  }

  async function softDelete(id: UUID): Promise<void> {
    const s = await mustGet(id);
    assertCanChange(ctx, s.addedById, 'song');
    await removeRow(s);
  }

  async function removeRow(s: Song): Promise<void> {
    const id = s.id;
    const now = ctx.clock();
    await db.update(songs).set({ deletedAt: now, updatedAt: now }).where(eq(songs.id, id));
    ctx.events.emit({ topic: 'songs', tripId: s.tripId, id });
  }

  async function listByEntry(entryId: UUID): Promise<Song[]> {
    const rows = await db
      .select()
      .from(songs)
      .where(and(eq(songs.entryId, entryId), live))
      .orderBy(asc(songs.createdAt), asc(songs.id));
    return rows.map(toSong);
  }

  return {
    mustGet,
    create,
    update,
    softDelete,
    listByEntry,

    async listByTrip(tripId: UUID): Promise<Song[]> {
      const rows = await db
        .select()
        .from(songs)
        .where(and(eq(songs.tripId, tripId), live))
        .orderBy(...order);
      return rows.map(toSong);
    },

    /**
     * Makes a note's songs match `drafts`: updates the existing ones, adds new ones and
     * removes (soft-deletes) the rest. All of them get the note's day.
     */
    async replaceForEntry(
      tripId: UUID,
      entryId: UUID,
      day: ISODate | null,
      drafts: SongDraft[],
      addedById: UUID | null = null,
    ): Promise<Song[]> {
      await checkEntry(tripId, entryId);
      // A note's songs belong to the note: whoever may edit the note may change them.
      const entry = await db.select({ authorId: entries.authorId }).from(entries).where(eq(entries.id, entryId)).get();
      assertCanChange(ctx, entry?.authorId ?? null, 'note');
      const current = await listByEntry(entryId);
      const keep = new Set(drafts.flatMap((d) => (d.id ? [d.id] : [])));
      for (const s of current) if (!keep.has(s.id)) await removeRow(s);
      for (const d of drafts) {
        const existing = d.id ? current.find((s) => s.id === d.id) : undefined;
        if (existing) await updateRow(existing, { title: d.title, artist: d.artist, url: d.url, day });
        else await create({ tripId, entryId, day, title: d.title, artist: d.artist, url: d.url, addedById });
      }
      return listByEntry(entryId);
    },
  };
}

export type SongsRepo = ReturnType<typeof createSongsRepo>;
