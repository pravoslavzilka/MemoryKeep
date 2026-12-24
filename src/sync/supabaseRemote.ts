import type { SupabaseClient } from '@supabase/supabase-js';

import type { Kind } from './kinds';
import {
  SessionEndedError,
  TripTakenError,
  type FileLinkRequest,
  type PushResult,
  type RemoteRecord,
  type RemoteRecordIn,
  type SyncRemote,
} from './remote';

const PAGE = 1000;

type RecordRow = { trip_id: string; kind: Kind; id: string; owner_id: string; blob: string; deleted_at: string | null; version: number };

const toRemote = (r: RecordRow): RemoteRecord => ({
  tripId: r.trip_id,
  kind: r.kind,
  id: r.id,
  ownerId: r.owner_id,
  blob: r.blob,
  deletedAt: r.deleted_at,
  version: Number(r.version),
});

const fail = (what: string, e: { message: string; code?: string } | null) => {
  if (e && (e.code === 'PGRST301' || e.code === 'PGRST303' || /JWT expired/i.test(e.message))) throw new SessionEndedError();
  if (e) throw new Error(`${what}: ${e.message}${e.code ? ` (${e.code})` : ''}`);
};

/** SYNC: the server side of the sync engine (tables from supabase/migrations, files via storage-sign). */
export function createSupabaseRemote(supabase: SupabaseClient, me: string): SyncRemote {
  return {
    async myMemberships() {
      const { data, error } = await supabase.from('trip_members').select('trip_id, sealed_key').eq('user_id', me);
      fail('memberships', error);
      return (data ?? []).map((r) => ({ tripId: r.trip_id as string, sealedKey: r.sealed_key as string }));
    },

    async createTrip(tripId, sealedKeyForMe) {
      const t = await supabase.from('trips').insert({ id: tripId, created_by: me });
      // 23505: the id exists; 42501: it exists but isn't visible to me (RLS).
      if (t.error?.code === '23505' || t.error?.code === '42501') throw new TripTakenError(tripId);
      fail('create trip', t.error);
      const m = await supabase.from('trip_members').insert({ trip_id: tripId, user_id: me, sealed_key: sealedKeyForMe, added_by: me });
      fail('join trip', m.error);
    },

    async listMembers(tripId) {
      const { data, error } = await supabase.from('trip_members').select('user_id').eq('trip_id', tripId);
      fail('members', error);
      return (data ?? []).map((r) => r.user_id as string);
    },

    async addMember(tripId, userId, sealedKey) {
      const { error } = await supabase
        .from('trip_members')
        .insert({ trip_id: tripId, user_id: userId, sealed_key: sealedKey, added_by: me });
      if (error?.code === '23505') return; // already in
      fail('add member', error);
    },

    async removeMember(tripId, userId) {
      const { error } = await supabase.from('trip_members').delete().eq('trip_id', tripId).eq('user_id', userId);
      fail('remove member', error);
    },

    async upsertRecords(rows: RemoteRecordIn[]): Promise<PushResult[]> {
      const payload = rows.map((r) => ({ trip_id: r.tripId, kind: r.kind, id: r.id, blob: r.blob, deleted_at: r.deletedAt }));
      const all = await supabase
        .from('records')
        .upsert(payload, { onConflict: 'trip_id,kind,id' })
        .select('trip_id, kind, id, version, owner_id');
      if (!all.error && all.data && all.data.length === rows.length) {
        const byKey = new Map(all.data.map((d) => [`${d.trip_id}|${d.kind}|${d.id}`, d]));
        return rows.map((r) => {
          const d = byKey.get(`${r.tripId}|${r.kind}|${r.id}`);
          return d ? { ok: true, version: Number(d.version), ownerId: d.owner_id as string } : { ok: false, error: 'missing' };
        });
      }
      // One refused row (e.g. someone else's photo) fails the whole batch: retry one by one.
      const out: PushResult[] = [];
      for (const p of payload) {
        const one = await supabase.from('records').upsert(p, { onConflict: 'trip_id,kind,id' }).select('version, owner_id').single();
        out.push(
          one.error
            ? { ok: false, error: one.error.message }
            : { ok: true, version: Number(one.data.version), ownerId: one.data.owner_id as string },
        );
      }
      return out;
    },

    async pullRecords(tripId, after) {
      const out: RemoteRecord[] = [];
      let from = after;
      for (;;) {
        const { data, error } = await supabase
          .from('records')
          .select('trip_id, kind, id, owner_id, blob, deleted_at, version')
          .eq('trip_id', tripId)
          .gt('version', from)
          .order('version', { ascending: true })
          .limit(PAGE);
        fail('pull', error);
        const rows = (data ?? []) as RecordRow[];
        out.push(...rows.map(toRemote));
        if (rows.length < PAGE) return out;
        from = Number(rows[rows.length - 1]!.version);
      }
    },

    async fileLinks(items: FileLinkRequest[]) {
      const { data, error } = await supabase.functions.invoke<{ results: ({ url: string } | { error: string })[] }>('storage-sign', {
        body: { items },
      });
      const status = (error as { context?: { status?: number } } | null)?.context?.status;
      if (status === 401) throw new SessionEndedError();
      if (error || !data) throw new Error(`storage-sign: ${error?.message ?? 'no answer'}${status ? ` (${status})` : ''}`);
      return data.results;
    },

    async putFile(url, bytes) {
      const res = await fetch(url, { method: 'PUT', body: new Blob([new Uint8Array(bytes)]) });
      if (!res.ok) throw new Error(`B2 upload ${res.status}: ${(await res.text()).slice(0, 200)}`);
    },

    async getFile(url) {
      const res = await fetch(url);
      if (!res.ok) throw new Error(`B2 download ${res.status}`);
      return new Uint8Array(await res.arrayBuffer());
    },
  };
}
