import type { SqlExecutor } from './driver';

export interface MigrationBundle {
  journal: { entries: { idx: number; tag: string }[] };
  migrations: Record<string, string>;
}

/**
 * Applies drizzle-kit generated migrations (src/db/migrations) in order.
 * Our own tiny migrator because Drizzle's proxy migrator reads from the file system.
 */
export async function runMigrations(exec: SqlExecutor, bundle: MigrationBundle): Promise<string[]> {
  await exec('CREATE TABLE IF NOT EXISTS __migrations (tag TEXT PRIMARY KEY NOT NULL, applied_at TEXT NOT NULL)', [], 'run');
  const done = await exec('SELECT tag FROM __migrations', [], 'values');
  const applied = new Set((done.rows ?? []).map((r) => String((r as unknown[])[0])));
  const ran: string[] = [];

  const entries = [...bundle.journal.entries].sort((a, b) => a.idx - b.idx);
  for (const entry of entries) {
    if (applied.has(entry.tag)) continue;
    const key = `m${String(entry.idx).padStart(4, '0')}`;
    const source = bundle.migrations[key];
    if (source === undefined) throw new Error(`Migration ${entry.tag} (${key}) is missing`);
    const statements = source
      .split('--> statement-breakpoint')
      .map((s) => s.trim())
      .filter(Boolean);

    await exec('BEGIN', [], 'run');
    try {
      for (const statement of statements) await exec(statement, [], 'run');
      await exec('INSERT INTO __migrations (tag, applied_at) VALUES (?, ?)', [entry.tag, new Date().toISOString()], 'run');
      await exec('COMMIT', [], 'run');
    } catch (error) {
      await exec('ROLLBACK', [], 'run');
      throw error;
    }
    ran.push(entry.tag);
  }
  return ran;
}
