import { openDatabaseAsync, type SQLiteBindValue, type SQLiteDatabase } from 'expo-sqlite';
import { Platform } from 'react-native';

import { createDb, type AppDb, type SqlExecutor } from './driver';
import { runMigrations } from './migrate';
import migrations from './migrations/migrations';

const DB_NAME = 'memorykeep.db';

function expoExecutor(sqlite: SQLiteDatabase): SqlExecutor {
  return async (sql, params, method) => {
    const statement = await sqlite.prepareAsync(sql);
    try {
      const result = await statement.executeForRawResultAsync(params as SQLiteBindValue[]);
      if (method === 'run') return { rows: [] };
      if (method === 'get') {
        const first = await result.getFirstAsync();
        return { rows: first ?? undefined };
      }
      return { rows: await result.getAllAsync() };
    } finally {
      await statement.finalizeAsync();
    }
  };
}

let ready: Promise<AppDb> | null = null;

/**
 * Opens the database once and applies migrations. Await before using repositories
 * (the root layout does this). Only async expo-sqlite calls are used, so web needs no
 * COOP/COEP headers. On web the file lives in OPFS via expo-sqlite's
 * AccessHandlePool VFS, which allows only one open tab at a time.
 */
export function openAppDb(): Promise<AppDb> {
  ready ??= (async () => {
    const sqlite = await openDatabaseAsync(DB_NAME);
    if (Platform.OS !== 'web') await sqlite.execAsync('PRAGMA journal_mode = WAL;');
    await sqlite.execAsync('PRAGMA foreign_keys = ON;');
    const exec = expoExecutor(sqlite);
    await runMigrations(exec, migrations);
    return createDb(exec);
  })();
  return ready;
}
