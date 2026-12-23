import { describe, expect, it } from 'vitest';

import { runMigrations } from '../../db/migrate';
import migrations from '../../db/migrations/migrations';
import { setup } from './harness';

describe('migrations', () => {
  it('creates all tables and is idempotent', async () => {
    const { sqlite, exec } = await setup();
    const tables = sqlite
      .prepare("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name")
      .all()
      .map((r) => (r as { name: string }).name);
    expect(tables).toEqual(expect.arrayContaining(['trips', 'people', 'trip_people', 'media', 'media_variants', 'entries']));
    expect(await runMigrations(exec, migrations)).toEqual([]);
  });
});
