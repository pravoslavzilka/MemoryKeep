// https://docs.expo.dev/guides/using-eslint/
const { defineConfig } = require('eslint/config');
const expoConfig = require('eslint-config-expo/flat');

const syncDriver = { name: 'drizzle-orm/expo-sqlite', message: 'Sync driver; use createDb() from src/db/driver.' };

module.exports = defineConfig([
  expoConfig,
  {
    ignores: ['dist/*', 'src/db/migrations/*', 'supabase/functions/*'],
  },
  {
    // The web build relies on expo-sqlite's async API only (no SharedArrayBuffer / COOP+COEP).
    files: ['src/**'],
    rules: {
      'no-restricted-imports': ['error', { paths: [syncDriver] }],
    },
  },
  {
    // Design rule 1: only the repository layer touches the DB or the file system.
    // (Flat config replaces a rule per file, so this block repeats `syncDriver`.)
    files: ['src/app/**', 'src/components/**', 'src/hooks/**', 'src/state/**'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          paths: [syncDriver],
          patterns: [
            {
              group: ['expo-sqlite', 'expo-sqlite/*', 'drizzle-orm', 'drizzle-orm/*', 'expo-file-system', 'expo-file-system/*'],
              message: 'Screens use the repositories (@/repos), never the DB or file system.',
            },
            {
              group: ['@/db/*', '**/db/*', '@/storage/*', '**/storage/*'],
              message: 'Screens use the repositories (@/repos), never the DB or file system.',
            },
          ],
        },
      ],
    },
  },
]);
