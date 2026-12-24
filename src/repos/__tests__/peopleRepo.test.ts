import { describe, expect, it } from 'vitest';

import { ValidationError } from '../context';
import { setup } from './harness';

describe('peopleRepo', () => {
  it('adds people to trips, reusing existing names case-insensitively', async () => {
    const { tripsRepo, peopleRepo } = await setup();
    const t1 = await tripsRepo.create({ title: 'T1' });
    const t2 = await tripsRepo.create({ title: 'T2' });

    const anna = await peopleRepo.addByNameToTrip(t1.id, '  Anna  ');
    const again = await peopleRepo.addByNameToTrip(t2.id, 'anna');
    await peopleRepo.addByNameToTrip(t1.id, 'Bob');

    expect(again.id).toBe(anna.id);
    expect((await peopleRepo.list()).map((p) => p.name)).toEqual(['Anna', 'Bob']);
    expect((await peopleRepo.listForTrip(t1.id)).map((p) => p.name)).toEqual(['Anna', 'Bob']);
    expect((await peopleRepo.listForTrip(t2.id)).map((p) => p.name)).toEqual(['Anna']);
    await expect(peopleRepo.create('   ')).rejects.toBeInstanceOf(ValidationError);
  });

  it('removes and re-adds via soft delete; deleting a person hides them everywhere', async () => {
    const { tripsRepo, peopleRepo, sqlite } = await setup();
    const t = await tripsRepo.create({ title: 'T' });
    const p = await peopleRepo.addByNameToTrip(t.id, 'Clara');

    await peopleRepo.removeFromTrip(t.id, p.id);
    expect(await peopleRepo.listForTrip(t.id)).toEqual([]);
    await peopleRepo.addToTrip(t.id, p.id);
    expect((await peopleRepo.listForTrip(t.id)).map((x) => x.id)).toEqual([p.id]);
    expect((sqlite.prepare('SELECT count(*) AS n FROM trip_people').get() as { n: number }).n).toBe(1);

    expect((await peopleRepo.rename(p.id, 'Klára')).name).toBe('Klára');
    await peopleRepo.softDelete(p.id);
    expect(await peopleRepo.list()).toEqual([]);
    expect(await peopleRepo.listForTrip(t.id)).toEqual([]);
  });
});
