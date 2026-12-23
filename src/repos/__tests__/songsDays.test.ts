import { describe, expect, it } from 'vitest';

import { ValidationError } from '../context';
import { setup } from './harness';

async function world() {
  const env = await setup();
  const trip = await env.tripsRepo.create({ title: 'Tatras' });
  const other = await env.tripsRepo.create({ title: 'Lisbon' });
  const anna = await env.peopleRepo.create('Anna');
  const photo = (tripId: string) =>
    env.mediaRepo.create({ tripId, kind: 'photo', mime: 'image/jpeg', originalFilename: `${Math.random()}.jpg`, bytes: 10 });
  return { ...env, trip, other, anna, photo };
}

describe('songs', () => {
  it('adds songs to a day with validation, ordered by day', async () => {
    const { songsRepo, trip, anna, changes } = await world();
    await songsRepo.create({ tripId: trip.id, day: '2025-08-02', title: ' Tatry ', artist: ' Kollárovci ', addedById: anna.id });
    const s = await songsRepo.create({ tripId: trip.id, day: '2025-08-01', title: 'Summer', url: 'https://example.com/summer' });
    expect(changes.at(-1)).toMatchObject({ topic: 'songs', tripId: trip.id });
    const list = await songsRepo.listByTrip(trip.id);
    expect(list.map((x) => [x.day, x.title, x.artist])).toEqual([
      ['2025-08-01', 'Summer', ''],
      ['2025-08-02', 'Tatry', 'Kollárovci'],
    ]);
    await expect(songsRepo.create({ tripId: trip.id, title: '  ' })).rejects.toBeInstanceOf(ValidationError);
    await expect(songsRepo.create({ tripId: trip.id, title: 'x', url: 'javascript:alert(1)' })).rejects.toBeInstanceOf(ValidationError);
    await expect(songsRepo.create({ tripId: trip.id, title: 'x', day: 'Aug 1' })).rejects.toBeInstanceOf(ValidationError);
    await expect(songsRepo.create({ tripId: 'nope', title: 'x' })).rejects.toBeInstanceOf(ValidationError);

    expect((await songsRepo.update(s.id, { url: '' })).url).toBeNull();
    await songsRepo.softDelete(s.id);
    expect(await songsRepo.listByTrip(trip.id)).toHaveLength(1);
  });

  it("keeps a note's songs in step with the editor", async () => {
    const { songsRepo, entriesRepo, trip, other, anna } = await world();
    const note = await entriesRepo.create({ tripId: trip.id, body: 'Campfire' });
    const first = await songsRepo.replaceForEntry(
      trip.id,
      note.id,
      '2025-08-01',
      [
        { title: 'A', artist: 'X', url: null },
        { title: 'B', artist: '', url: null },
      ],
      anna.id,
    );
    expect(first.map((s) => [s.title, s.day, s.addedById])).toEqual([
      ['A', '2025-08-01', anna.id],
      ['B', '2025-08-01', anna.id],
    ]);
    const [a] = first;
    const second = await songsRepo.replaceForEntry(trip.id, note.id, '2025-08-02', [
      { id: a!.id, title: 'A2', artist: 'X', url: null },
      { title: 'C', artist: '', url: null },
    ]);
    expect(second.map((s) => [s.id === a!.id, s.title, s.day])).toEqual([
      [true, 'A2', '2025-08-02'],
      [false, 'C', '2025-08-02'],
    ]);
    expect(await songsRepo.listByTrip(trip.id)).toHaveLength(2);
    const foreign = await entriesRepo.create({ tripId: other.id, body: 'x' });
    await expect(songsRepo.replaceForEntry(trip.id, foreign.id, null, [])).rejects.toBeInstanceOf(ValidationError);
  });
});

describe('trip days', () => {
  it('sets, changes and clears a day cover photo', async () => {
    const { daysRepo, trip, other, photo, changes } = await world();
    const p1 = await photo(trip.id);
    const p2 = await photo(trip.id);
    expect(await daysRepo.get(trip.id, '2025-08-01')).toBeNull();
    await daysRepo.setCover(trip.id, '2025-08-01', p1.id);
    expect(changes.at(-1)).toMatchObject({ topic: 'days', tripId: trip.id });
    expect((await daysRepo.setCover(trip.id, '2025-08-01', p2.id)).coverMediaId).toBe(p2.id);
    await daysRepo.setCover(trip.id, '2025-08-03', p1.id);
    expect((await daysRepo.listByTrip(trip.id)).map((d) => [d.day, d.coverMediaId])).toEqual([
      ['2025-08-01', p2.id],
      ['2025-08-03', p1.id],
    ]);
    expect((await daysRepo.setCover(trip.id, '2025-08-01', null)).coverMediaId).toBeNull();
    const foreign = await photo(other.id);
    await expect(daysRepo.setCover(trip.id, '2025-08-01', foreign.id)).rejects.toBeInstanceOf(ValidationError);
    await expect(daysRepo.setCover(trip.id, 'someday', null)).rejects.toBeInstanceOf(ValidationError);
  });
});

describe('trip location and previews', () => {
  it('stores a trip location and gives the gallery preview photos', async () => {
    const { tripsRepo, mediaRepo, trip, photo } = await world();
    expect((await tripsRepo.update(trip.id, { place: '  High Tatras, Slovakia ' })).place).toBe('High Tatras, Slovakia');
    expect((await tripsRepo.update(trip.id, { place: '' })).place).toBeNull();
    await expect(tripsRepo.update(trip.id, { place: 'x'.repeat(200) })).rejects.toBeInstanceOf(ValidationError);

    const ids: string[] = [];
    for (let i = 0; i < 9; i++) {
      const p = await photo(trip.id);
      await mediaRepo.setStatus(p.id, 'ready');
      ids.push(p.id);
    }
    const s = (await tripsRepo.listSummaries()).find((x) => x.trip.id === trip.id)!;
    expect(s.coverMediaId).toBe(ids[0]);
    expect(s.previewMediaIds).toHaveLength(6);
    expect(s.previewMediaIds).not.toContain(ids[0]);
    expect(s.previewMediaIds[0]).toBe(ids[1]);
    expect(s.previewMediaIds.at(-1)).toBe(ids[8]);
  });
});
