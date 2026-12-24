import { randomUUID } from 'node:crypto';

import Database from 'better-sqlite3';

import { createDb, type SqlExecutor } from '../../db/driver';
import { runMigrations } from '../../db/migrate';
import migrations from '../../db/migrations/migrations';
import { createMemoryFileStore } from '../../storage/memoryFileStore';
import type { Actor } from '../context';
import { createRepos } from '../createRepos';
import { createChangeEmitter, type Change } from '../events';

/** Fresh in-memory DB with real migrations + the same Drizzle proxy path the app uses. */
export async function setup(opts: { actor?: () => Actor | null; clock?: () => string } = {}) {
  const sqlite = new Database(':memory:');
  sqlite.pragma('foreign_keys = ON');
  const exec: SqlExecutor = async (sql, params, method) => {
    const stmt = sqlite.prepare(sql);
    if (method === 'run' || !stmt.reader) {
      stmt.run(...(params as unknown[]));
      return { rows: [] };
    }
    stmt.raw(true);
    if (method === 'get') return { rows: stmt.get(...(params as unknown[])) as unknown[] | undefined };
    return { rows: stmt.all(...(params as unknown[])) };
  };
  await runMigrations(exec, migrations);

  // Deterministic, strictly increasing clock.
  let tick = Date.parse('2026-07-01T00:00:00.000Z');
  const clock = opts.clock ?? (() => new Date((tick += 1000)).toISOString());

  const events = createChangeEmitter();
  const changes: Change[] = [];
  events.subscribe((c) => changes.push(c));

  const files = createMemoryFileStore();
  const repos = createRepos({ db: createDb(exec), files, events, clock, newId: randomUUID, actor: opts.actor });
  return { ...repos, files, changes, sqlite, exec };
}

export const blob = (text: string, type = 'image/jpeg') => new Blob([text], { type });
