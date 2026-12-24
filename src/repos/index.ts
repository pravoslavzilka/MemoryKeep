// The app's single entry point to data. Screens import from here only.
import { getActor } from '../auth/session';
import { openAppDb } from '../db/client';
import { newId } from '../domain/ids';
import { nowIso } from '../domain/time';
import { fileStore } from '../storage/fileStore';
import { createSyncedFileStore } from '../sync/syncedFileStore';
import { createRepos, type Repos } from './createRepos';
import { createChangeEmitter, type ChangeEmitter } from './events';
import type { AppDb } from '../db/driver';
import type { FileStore } from '../storage/types';

let repos: Repos | null = null;
let syncContext: SyncContext | null = null;

/** Photos other members added are fetched from B2 on first use (see src/sync). */
const files = createSyncedFileStore(fileStore);
let opening: Promise<Repos> | null = null;

/** Opens the DB, runs migrations and builds the repositories (idempotent). */
export function initRepos(): Promise<Repos> {
  opening ??= openAppDb().then((db) => {
    const events = createChangeEmitter();
    repos = createRepos({ db, files: files.store, events, clock: nowIso, newId, actor: getActor });
    syncContext = { db, events, clock: nowIso, newId, localFiles: fileStore, setFetcher: files.setFetcher };
    return repos;
  });
  return opening;
}

/** Repositories; only valid after initRepos() resolved (the root layout guarantees that). */
export function getRepos(): Repos {
  if (!repos) throw new Error('Repositories used before initRepos() finished');
  return repos;
}

/** What the sync engine needs: the same database and events as the repositories, and the device's own files. */
export interface SyncContext {
  db: AppDb;
  events: ChangeEmitter;
  clock: () => string;
  newId: () => string;
  localFiles: FileStore;
  setFetcher: (f: ((key: string) => Promise<Blob | null>) | null) => void;
}

/** Only valid after initRepos() resolved. */
export function getSyncContext(): SyncContext {
  if (!syncContext) throw new Error('Sync used before initRepos() finished');
  return syncContext;
}

export type { Repos } from './createRepos';
export type { Change, ChangeTopic } from './events';
export type { NewEntry, EntryPatch } from './entriesRepo';
export type { NewDayPost } from './boardRepo';
export type { NewSong, SongDraft, SongPatch } from './songsRepo';
export type { NewMedia, MediaMetadataPatch, VariantMeta } from './mediaRepo';
export type { NewTrip, TripPatch, TripSummary } from './tripsRepo';
export { NotFoundError, PermissionError, ValidationError } from './context';
export { canChange } from './ownership';
