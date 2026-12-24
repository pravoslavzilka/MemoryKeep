import { randomUUID } from 'node:crypto';

import { eq } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';

import { createAccountKeys, generateRecoveryCode, type AccountKeys } from '../../crypto';
import { media } from '../../db/schema';
import { createDb } from '../../db/driver';
import { setup } from '../../repos/__tests__/harness';
import type { Actor } from '../../repos/context';
import { createSyncEngine } from '../engine';
import { createMemoryServer } from '../memoryRemote';
import { SessionEndedError } from '../remote';

const ANNA = '00000000-0000-4000-8000-00000000000a';
const BOB = '00000000-0000-4000-8000-00000000000b';
const ADMIN = '00000000-0000-4000-8000-0000000000ad';

async function account(id: string, name: string) {
  const made = await createAccountKeys(name.toLowerCase(), 'heslo-heslo', await generateRecoveryCode());
  return { id, name, keys: made.keys as AccountKeys, publicKey: made.stored.publicKey };
}

/** Two (or three) devices, each with its own database, signed in as different members, one server. */
async function world() {
  const people = [await account(ANNA, 'Anna'), await account(BOB, 'Bob'), await account(ADMIN, 'Spravca')];
  const ids = new Set(people.map((p) => p.id));
  const server = createMemoryServer(new Set([ADMIN]), ids);
  const profiles = () => people.map((p) => ({ userId: p.id, publicKey: p.publicKey }));

  async function device(who: (typeof people)[number]) {
    const actor: Actor = { id: who.id, isAdmin: who.id === ADMIN, isAccount: (p) => ids.has(p) };
    // Real, strictly increasing time: devices' clocks must not collide like the harness' fake ones.
    let last = 0;
    const clock = () => new Date((last = Math.max(Date.now(), last + 1))).toISOString();
    const env = await setup({ actor: () => actor, clock });
    await env.peopleRepo.upsertAccounts(people.map((p) => ({ id: p.id, name: p.name })));
    const open = () =>
      createSyncEngine({
        db: createDb(env.exec),
        files: env.files,
        events: env.events,
        remote: server.remoteFor(who.id),
        me: { id: who.id, keys: who.keys },
        profiles,
        newId: randomUUID,
        clock: () => new Date().toISOString(),
      });
    const engine = open();
    /** Like reloading the app: a new engine that hasn't synced yet. */
    const reopen = open;
    return { ...env, engine, reopen, sync: () => engine.syncOnce() };
  }
  const [anna, bob, admin] = await Promise.all(people.map(device));
  return { server, anna: anna!, bob: bob!, admin: admin! };
}

async function photo(d: Awaited<ReturnType<typeof world>>['anna'], tripId: string, text: string) {
  const m = await d.mediaRepo.create({ tripId, kind: 'photo', mime: 'image/jpeg', originalFilename: `${text}.jpg`, bytes: text.length });
  await d.mediaRepo.putVariant(m.id, 'thumb', new Blob([`thumb of ${text}`], { type: 'image/jpeg' }), { mime: 'image/jpeg' });
  await d.mediaRepo.putVariant(m.id, 'original', new Blob([text], { type: 'image/jpeg' }), { mime: 'image/jpeg' });
  await d.mediaRepo.setStatus(m.id, 'ready');
  return m;
}

describe('sync between members', () => {
  it('shares a trip, its photos, files and notes with the members, encrypted', async () => {
    const { server, anna, bob, admin } = await world();
    const trip = await anna.tripsRepo.create({ title: 'Tatry 2026' });
    await anna.peopleRepo.addToTrip(trip.id, BOB);
    const p = await photo(anna, trip.id, 'Rysy at sunrise');
    await anna.entriesRepo.create({ tripId: trip.id, body: 'Na vrchole o 6:10!' });

    const a = await anna.sync();
    expect(a.errors).toEqual([]);
    expect(a.uploaded).toBe(2);

    // The server sees no titles, notes or file contents.
    const everything = JSON.stringify([...server.records.values()]);
    for (const secret of ['Tatry', 'vrchole', 'Rysy']) expect(everything).not.toContain(secret);
    for (const f of server.files.values()) expect(new TextDecoder().decode(f.bytes)).not.toContain('Rysy');

    const b = await bob.sync();
    expect(b.errors).toEqual([]);
    expect((await bob.tripsRepo.get(trip.id))?.title).toBe('Tatry 2026');
    expect((await bob.entriesRepo.listByTrip(trip.id)).map((e) => [e.body, e.authorId])).toEqual([['Na vrchole o 6:10!', ANNA]]);
    const [bobsCopy] = await bob.mediaRepo.listByTrip(trip.id);
    expect(bobsCopy?.addedById).toBe(ANNA);

    // Files arrive when asked for, decrypted.
    expect(await bob.files.get(`media/${p.id}/original.jpg`)).toBeNull();
    const blob = await bob.engine.downloadFile(`media/${p.id}/original.jpg`);
    expect(await blob?.text()).toBe('Rysy at sunrise');
    expect(await bob.engine.prefetchThumbs()).toBe(1);

    // Not a member: sees nothing.
    expect((await admin.sync()).pulled).toBe(0);
    expect(await admin.tripsRepo.get(trip.id)).toBeNull();
  });

  it('only the uploader can remove; a forced local delete by someone else is refused by the server', async () => {
    const { anna, bob } = await world();
    const trip = await anna.tripsRepo.create({ title: 'Lisabon' });
    await anna.peopleRepo.addToTrip(trip.id, BOB);
    const p = await photo(anna, trip.id, 'tram 28');
    await anna.sync();
    await bob.sync();

    // Bob bypasses his app's rules and marks Anna's photo deleted in his own database.
    const now = new Date().toISOString();
    await createDb(bob.exec).update(media).set({ deletedAt: now, updatedAt: now }).where(eq(media.id, p.id));
    const b = await bob.sync();
    expect(b.pushed).toBe(0); // skipped: not his
    await anna.sync();
    expect(await anna.mediaRepo.get(p.id)).not.toBeNull();

    // Anna removes it herself: gone for Bob too.
    await anna.mediaRepo.softDelete(p.id);
    await anna.sync();
    await bob.sync();
    expect((await bob.mediaRepo.listByTrip(trip.id)).map((m) => m.id)).not.toContain(p.id);
  });

  it('shared things (the trip itself) are edited by anyone; the newest change wins', async () => {
    const { anna, bob } = await world();
    const trip = await anna.tripsRepo.create({ title: 'Tatry' });
    await anna.peopleRepo.addToTrip(trip.id, BOB);
    await anna.sync();
    await bob.sync();
    await bob.tripsRepo.update(trip.id, { title: 'Vysoké Tatry' });
    await bob.sync();
    await anna.sync();
    expect((await anna.tripsRepo.get(trip.id))?.title).toBe('Vysoké Tatry');

    // Both edit; Bob's later edit wins on both devices.
    await anna.tripsRepo.update(trip.id, { title: 'A' });
    await new Promise((r) => setTimeout(r, 5));
    await bob.tripsRepo.update(trip.id, { title: 'B' });
    await anna.sync();
    await bob.sync();
    await anna.sync();
    expect((await anna.tripsRepo.get(trip.id))?.title).toBe('B');
    expect((await bob.tripsRepo.get(trip.id))?.title).toBe('B');
  });

  it("a pushed label can't name someone else: the server's owner wins", async () => {
    const { anna, bob } = await world();
    const trip = await anna.tripsRepo.create({ title: 'Viedeň' });
    await anna.peopleRepo.addToTrip(trip.id, BOB);
    await anna.sync();
    await bob.sync();
    // Bob forges a photo "by Anna" straight into his database.
    const p = await photo(bob, trip.id, 'forged');
    await createDb(bob.exec).update(media).set({ addedById: ANNA, updatedAt: new Date().toISOString() }).where(eq(media.id, p.id));
    await bob.sync();
    await anna.sync();
    expect((await anna.mediaRepo.get(p.id))?.addedById).toBe(BOB);
  });

  it('a big upload is published in groups, and all of it arrives', async () => {
    const { anna, bob } = await world();
    const trip = await anna.tripsRepo.create({ title: 'Poloniny' });
    await anna.peopleRepo.addToTrip(trip.id, BOB);
    const photos = [];
    for (let i = 0; i < 15; i++) photos.push(await photo(anna, trip.id, `foto ${i}`)); // 30 files
    const report = await anna.sync();
    expect(report.errors).toEqual([]);
    expect(report.uploaded).toBe(30);
    await bob.sync();
    for (const p of photos)
      expect(await (await bob.engine.downloadFile(`media/${p.id}/thumb.jpg`))?.text()).toBe(`thumb of foto ${photos.indexOf(p)}`);
  });

  it('stops at once and asks to sign in again when the server ended the session', async () => {
    const { server, anna } = await world();
    const trip = await anna.tripsRepo.create({ title: 'Gemer' });
    await photo(anna, trip.id, 'a');
    await photo(anna, trip.id, 'b');
    const real = server.remoteFor;
    let asked = 0;
    server.remoteFor = (id) => ({
      ...real(id),
      fileLinks: () => {
        asked++;
        return Promise.reject(new SessionEndedError());
      },
    });
    await expect(anna.reopen().syncOnce()).rejects.toBeInstanceOf(SessionEndedError);
    expect(asked).toBe(1);
    server.remoteFor = real;
  });

  it('a reopened app can show pictures before its first sync round', async () => {
    const { anna, bob } = await world();
    const trip = await anna.tripsRepo.create({ title: 'Bratislava' });
    await anna.peopleRepo.addToTrip(trip.id, BOB);
    const p = await photo(anna, trip.id, 'hrad');
    await anna.sync();
    await bob.sync();
    const fresh = bob.reopen();
    expect(await (await fresh.downloadFile(`media/${p.id}/thumb.jpg`))?.text()).toBe('thumb of hrad');
  });

  it('syncing again changes nothing', async () => {
    const { anna } = await world();
    const trip = await anna.tripsRepo.create({ title: 'Krakov' });
    await photo(anna, trip.id, 'x');
    await anna.sync();
    const again = await anna.sync();
    expect([again.pushed, again.pulled, again.uploaded]).toEqual([0, 0, 0]);
  });
});
