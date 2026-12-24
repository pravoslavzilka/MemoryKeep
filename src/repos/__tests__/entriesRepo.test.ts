import { describe, expect, it } from 'vitest';

import { ValidationError } from '../context';
import { setup } from './harness';

describe('entriesRepo', () => {
  it('creates, updates, lists and soft-deletes entries', async () => {
    const { tripsRepo, entriesRepo, mediaRepo } = await setup();
    const trip = await tripsRepo.create({ title: 'Norway' });
    const m = await mediaRepo.create({ tripId: trip.id, kind: 'photo', mime: 'image/jpeg', originalFilename: 'a.jpg', bytes: 1 });

    const later = await entriesRepo.create({
      tripId: trip.id,
      body: 'Reached **Preikestolen**',
      happenedAt: '2026-07-15T12:00:00+02:00',
      tzOffsetMin: 120,
      location: { lat: 58.98, lon: 6.19 },
      mediaIds: [m.id, m.id],
    });
    const earlier = await entriesRepo.create({ tripId: trip.id, body: 'Landed', happenedAt: '2026-07-14T09:00:00Z' });
    const undated = await entriesRepo.create({ tripId: trip.id, body: 'General thoughts' });

    expect(later.happenedAt).toBe('2026-07-15T10:00:00.000Z');
    expect(later.mediaIds).toEqual([m.id]);
    expect((await entriesRepo.listByTrip(trip.id)).map((e) => e.id)).toEqual([earlier.id, later.id, undated.id]);
    expect((await entriesRepo.listWithLocation(trip.id)).map((e) => e.id)).toEqual([later.id]);

    const edited = await entriesRepo.update(later.id, { body: 'Edited', location: null });
    expect(edited).toMatchObject({ body: 'Edited', location: null, mediaIds: [m.id] });
    expect(edited.updatedAt > later.updatedAt).toBe(true);

    await entriesRepo.softDelete(undated.id);
    expect(await entriesRepo.get(undated.id)).toBeNull();
    expect(await entriesRepo.listByTrip(trip.id)).toHaveLength(2);
  });

  it('only attaches media from the same trip', async () => {
    const { tripsRepo, entriesRepo, mediaRepo } = await setup();
    const a = await tripsRepo.create({ title: 'A' });
    const b = await tripsRepo.create({ title: 'B' });
    const mb = await mediaRepo.create({ tripId: b.id, kind: 'photo', mime: 'image/jpeg', originalFilename: 'b.jpg', bytes: 1 });
    await expect(entriesRepo.create({ tripId: a.id, body: 'x', mediaIds: [mb.id] })).rejects.toBeInstanceOf(ValidationError);
    await expect(entriesRepo.create({ tripId: 'missing', body: 'x' })).rejects.toBeInstanceOf(ValidationError);
  });
});
