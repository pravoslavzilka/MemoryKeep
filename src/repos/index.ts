// The app's single entry point to data. Screens import from here only.
import { getActor } from '../auth/session';
import { openAppDb } from '../db/client';
import { newId } from '../domain/ids';
import { nowIso } from '../domain/time';
import { fileStore } from '../storage/fileStore';
import { createRepos, type Repos } from './createRepos';
import { createChangeEmitter } from './events';

let repos: Repos | null = null;
let opening: Promise<Repos> | null = null;

/** Opens the DB, runs migrations and builds the repositories (idempotent). */
export function initRepos(): Promise<Repos> {
  opening ??= openAppDb().then((db) => {
    repos = createRepos({ db, files: fileStore, events: createChangeEmitter(), clock: nowIso, newId, actor: getActor });
    return repos;
  });
  return opening;
}

/** Repositories; only valid after initRepos() resolved (the root layout guarantees that). */
export function getRepos(): Repos {
  if (!repos) throw new Error('Repositories used before initRepos() finished');
  return repos;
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
