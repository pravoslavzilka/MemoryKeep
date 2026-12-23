import { describe, expect, it } from 'vitest';

import { ValidationError } from '../context';
import { blob, setup } from './harness';

async function withTrip() {
  const env = await setup();
  const trip = await env.tripsRepo.create({ title: 'Japan' });
  const photo = (over: Partial<Parameters<typeof env.mediaRepo.create>[0]> = {}) =>
    env.mediaRepo.create({
      tripId: trip.id,
      kind: 'photo',
      mime: 'image/jpeg',
      originalFilename: 'IMG_0001.JPG',
      bytes: 1234,
      ...over,
    });
  return { ...env, trip, photo };
}

describe('mediaRepo', () => {
  it('creates in importing status, normalising time and location', async () => {
    const { mediaRepo, photo } = await withTrip();
    const m = await photo({ takenAt: '2026-07-14T18:31:00+09:00', tzOffsetMin: 540, location: { lat: 35.68, lon: 139.76 } });
    expect(m.status).toBe('importing');
    expect(m.takenAt).toBe('2026-07-14T09:31:00.000Z');
    expect(m.takenAtSource).toBe('exif');
    expect(m.location).toEqual({ lat: 35.68, lon: 139.76 });
    expect(m.locationSource).toBe('exif');
    expect(await mediaRepo.get(m.id)).toEqual(m);
  });

  it('refuses media without an existing trip, and bad values', async () => {
    const { mediaRepo, photo } = await withTrip();
    await expect(
      mediaRepo.create({ tripId: 'nope', kind: 'photo', mime: 'image/jpeg', originalFilename: 'a', bytes: 1 }),
    ).rejects.toBeInstanceOf(ValidationError);
    await expect(photo({ tzOffsetMin: 2000 })).rejects.toBeInstanceOf(ValidationError);
    await expect(photo({ location: { lat: 100, lon: 0 } })).rejects.toBeInstanceOf(ValidationError);
  });

  it('lists in time order with undated items last', async () => {
    const { mediaRepo, photo, trip } = await withTrip();
    const late = await photo({ takenAt: '2026-07-15T08:00:00Z', location: { lat: 1, lon: 1 } });
    const undated = await photo({ originalFilename: 'no-exif.png' });
    const early = await photo({ takenAt: '2026-07-14T08:00:00Z' });
    expect((await mediaRepo.listByTrip(trip.id)).map((m) => m.id)).toEqual([early.id, late.id, undated.id]);
    expect((await mediaRepo.listGeotagged(trip.id)).map((m) => m.id)).toEqual([late.id]);
    expect(await mediaRepo.countByTrip(trip.id)).toBe(3);
  });

  it('marks estimated times and manual edits', async () => {
    const { mediaRepo, photo } = await withTrip();
    const m = await photo();
    const meta = await mediaRepo.setMetadata(m.id, { takenAt: '2026-07-14T10:00:00Z', takenAtSource: 'file', width: 4000, height: 3000 });
    expect(meta).toMatchObject({ takenAtSource: 'file', width: 4000, height: 3000 });
    const manual = await mediaRepo.setTakenAt(m.id, '2026-07-14T11:00:00Z', 120);
    expect(manual).toMatchObject({ takenAtSource: 'manual', tzOffsetMin: 120 });
    const loc = await mediaRepo.setLocation(m.id, { lat: 50, lon: 14 });
    expect(loc).toMatchObject({ location: { lat: 50, lon: 14 }, locationSource: 'manual' });
    expect((await mediaRepo.setCaption(m.id, 'Sunset')).caption).toBe('Sunset');
    expect((await mediaRepo.setStatus(m.id, 'failed', 'heic_unsupported_web')).statusReason).toBe('heic_unsupported_web');
  });

  it('finds duplicates by filename + bytes + takenAt within the trip', async () => {
    const { mediaRepo, photo, trip, tripsRepo } = await withTrip();
    const m = await photo({ takenAt: '2026-07-14T09:31:00Z' });
    expect(
      (await mediaRepo.findDuplicate(trip.id, { originalFilename: 'IMG_0001.JPG', bytes: 1234, takenAt: '2026-07-14T09:31:00.000Z' }))?.id,
    ).toBe(m.id);
    expect(
      await mediaRepo.findDuplicate(trip.id, { originalFilename: 'IMG_0001.JPG', bytes: 999, takenAt: '2026-07-14T09:31:00Z' }),
    ).toBeNull();
    const other = await tripsRepo.create({ title: 'Other' });
    expect(
      await mediaRepo.findDuplicate(other.id, { originalFilename: 'IMG_0001.JPG', bytes: 1234, takenAt: '2026-07-14T09:31:00Z' }),
    ).toBeNull();

    const undated = await photo({ originalFilename: 'b.png' });
    expect((await mediaRepo.findDuplicate(trip.id, { originalFilename: 'b.png', bytes: 1234, takenAt: null }))?.id).toBe(undated.id);
  });

  it('stores variants under opaque storage keys and never overwrites the original', async () => {
    const { mediaRepo, photo, files } = await withTrip();
    const m = await photo();
    const orig = await mediaRepo.putVariant(m.id, 'original', blob('original-bytes'), { mime: 'image/jpeg', width: 4000, height: 3000 });
    expect(orig.storageKey).toBe(`media/${m.id}/original.jpg`);
    expect(orig.bytes).toBe('original-bytes'.length);
    await expect(mediaRepo.putVariant(m.id, 'original', blob('other'), { mime: 'image/jpeg' })).rejects.toBeInstanceOf(ValidationError);

    await mediaRepo.putVariant(m.id, 'thumb', blob('t1', 'image/webp'), { mime: 'image/webp', width: 300, height: 225 });
    // Variants can be regenerated (here with a different format: old file is removed).
    await mediaRepo.putVariant(m.id, 'thumb', blob('t2'), { mime: 'image/jpeg', width: 300, height: 225 });
    expect(files.keys()).toEqual([`media/${m.id}/original.jpg`, `media/${m.id}/thumb.jpg`]);
    expect((await mediaRepo.listVariants(m.id)).map((v) => v.variant).sort()).toEqual(['original', 'thumb']);

    expect((await mediaRepo.getVariantUrl(m.id, ['preview', 'thumb']))?.variant.variant).toBe('thumb');
    expect(await mediaRepo.getVariantUrl(m.id, ['poster'])).toBeNull();
    expect(await (await mediaRepo.readVariant(m.id, 'original'))!.text()).toBe('original-bytes');
  });

  it('soft-deletes and clears the trip cover', async () => {
    const { mediaRepo, tripsRepo, photo, trip } = await withTrip();
    const m = await photo();
    await tripsRepo.update(trip.id, { coverMediaId: m.id });
    await mediaRepo.softDelete(m.id);
    expect(await mediaRepo.get(m.id)).toBeNull();
    expect(await mediaRepo.listByTrip(trip.id)).toEqual([]);
    expect((await tripsRepo.get(trip.id))!.coverMediaId).toBeNull();
  });
});
