import type { Kind } from './kinds';

/** A record as stored on the server: encrypted blob plus the little the server needs to know. */
export interface RemoteRecord {
  tripId: string;
  kind: Kind;
  id: string;
  ownerId: string;
  /** base64url of the encrypted payload. */
  blob: string;
  deletedAt: string | null;
  version: number;
}

export type RemoteRecordIn = Pick<RemoteRecord, 'tripId' | 'kind' | 'id' | 'blob' | 'deletedAt'>;

export type PushResult = { ok: true; version: number; ownerId: string } | { ok: false; error: string };

export interface FileLinkRequest {
  op: 'put' | 'get' | 'delete';
  tripId: string;
  key: string;
  bytes?: number;
}

/** Everything the sync engine needs from the server. Supabase in the app, an in-memory fake in tests. */
export interface SyncRemote {
  /** Trips I'm a member of, with the trip key sealed to me. */
  myMemberships(): Promise<{ tripId: string; sealedKey: string }[]>;
  /** Create a trip on the server and make me its first member. Throws TripTakenError if the id exists. */
  createTrip(tripId: string, sealedKeyForMe: string): Promise<void>;
  listMembers(tripId: string): Promise<string[]>;
  addMember(tripId: string, userId: string, sealedKey: string): Promise<void>;
  removeMember(tripId: string, userId: string): Promise<void>;
  /** Insert or update; one result per row, in order. */
  upsertRecords(rows: RemoteRecordIn[]): Promise<PushResult[]>;
  /** Records of a trip with version > after, oldest first. */
  pullRecords(tripId: string, after: number): Promise<RemoteRecord[]>;
  /** Short-lived links (or an error) for each request, in order. */
  fileLinks(items: FileLinkRequest[]): Promise<({ url: string } | { error: string })[]>;
  putFile(url: string, bytes: Uint8Array): Promise<void>;
  getFile(url: string): Promise<Uint8Array>;
}

/** The server no longer accepts this device's sign-in (e.g. signed out everywhere): sign in again. */
export class SessionEndedError extends Error {
  constructor() {
    super('Prihlásenie na tomto zariadení skončilo. Odhláste sa a prihláste sa znova.');
    this.name = 'SessionEndedError';
  }
}

export class TripTakenError extends Error {
  constructor(tripId: string) {
    super(`Trip ${tripId} already exists on the server`);
    this.name = 'TripTakenError';
  }
}
