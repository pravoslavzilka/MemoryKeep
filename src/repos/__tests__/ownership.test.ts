import { describe, expect, it } from 'vitest';

import { PermissionError, type Actor } from '../context';
import { setup } from './harness';

const ANNA = '00000000-0000-4000-8000-00000000000a';
const BOB = '00000000-0000-4000-8000-00000000000b';
const ADMIN = '00000000-0000-4000-8000-0000000000ad';
const accounts = new Set([ANNA, BOB, ADMIN]);

/** Repos where the acting account can be switched, like signing in as someone else. */
async function world() {
  let current: Actor | null = null;
  const env = await setup({ actor: () => current });
  await env.peopleRepo.upsertAccounts([
    { id: ANNA, name: 'Anna' },
    { id: BOB, name: 'Bob' },
    { id: ADMIN, name: 'Správca' },
  ]);
  // Things from before sign-in existed (sign-in off).
  const oldie = await env.peopleRepo.create('Teta Mária');
  const trip = await env.tripsRepo.create({ title: 'Tatry' });
  const legacyPhoto = await env.mediaRepo.create({
    tripId: trip.id,
    kind: 'photo',
    mime: 'image/jpeg',
    originalFilename: 'old.jpg',
    bytes: 1,
    addedById: oldie.id,
  });
  const as = (id: string | null) => {
    current = id ? { id, isAdmin: id === ADMIN, isAccount: (p) => accounts.has(p) } : null;
  };
  const photo = (addedById: string | null = null) =>
    env.mediaRepo.create({ tripId: trip.id, kind: 'photo', mime: 'image/jpeg', originalFilename: 'x.jpg', bytes: 1, addedById });
  return { ...env, as, photo, trip, oldie, legacyPhoto };
}

describe('only the uploader can remove', () => {
  it('labels new things with the signed-in account, whatever the caller says', async () => {
    const { as, photo, entriesRepo, songsRepo, boardRepo, trip } = await world();
    as(ANNA);
    expect((await photo(BOB)).addedById).toBe(ANNA);
    expect((await entriesRepo.create({ tripId: trip.id, body: 'ahoj', authorId: BOB })).authorId).toBe(ANNA);
    expect((await songsRepo.create({ tripId: trip.id, title: 'Pieseň', addedById: null })).addedById).toBe(ANNA);
    expect((await boardRepo.create({ tripId: trip.id, day: '2025-08-01', body: 'hi', authorId: BOB })).authorId).toBe(ANNA);
  });

  it('photos: uploader yes, others no, admin no (for an account’s photo)', async () => {
    const { as, photo, mediaRepo } = await world();
    as(ANNA);
    const p = await photo();
    as(BOB);
    await expect(mediaRepo.softDelete(p.id)).rejects.toBeInstanceOf(PermissionError);
    await expect(mediaRepo.setAddedBy(p.id, BOB)).rejects.toBeInstanceOf(PermissionError);
    as(ADMIN);
    await expect(mediaRepo.softDelete(p.id)).rejects.toBeInstanceOf(PermissionError);
    as(ANNA);
    await expect(mediaRepo.setAddedBy(p.id, BOB)).rejects.toBeInstanceOf(PermissionError); // can't give it away
    await mediaRepo.softDelete(p.id);
    expect(await mediaRepo.get(p.id)).toBeNull();
  });

  it('notes: only the author edits or removes; the author cannot be changed', async () => {
    const { as, entriesRepo, songsRepo, trip } = await world();
    as(ANNA);
    const e = await entriesRepo.create({ tripId: trip.id, body: 'Annina poznámka' });
    await songsRepo.replaceForEntry(trip.id, e.id, null, [{ title: 'Tatry', artist: '', url: null }]);
    as(BOB);
    await expect(entriesRepo.update(e.id, { body: 'prepísané' })).rejects.toBeInstanceOf(PermissionError);
    await expect(entriesRepo.softDelete(e.id)).rejects.toBeInstanceOf(PermissionError);
    await expect(songsRepo.replaceForEntry(trip.id, e.id, null, [])).rejects.toBeInstanceOf(PermissionError);
    const [song] = await songsRepo.listByEntry(e.id);
    await expect(songsRepo.softDelete(song!.id)).rejects.toBeInstanceOf(PermissionError);
    as(ANNA);
    expect((await entriesRepo.update(e.id, { body: 'upravené', authorId: BOB })).authorId).toBe(ANNA);
    await songsRepo.replaceForEntry(trip.id, e.id, null, []);
    expect(await songsRepo.listByEntry(e.id)).toHaveLength(0);
    await entriesRepo.softDelete(e.id);
  });

  it('things from before sign-in: only the admin tidies them up and can label them', async () => {
    const { as, mediaRepo, legacyPhoto } = await world();
    as(ANNA);
    await expect(mediaRepo.softDelete(legacyPhoto.id)).rejects.toBeInstanceOf(PermissionError);
    as(ADMIN);
    expect((await mediaRepo.setAddedBy(legacyPhoto.id, BOB)).addedById).toBe(BOB); // now it's Bob's
    await expect(mediaRepo.softDelete(legacyPhoto.id)).rejects.toBeInstanceOf(PermissionError);
    as(BOB);
    await mediaRepo.softDelete(legacyPhoto.id);
  });

  it('trips and members: admin only; accounts are never deleted here', async () => {
    const { as, tripsRepo, peopleRepo, trip, oldie } = await world();
    as(ANNA);
    await expect(tripsRepo.softDelete(trip.id)).rejects.toBeInstanceOf(PermissionError);
    await expect(peopleRepo.softDelete(oldie.id)).rejects.toBeInstanceOf(PermissionError);
    as(ADMIN);
    await expect(peopleRepo.softDelete(ANNA)).rejects.toBeInstanceOf(PermissionError);
    await peopleRepo.softDelete(oldie.id);
    await tripsRepo.softDelete(trip.id);
  });

  it('with sign-in off nothing is restricted (local development)', async () => {
    const { as, photo, mediaRepo, tripsRepo, trip } = await world();
    as(null);
    const p = await photo(BOB);
    expect(p.addedById).toBe(BOB);
    await mediaRepo.softDelete(p.id);
    await tripsRepo.softDelete(trip.id);
  });

  it('keeps account names in step with the server', async () => {
    const { peopleRepo } = await world();
    await peopleRepo.upsertAccounts([{ id: ANNA, name: 'Anna Nováková' }]);
    expect((await peopleRepo.get(ANNA))?.name).toBe('Anna Nováková');
  });
});
