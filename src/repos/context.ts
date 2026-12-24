import type { AppDb } from '../db/driver';
import type { ISOInstant, UUID } from '../domain/types';
import type { FileStore } from '../storage/types';
import type { ChangeEmitter } from './events';

/** Everything a repository needs, injected so tests can swap in fakes. */
export interface RepoContext {
  db: AppDb;
  files: FileStore;
  events: ChangeEmitter;
  clock: () => ISOInstant;
  newId: () => UUID;
}

export class NotFoundError extends Error {
  constructor(what: string, id: string) {
    super(`${what} ${id} not found`);
    this.name = 'NotFoundError';
  }
}

export class ValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ValidationError';
  }
}
