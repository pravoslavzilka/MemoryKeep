import { OWNED, type Kind } from './kinds';
import { TripTakenError, type FileLinkRequest, type PushResult, type RemoteRecord, type RemoteRecordIn, type SyncRemote } from './remote';

/**
 * In-memory server with the same rules as supabase/migrations/*_sync.sql, for tests:
 * members only, owner-only changes to owned kinds, admin-only trip deletion, increasing versions.
 */
export function createMemoryServer(admins: Set<string>, accounts: Set<string>) {
  const trips = new Map<string, string>(); // id -> created_by
  const members = new Map<string, Map<string, string>>(); // trip -> user -> sealed key
  const records = new Map<string, RemoteRecord>();
  const files = new Map<string, { tripId: string; ownerId: string; bytes?: Uint8Array }>();
  let version = 0;
  const isMember = (t: string, u: string) => members.get(t)?.has(u) ?? false;

  function remoteFor(me: string): SyncRemote {
    return {
      async myMemberships() {
        return [...members].flatMap(([tripId, m]) => (m.has(me) ? [{ tripId, sealedKey: m.get(me)! }] : []));
      },
      async createTrip(tripId, sealed) {
        if (trips.has(tripId)) throw new TripTakenError(tripId);
        trips.set(tripId, me);
        members.set(tripId, new Map([[me, sealed]]));
      },
      async listMembers(tripId) {
        if (!isMember(tripId, me)) return [];
        return [...(members.get(tripId)?.keys() ?? [])];
      },
      async addMember(tripId, userId, sealed) {
        if (!isMember(tripId, me) || !accounts.has(userId)) throw new Error('42501');
        members.get(tripId)!.set(userId, sealed);
      },
      async removeMember(tripId, userId) {
        if (userId !== me && !admins.has(me) && trips.get(tripId) !== me) throw new Error('42501');
        members.get(tripId)?.delete(userId);
      },
      async upsertRecords(rows: RemoteRecordIn[]): Promise<PushResult[]> {
        return rows.map((r) => {
          if (!isMember(r.tripId, me)) return { ok: false, error: 'not a member' };
          const k = `${r.tripId}|${r.kind}|${r.id}`;
          const old = records.get(k);
          if (old && OWNED.has(old.kind) && old.ownerId !== me) return { ok: false, error: 'not the owner' };
          if (old && r.kind === 'trip' && r.deletedAt && !old.deletedAt && !admins.has(me)) return { ok: false, error: 'admin only' };
          const next: RemoteRecord = { ...r, ownerId: old?.ownerId ?? me, version: ++version };
          records.set(k, next);
          return { ok: true, version: next.version, ownerId: next.ownerId };
        });
      },
      async pullRecords(tripId, after) {
        if (!isMember(tripId, me)) return [];
        return [...records.values()].filter((r) => r.tripId === tripId && r.version > after).sort((a, b) => a.version - b.version);
      },
      async fileLinks(items: FileLinkRequest[]) {
        return items.map((it) => {
          if (!isMember(it.tripId, me)) return { error: 'not a member' };
          const f = files.get(it.key);
          if (it.op === 'put') {
            if (f && f.ownerId !== me) return { error: 'not yours' };
            if (!f) files.set(it.key, { tripId: it.tripId, ownerId: me });
          } else if (!f) return { error: 'not found' };
          return { url: `mem://${it.op}/${it.key}` };
        });
      },
      async putFile(url, bytes) {
        const key = url.replace('mem://put/', '');
        files.get(key)!.bytes = bytes.slice();
      },
      async getFile(url) {
        const f = files.get(url.replace('mem://get/', ''));
        if (!f?.bytes) throw new Error('404');
        return f.bytes.slice();
      },
    };
  }

  return { remoteFor, records, files, members, trips };
}

export type MemoryServer = ReturnType<typeof createMemoryServer>;
export type { Kind };
