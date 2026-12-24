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
  /**
   * Who is acting (the signed-in account). Missing or null = sign-in is off (local development, tests):
   * then nothing is restricted.
   */
  actor?: () => Actor | null;
}

export interface Actor {
  /** Account user id; also the id of that account's row in `people`. */
  id: UUID;
  isAdmin: boolean;
  /** Is this person id a real account (vs. a name typed in before sign-in existed)? */
  isAccount(personId: UUID): boolean;
}

export class PermissionError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'PermissionError';
  }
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
