import { describe, expect, it } from 'vitest';

import { ValidationError } from '../context';
import { blob, setup } from './harness';

describe('tripsRepo', () => {
  it('creates, reads and lists trips with UUIDs and timestamps', async () => {
    const { tripsRepo } = await setup();
    const a = await tripsRepo.create({ title: '  Dolomites  ', startDate: '2026-07-10', endDate: '2026-07-20' });
    const b = await tripsRepo.create({ title: 'Lisbon', startDate: '2025-05-01' });
    const c = await tripsRepo.create({ title: 'Someday' });

    expect(a.id).toMatch(/^[0-9a-f-]{36}$/);
    expect(a.title).toBe('Dolomites');
    expect(a.createdAt).toBe(a.updatedAt);
    expect(a.deletedAt).toBeNull();
    expect(a.facts).toEqual([]);
    expect(await tripsRepo.get(a.id)).toEqual(a);
    // Newest start date first, undated last.
    expect((await tripsRepo.list()).map((t) => t.id)).toEqual([a.id, b.id, c.id]);
  });

  it('validates title and date range', async () => {
    const { tripsRepo } = await setup();
    await expect(tripsRepo.create({ title: '  ' })).rejects.toBeInstanceOf(ValidationError);
    await expect(tripsRepo.create({ title: 'x', startDate: '2026-07-20', endDate: '2026-07-10' })).rejects.toBeInstanceOf(ValidationError);
    await expect(tripsRepo.create({ title: 'x', startDate: '14.7.2026' })).rejects.toBeInstanceOf(ValidationError);
  });

  it('updates fields and facts, bumping updatedAt', async () => {
    const { tripsRepo, changes } = await setup();
    const t = await tripsRepo.create({ title: 'Iceland' });
    const u = await tripsRepo.update(t.id, {
      description: '# Ring road',
      facts: [
        { label: 'Distance driven', value: '1 400 km' },
        { label: ' ', value: '' },
      ],
    });
    expect(u.description).toBe('# Ring road');
    expect(u.facts).toEqual([{ label: 'Distance driven', value: '1 400 km' }]);
    expect(u.updatedAt > t.updatedAt).toBe(true);
    expect(u.createdAt).toBe(t.createdAt);
    expect(await tripsRepo.get(t.id)).toEqual(u);
    expect(changes.filter((c) => c.topic === 'trips')).toHaveLength(2);
  });

  it('soft-deletes: row stays, but is hidden', async () => {
    const { tripsRepo, sqlite } = await setup();
    const t = await tripsRepo.create({ title: 'Gone' });
    await tripsRepo.softDelete(t.id);
    expect(await tripsRepo.get(t.id)).toBeNull();
    expect(await tripsRepo.list()).toEqual([]);
    const raw = sqlite.prepare('SELECT deleted_at FROM trips WHERE id = ?').get(t.id) as { deleted_at: string };
    expect(raw.deleted_at).toBeTruthy();
  });

  it('summarises counts, cover and centre', async () => {
    const { tripsRepo, mediaRepo } = await setup();
    const t = await tripsRepo.create({ title: 'Alps' });
    const empty = await tripsRepo.create({ title: 'Empty' });
    const mk = async (kind: 'photo' | 'video', takenAt: string, location: { lat: number; lon: number } | null) => {
      const m = await mediaRepo.create({
        tripId: t.id,
        kind,
        mime: kind === 'photo' ? 'image/jpeg' : 'video/mp4',
        originalFilename: `${takenAt}.jpg`,
        bytes: 10,
        takenAt,
        location,
      });
      await mediaRepo.putVariant(m.id, 'original', blob('x'), { mime: m.mime });
      return mediaRepo.setStatus(m.id, 'ready');
    };
    await mk('photo', '2026-07-12T10:00:00Z', { lat: 46, lon: 11 });
    const first = await mk('photo', '2026-07-11T10:00:00Z', { lat: 47, lon: 12 });
    await mk('video', '2026-07-13T10:00:00Z', null);

    const summaries = await tripsRepo.listSummaries();
    const s = summaries.find((x) => x.trip.id === t.id)!;
    expect(s.photoCount).toBe(2);
    expect(s.videoCount).toBe(1);
    expect(s.coverMediaId).toBe(first.id);
    expect(s.firstTakenAt).toBe('2026-07-11T10:00:00.000Z');
    expect(s.center!.lat).toBeCloseTo(46.5, 0);
    expect(s.center!.lon).toBeCloseTo(11.5, 0);

    expect(s.personIds).toEqual([]);

    const e = summaries.find((x) => x.trip.id === empty.id)!;
    expect(e).toMatchObject({ photoCount: 0, videoCount: 0, coverMediaId: null, center: null });
  });

  it('lists people per trip in summaries', async () => {
    const { tripsRepo, peopleRepo } = await setup();
    const t = await tripsRepo.create({ title: 'With people' });
    const anna = await peopleRepo.addByNameToTrip(t.id, 'Anna');
    const bob = await peopleRepo.addByNameToTrip(t.id, 'Bob');
    await peopleRepo.removeFromTrip(t.id, bob.id);
    const [s] = await tripsRepo.listSummaries();
    expect(s!.personIds).toEqual([anna.id]);
  });

  it('only accepts a cover from the same trip', async () => {
    const { tripsRepo, mediaRepo } = await setup();
    const a = await tripsRepo.create({ title: 'A' });
    const b = await tripsRepo.create({ title: 'B' });
    const m = await mediaRepo.create({ tripId: b.id, kind: 'photo', mime: 'image/jpeg', originalFilename: 'x.jpg', bytes: 1 });
    await expect(tripsRepo.update(a.id, { coverMediaId: m.id })).rejects.toBeInstanceOf(ValidationError);
    expect((await tripsRepo.update(b.id, { coverMediaId: m.id })).coverMediaId).toBe(m.id);
  });
});
