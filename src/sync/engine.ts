import { and, eq } from 'drizzle-orm';

import {
  decryptFile,
  encryptFile,
  fromB64,
  getSodium,
  newKey,
  openJson,
  openSealed,
  sealJson,
  sealToPublicKey,
  toB64,
  type AccountKeys,
} from '../crypto';
import type { AppDb } from '../db/driver';
import { syncFiles, syncRecords, syncTrips } from '../db/schema';
import type { ChangeEmitter, ChangeTopic } from '../repos/events';
import type { FileStore } from '../storage/types';
import {
  APPLY_ORDER,
  applyRow,
  fixOwner,
  listLocalTrips,
  loadTrip,
  mediaStatusOf,
  OWNED,
  TOPIC,
  tripAccountLinks,
  type Kind,
  type LocalRecord,
} from './kinds';
import { SessionEndedError, TripTakenError, type RemoteRecordIn, type SyncRemote } from './remote';
import { readBlobBytes, withTimeout } from './steps';

/** Payload inside each encrypted record. */
interface Payload {
  v: 1;
  row: Record<string, unknown>;
  /** For variants: where the encrypted file is and its key. */
  file?: { remoteKey: string; fileKey: string; bytes: number; mime: string };
}

export interface SyncDeps {
  db: AppDb;
  /** The device's own file store (not the syncing wrapper). */
  files: FileStore;
  events: ChangeEmitter;
  remote: SyncRemote;
  me: { id: string; keys: AccountKeys };
  /** Every account with its public key (to share trip keys). */
  profiles: () => { userId: string; publicKey: string }[];
  newId: () => string;
  clock: () => string;
  log?: (message: string, error?: unknown) => void;
  /** What the round is doing now, e.g. ("Nahrávam fotky", 3, 226). */
  onStep?: (step: string, done?: number, total?: number) => void;
}

export interface SyncReport {
  pulled: number;
  pushed: number;
  uploaded: number;
  /** Files still waiting for upload (e.g. failed this time). */
  pendingUploads: number;
  errors: string[];
}

/** Re-read this many versions before the cursor: another device's commit can land with a lower number. */
const OVERLAP = 50;
const PUSH_BATCH = 100;
const VARIANT_RANK: Record<string, number> = { thumb: 0, preview: 1, original: 2 };
/** Uploaded photos are published in groups this big while a long upload runs. */
const PUBLISH_EVERY = 20;

const context = (tripId: string, kind: Kind, id: string) => `rec/${tripId}/${kind}/${id}`;

/**
 * Local-first sync of trips with Supabase (records) and B2 (files), end-to-end encrypted.
 * Per trip: pull what's new since the cursor and apply it (newest `updatedAt` wins), then push rows
 * whose `updatedAt` changed since they were last synced. Files are uploaded before the record that
 * points to them, and downloaded only when something asks for them.
 */
export function createSyncEngine(deps: SyncDeps) {
  const { db, remote, me } = deps;
  const log = deps.log ?? (() => {});
  const tripKeys = new Map<string, Uint8Array>();
  let applying = false;

  const accountIds = () =>
    new Set(
      deps
        .profiles()
        .map((p) => p.userId)
        .concat(me.id),
    );

  let keysLoading: Promise<void> | null = null;
  /** Trip keys as of now; concurrent callers share one request. */
  function loadKeys(): Promise<void> {
    keysLoading ??= fetchKeys().finally(() => {
      keysLoading = null;
    });
    return keysLoading;
  }

  async function fetchKeys(): Promise<void> {
    for (const m of await remote.myMemberships()) {
      if (tripKeys.has(m.tripId)) continue;
      const s = await getSodium();
      try {
        tripKeys.set(m.tripId, await openSealed(me.keys.publicKey, me.keys.secretKey, fromB64(s, m.sealedKey)));
      } catch (e) {
        log(`cannot open the key of trip ${m.tripId}`, e);
      }
    }
  }

  /** Local trips not on the server yet become server trips, with me as the first member. */
  async function createMissingTrips(report: SyncReport): Promise<void> {
    const states = new Map((await db.select().from(syncTrips)).map((t) => [t.tripId, t.state]));
    for (const t of await listLocalTrips(db)) {
      if (tripKeys.has(t.id) || t.deletedAt || states.get(t.id) === 'lost') continue;
      const s = await getSodium();
      const key = await newKey();
      try {
        await remote.createTrip(t.id, toB64(s, await sealToPublicKey(me.keys.publicKey, key)));
        tripKeys.set(t.id, key);
        await db.insert(syncTrips).values({ tripId: t.id, cursor: 0, state: 'ok' }).onConflictDoNothing();
      } catch (e) {
        if (e instanceof TripTakenError) {
          // Someone else's trip with this id that I'm not in (e.g. removed from it): keep it local only.
          await db
            .insert(syncTrips)
            .values({ tripId: t.id, state: 'lost' })
            .onConflictDoUpdate({ target: syncTrips.tripId, set: { state: 'lost' } });
        } else report.errors.push(`trip ${t.id}: ${String(e)}`);
      }
    }
  }

  /** Members of the trip locally (accounts) get the trip key; removed ones lose access. */
  async function shareKeys(tripId: string, key: Uint8Array): Promise<void> {
    const ids = accountIds();
    const links = await tripAccountLinks(db, tripId, ids);
    if (!links.length) return;
    const onServer = new Set(await remote.listMembers(tripId));
    const s = await getSodium();
    for (const l of links) {
      if (l.userId === me.id) continue;
      if (!l.deleted && !onServer.has(l.userId)) {
        const profile = deps.profiles().find((p) => p.userId === l.userId);
        if (!profile) continue;
        try {
          await remote.addMember(tripId, l.userId, toB64(s, await sealToPublicKey(fromB64(s, profile.publicKey), key)));
        } catch (e) {
          log(`cannot add ${l.userId} to ${tripId}`, e);
        }
      } else if (l.deleted && onServer.has(l.userId)) {
        // SYNC: they keep what they already downloaded and the old key; new trip keys (rotation) come later.
        await remote.removeMember(tripId, l.userId).catch((e: unknown) => log(`cannot remove ${l.userId}`, e));
      }
    }
  }

  async function syncState(tripId: string) {
    const rows = await db.select().from(syncRecords).where(eq(syncRecords.tripId, tripId));
    return new Map(rows.map((r) => [`${r.kind}:${r.id}`, r]));
  }

  async function markSynced(tripId: string, kind: Kind, id: string, updatedAt: string, version: number, ownerId: string) {
    const v = { tripId, kind, id, syncedUpdatedAt: updatedAt, serverVersion: version, ownerId };
    await db
      .insert(syncRecords)
      .values(v)
      .onConflictDoUpdate({ target: [syncRecords.tripId, syncRecords.kind, syncRecords.id], set: v });
  }

  async function pull(tripId: string, key: Uint8Array, report: SyncReport, topics: Set<ChangeTopic>): Promise<void> {
    const trip = await db.select().from(syncTrips).where(eq(syncTrips.tripId, tripId)).get();
    const cursor = trip?.cursor ?? 0;
    const incoming = await remote.pullRecords(tripId, Math.max(0, cursor - OVERLAP));
    if (!incoming.length) return;
    const state = await syncState(tripId);
    const ids = accountIds();
    const local = new Map((await loadTrip(db, tripId, ids)).map((r) => [`${r.kind}:${r.id}`, r]));
    const s = await getSodium();
    const order = (k: Kind) => APPLY_ORDER.indexOf(k);
    incoming.sort((a, b) => order(a.kind) - order(b.kind) || a.version - b.version);

    let failedBelow = Infinity;
    let maxVersion = cursor;
    for (const r of incoming) {
      maxVersion = Math.max(maxVersion, r.version);
      const k = `${r.kind}:${r.id}`;
      const known = state.get(k);
      if (known && known.serverVersion >= r.version) continue;
      let payload: Payload;
      try {
        payload = await openJson<Payload>(key, fromB64(s, r.blob), context(tripId, r.kind, r.id));
      } catch (e) {
        report.errors.push(`cannot decrypt ${k}`);
        log(`cannot decrypt ${k}`, e);
        continue;
      }
      const mine = local.get(k);
      const dirty = mine && (!known || known.syncedUpdatedAt !== mine.updatedAt);
      if (dirty && mine.updatedAt > (payload.row.updatedAt as string)) {
        // My unpushed change is newer: keep it (it is pushed next), just note the server version.
        await markSynced(tripId, r.kind, r.id, known?.syncedUpdatedAt ?? '', r.version, r.ownerId);
        continue;
      }
      try {
        const row = fixOwner(r.kind, payload.row, r.ownerId, ids);
        if (r.kind === 'variant' && payload.file) {
          const storageKey = row.storageKey as string;
          const prev = await db.select().from(syncFiles).where(eq(syncFiles.storageKey, storageKey)).get();
          if (prev && prev.remoteKey !== payload.file.remoteKey) await deps.files.delete(storageKey); // new content
          const f = { storageKey, tripId, ...payload.file, uploadedAt: prev?.uploadedAt ?? 'remote' };
          await db.insert(syncFiles).values(f).onConflictDoUpdate({ target: syncFiles.storageKey, set: f });
        }
        applying = true;
        await applyRow(db, r.kind, row, ids);
        await markSynced(tripId, r.kind, r.id, row.updatedAt as string, r.version, r.ownerId);
        topics.add(TOPIC[r.kind]);
        report.pulled++;
      } catch (e) {
        failedBelow = Math.min(failedBelow, r.version);
        report.errors.push(`cannot apply ${k}: ${String(e)}`);
      } finally {
        applying = false;
      }
    }
    const next = failedBelow === Infinity ? maxVersion : failedBelow - 1;
    await db
      .insert(syncTrips)
      .values({ tripId, cursor: next, state: 'ok' })
      .onConflictDoUpdate({ target: syncTrips.tripId, set: { cursor: next } });
  }

  /** Upload the encrypted file of a variant if needed; returns what the record should point to. */
  async function ensureUploaded(tripId: string, v: LocalRecord, pushedBefore: boolean): Promise<Payload['file'] | null> {
    const storageKey = v.row.storageKey as string;
    const prev = await db.select().from(syncFiles).where(eq(syncFiles.storageKey, storageKey)).get();
    // Same upload can be reused if it never made it into a record; a changed variant gets a fresh file.
    if (prev?.uploadedAt && !pushedBefore) return { remoteKey: prev.remoteKey, fileKey: prev.fileKey, bytes: prev.bytes, mime: prev.mime };
    const blob = await withTimeout(deps.files.get(storageKey), 30_000, 'otvorenie súboru v prehliadači');
    if (!blob) return null;
    const s = await getSodium();
    const remoteKey = `trips/${tripId}/${deps.newId()}`;
    const fileKey = await newKey();
    const encrypted = await encryptFile(fileKey, await readBlobBytes(blob), remoteKey);
    const [link] = await withTimeout(
      remote.fileLinks([{ op: 'put', tripId, key: remoteKey, bytes: encrypted.length }]),
      30_000,
      'odkaz na nahranie',
    );
    if (!link || 'error' in link) throw new Error(`upload link: ${link && 'error' in link ? link.error : 'none'}`);
    // At least 2 minutes; slow mobile uploads get about 1 minute per 5 MB.
    await withTimeout(remote.putFile(link.url, encrypted), 120_000 + encrypted.length / 80, 'nahrávanie do úložiska');
    const f = {
      storageKey,
      tripId,
      remoteKey,
      fileKey: toB64(s, fileKey),
      mime: (v.row.mime as string) ?? blob.type,
      bytes: blob.size,
      uploadedAt: deps.clock(),
    };
    await db.insert(syncFiles).values(f).onConflictDoUpdate({ target: syncFiles.storageKey, set: f });
    return { remoteKey: f.remoteKey, fileKey: f.fileKey, bytes: f.bytes, mime: f.mime };
  }

  async function push(tripId: string, key: Uint8Array, report: SyncReport): Promise<void> {
    const state = await syncState(tripId);
    const all = await loadTrip(db, tripId, accountIds());
    const status = mediaStatusOf(all);
    const busy = (mediaId: string) => ['importing', 'processing'].includes(status.get(mediaId) ?? 'ready');
    const dirty = all.filter((r) => {
      const known = state.get(`${r.kind}:${r.id}`);
      if (known?.syncedUpdatedAt === r.updatedAt) return false;
      if (known && OWNED.has(r.kind) && known.ownerId !== me.id) return false; // someone else's: theirs to change
      if (r.kind === 'media' && busy(r.id)) return false; // still importing: push when ready
      if (r.kind === 'variant' && busy(r.row.mediaId as string)) return false;
      return true;
    });
    if (!dirty.length) return;
    const s = await getSodium();
    const out: { rec: LocalRecord; remote: RemoteRecordIn }[] = [];
    const files = dirty.filter((r) => r.kind === 'variant' && !r.deletedAt).length;
    let fileNo = 0;
    // Small files first (thumbnails, then previews, then originals): others see pictures sooner.
    const sizeRank = (r: LocalRecord) => (r.kind === 'variant' ? (VARIANT_RANK[r.row.variant as string] ?? 3) : 0);
    dirty.sort((a, b) => APPLY_ORDER.indexOf(a.kind) - APPLY_ORDER.indexOf(b.kind) || sizeRank(a) - sizeRank(b));
    for (const r of dirty) {
      const payload: Payload = { v: 1, row: r.row };
      if (r.kind === 'variant' && !r.deletedAt) {
        deps.onStep?.('Šifrujem a nahrávam fotky', fileNo++, files);
        try {
          const file = await ensureUploaded(tripId, r, state.has(`${r.kind}:${r.id}`));
          if (!file) {
            // Our own photo, but its file isn't in this browser: say so instead of skipping silently.
            report.errors.push(`súbor ${r.row.storageKey as string} nie je v tomto prehliadači`);
            continue;
          }
          payload.file = file;
          report.uploaded++;
        } catch (e) {
          if (e instanceof SessionEndedError) throw e; // no point trying the other files
          report.pendingUploads++;
          report.errors.push(`upload ${r.id}: ${String(e)}`);
          continue;
        }
      }
      const blob = toB64(s, await sealJson(key, payload, context(tripId, r.kind, r.id)));
      out.push({ rec: r, remote: { tripId, kind: r.kind, id: r.id, blob, deletedAt: r.deletedAt } });
      // Publish as we go, so a long upload shows up on other devices bit by bit.
      if (out.length >= PUBLISH_EVERY) await flush();
    }
    await flush();

    async function flush(): Promise<void> {
      const batch = out.splice(0, out.length);
      for (let i = 0; i < batch.length; i += PUSH_BATCH) {
        const part = batch.slice(i, i + PUSH_BATCH);
        const results = await withTimeout(remote.upsertRecords(part.map((b) => b.remote)), 60_000, 'odosielanie zmien');
        for (const [j, res] of results.entries()) {
          const b = part[j]!;
          if (res.ok) {
            await markSynced(tripId, b.rec.kind, b.rec.id, b.rec.updatedAt, res.version, res.ownerId);
            report.pushed++;
          } else {
            report.errors.push(`push ${b.rec.kind}:${b.rec.id}: ${res.error}`);
          }
        }
      }
    }
  }

  return {
    /** Is the engine writing pulled rows right now? (Its own change events must not trigger a new sync.) */
    isApplying: () => applying,

    async syncOnce(): Promise<SyncReport> {
      const report: SyncReport = { pulled: 0, pushed: 0, uploaded: 0, pendingUploads: 0, errors: [] };
      const topics = new Set<ChangeTopic>();
      deps.onStep?.('Načítavam kľúče výletov');
      await withTimeout(loadKeys(), 60_000, 'načítanie kľúčov');
      deps.onStep?.('Zakladám nové výlety');
      await withTimeout(createMissingTrips(report), 60_000, 'založenie výletov');
      for (const [tripId, key] of tripKeys) {
        try {
          deps.onStep?.('Sťahujem zmeny');
          await withTimeout(pull(tripId, key, report, topics), 600_000, 'sťahovanie zmien');
          await withTimeout(shareKeys(tripId, key), 60_000, 'zdieľanie kľúčov');
          await push(tripId, key, report);
        } catch (e) {
          if (e instanceof SessionEndedError) throw e;
          report.errors.push(`trip ${tripId}: ${String(e)}`);
          log(`sync of ${tripId} failed`, e);
        }
      }
      applying = true;
      try {
        for (const topic of topics) deps.events.emit({ topic });
      } finally {
        applying = false;
      }
      return report;
    },

    /** Fetch, decrypt and store a file this device doesn't have yet. null if it isn't synced. */
    async downloadFile(storageKey: string): Promise<Blob | null> {
      const f = await db.select().from(syncFiles).where(eq(syncFiles.storageKey, storageKey)).get();
      if (!f) return null; // not a synced file (or not synced yet)
      // Right after the app opens, pictures are asked for before the first sync round has the keys.
      if (!tripKeys.has(f.tripId)) await loadKeys();
      if (!tripKeys.has(f.tripId)) throw new Error(`no key for trip ${f.tripId}`);
      const [link] = await remote.fileLinks([{ op: 'get', tripId: f.tripId, key: f.remoteKey }]);
      if (!link || 'error' in link) throw new Error(`download link: ${link && 'error' in link ? link.error : 'none'}`);
      const s = await getSodium();
      const bytes = await decryptFile(fromB64(s, f.fileKey), await remote.getFile(link.url), f.remoteKey);
      const blob = new Blob([new Uint8Array(bytes)], { type: f.mime });
      await deps.files.put(storageKey, blob);
      return blob;
    },

    /** Small pictures of pulled photos, fetched ahead so grids fill in without waiting. */
    async prefetchThumbs(limit = 200): Promise<number> {
      const rows = await db
        .select()
        .from(syncFiles)
        .where(and(eq(syncFiles.uploadedAt, 'remote')));
      let n = 0;
      for (const f of rows) {
        if (n >= limit) break;
        if (!/\/(thumb|poster)\./.test(f.storageKey)) continue;
        if (await deps.files.get(f.storageKey)) continue;
        if (await this.downloadFile(f.storageKey).catch(() => null)) n++;
      }
      return n;
    },
  };
}

export type SyncEngine = ReturnType<typeof createSyncEngine>;
