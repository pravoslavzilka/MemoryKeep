import { drizzle, type SqliteRemoteDatabase } from 'drizzle-orm/sqlite-proxy';

import * as schema from './schema';

export type SqlMethod = 'run' | 'all' | 'values' | 'get';
/**
 * Runs one statement and returns rows as arrays of column values
 * (for 'get': a single row array, or undefined when there is none).
 * Implemented on top of expo-sqlite in the app and better-sqlite3 in tests,
 * so both go through exactly the same Drizzle code path.
 */
export type SqlExecutor = (sql: string, params: unknown[], method: SqlMethod) => Promise<{ rows: unknown[] | undefined }>;

export type AppDb = SqliteRemoteDatabase<typeof schema>;

export function createDb(exec: SqlExecutor): AppDb {
  // drizzle's proxy types want `rows: any[]`; our executor is stricter.
  return drizzle(
    async (sql, params, method) => {
      const { rows } = await exec(sql, params, method);
      return { rows: rows as unknown[] as never[] };
    },
    { schema },
  );
}
