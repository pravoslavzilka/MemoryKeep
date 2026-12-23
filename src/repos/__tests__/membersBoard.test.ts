import { describe, expect, it } from 'vitest';

import { ValidationError } from '../context';
import { setup } from './harness';

async function world() {
  const env = await setup();
  const trip = await env.tripsRepo.create({ title: 'Tatras', icon: '🏔️' });
  const other = await env.tripsRepo.create({ title: 'Lisbon' });
  const anna = await env.peopleRepo.create('Anna');
  const bob = await env.peopleRepo.create('Bob');
  const photo = (
    tripId: string,
    addedById: string | null,
    location: { lat: number; lon: number } | null = null,
    kind: 'photo' | 'video' = 'photo',
  ) =>
    env.mediaRepo.create({
      tripId,
      kind,
      mime: 'image/jpeg',
      originalFilename: `${Math.random()}.jpg`,
      bytes: 10,
      addedById,
      location,
      takenAt: '2025-08-01T08:00:00Z',
      tzOffsetMin: 120,
    });
  return { ...env, trip, other, anna, bob, photo };
}

describe('members, attribution and the day board', () => {
  it('gives members distinct colours and a trip an icon', async () => {
    const { anna, bob, peopleRepo, tripsRepo, trip } = await world();
    expect(anna.color).toMatch(/^#[0-9a-f]{6}$/);
    expect(bob.color).not.toBe(anna.color);
    expect((await peopleRepo.setColor(bob.id, '#123456')).color).toBe('#123456');
    await expect(peopleRepo.setColor(bob.id, 'red')).rejects.toBeInstanceOf(ValidationError);

    expect(trip.icon).toBe('🏔️');
    expect((await tripsRepo.update(trip.id, { icon: '  ' })).icon).toBeNull();
    expect((await tripsRepo.update(trip.id, { icon: '🥾' })).icon).toBe('🥾');
    await expect(tripsRepo.update(trip.id, { icon: 'a very long icon' })).rejects.toBeInstanceOf(ValidationError);
  });

  it('remembers who uses this device; a deleted member is forgotten', async () => {
    const { settingsRepo, peopleRepo, anna } = await world();
    expect(await settingsRepo.getCurrentMemberId()).toBeNull();
    await settingsRepo.setCurrentMemberId(anna.id);
    expect(await settingsRepo.getCurrentMemberId()).toBe(anna.id);
    await expect(settingsRepo.setCurrentMemberId('nobody')).rejects.toBeInstanceOf(ValidationError);
    await peopleRepo.softDelete(anna.id);
    expect(await settingsRepo.getCurrentMemberId()).toBeNull();
  });

  it('records who added photos, set places and wrote notes', async () => {
    const { mediaRepo, entriesRepo, trip, anna, bob, photo } = await world();
    const m = await photo(trip.id, anna.id);
    expect(m.addedById).toBe(anna.id);
    await expect(photo(trip.id, 'ghost')).rejects.toBeInstanceOf(ValidationError);

    const moved = await mediaRepo.setLocation(m.id, { lat: 49.12, lon: 20.06 }, bob.id);
    expect(moved).toMatchObject({ locationSource: 'manual', locationSetById: bob.id });
    expect((await mediaRepo.setLocation(m.id, null, bob.id)).locationSetById).toBeNull();
    expect((await mediaRepo.setAddedBy(m.id, bob.id)).addedById).toBe(bob.id);

    const e = await entriesRepo.create({ tripId: trip.id, body: 'Hi', authorId: anna.id });
    expect(e.authorId).toBe(anna.id);
    expect((await entriesRepo.update(e.id, { authorId: bob.id })).authorId).toBe(bob.id);
  });

  it('keeps a board per day, oldest first, with validation and soft delete', async () => {
    const { boardRepo, trip, anna, bob, changes } = await world();
    const p1 = await boardRepo.create({ tripId: trip.id, day: '2025-08-01', authorId: anna.id, body: '  Great sunrise!  ' });
    await boardRepo.create({ tripId: trip.id, day: '2025-08-01', authorId: bob.id, body: 'Agreed' });
    await boardRepo.create({ tripId: trip.id, day: '2025-08-02', authorId: null, body: 'Rain' });
    expect(p1.body).toBe('Great sunrise!');
    expect((await boardRepo.listByDay(trip.id, '2025-08-01')).map((p) => p.body)).toEqual(['Great sunrise!', 'Agreed']);
    expect(await boardRepo.listByTrip(trip.id)).toHaveLength(3);
    expect(changes.at(-1)).toMatchObject({ topic: 'board', tripId: trip.id });

    await expect(boardRepo.create({ tripId: trip.id, day: '1 Aug', body: 'x' })).rejects.toBeInstanceOf(ValidationError);
    await expect(boardRepo.create({ tripId: trip.id, day: '2025-08-01', body: '   ' })).rejects.toBeInstanceOf(ValidationError);
    await expect(boardRepo.create({ tripId: 'nope', day: '2025-08-01', body: 'x' })).rejects.toBeInstanceOf(ValidationError);

    expect((await boardRepo.update(p1.id, 'Best sunrise')).body).toBe('Best sunrise');
    await boardRepo.softDelete(p1.id);
    expect((await boardRepo.listByDay(trip.id, '2025-08-01')).map((p) => p.body)).toEqual(['Agreed']);
  });

  it('counts contributions per trip and member', async () => {
    const { statsRepo, entriesRepo, songsRepo, mediaRepo, peopleRepo, trip, other, anna, bob, photo } = await world();
    await photo(trip.id, anna.id);
    await photo(trip.id, anna.id, null, 'video');
    const m = await photo(trip.id, bob.id);
    await mediaRepo.setLocation(m.id, { lat: 49.1, lon: 20.1 }, anna.id);
    await photo(other.id, bob.id);
    await photo(trip.id, null);
    await entriesRepo.create({ tripId: trip.id, body: 'n', authorId: bob.id, location: { lat: 49, lon: 20 } });
    await songsRepo.create({ tripId: trip.id, day: '2025-08-01', addedById: anna.id, title: 'Summer' });

    const c = await statsRepo.contributions(trip.id);
    const by = (id: string) => c.find((x) => x.personId === id);
    expect(by(anna.id)).toMatchObject({ photos: 1, videos: 1, notes: 0, places: 1, songs: 1 });
    expect(by(bob.id)).toMatchObject({ photos: 1, videos: 0, notes: 1, places: 1, songs: 0 });
    expect(await statsRepo.contributions()).toHaveLength(3);

    await peopleRepo.addToTrip(trip.id, anna.id);
    expect(await statsRepo.tripMembers()).toEqual([{ tripId: trip.id, personId: anna.id }]);
    expect((await statsRepo.items()).filter((i) => i.tripId === trip.id)).toHaveLength(5);
    await peopleRepo.softDelete(bob.id);
    expect((await statsRepo.contributions(trip.id)).map((x) => x.personId)).toEqual([anna.id]);
  });

  it('finds searchable text and trips by area', async () => {
    const { searchRepo, tripsRepo, entriesRepo, mediaRepo, songsRepo, peopleRepo, trip, other, photo } = await world();
    await tripsRepo.update(trip.id, { description: 'Hike to Rysy', place: 'High Tatras', facts: [{ label: 'Peak', value: 'Gerlach' }] });
    await entriesRepo.create({ tripId: trip.id, body: 'Štrbské Pleso' });
    const m = await photo(trip.id, null, { lat: 49.12, lon: 20.06 });
    await mediaRepo.setCaption(m.id, 'Lake');
    await songsRepo.create({ tripId: trip.id, day: '2025-08-01', title: 'Tatry', artist: 'Kollárovci' });
    await peopleRepo.addByNameToTrip(trip.id, 'Cyril');
    await photo(other.id, null, { lat: 38.71, lon: -9.14 });

    const docs = await searchRepo.documents();
    const kinds = docs
      .filter((d) => d.tripId === trip.id)
      .map((d) => d.kind)
      .sort();
    expect(kinds).toEqual(['caption', 'description', 'fact', 'member', 'note', 'place', 'song', 'title']);

    expect(await searchRepo.tripsWithin([19.5, 49, 20.5, 49.3])).toEqual([{ tripId: trip.id, count: 1 }]);
    expect(await searchRepo.tripsWithin([-10, 38, -9, 39])).toEqual([{ tripId: other.id, count: 1 }]);
    await tripsRepo.softDelete(other.id);
    expect(await searchRepo.tripsWithin([-10, 38, -9, 39])).toEqual([]);
  });
});
