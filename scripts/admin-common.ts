// Shared bits of the admin scripts. They run only on the admin's computer, never in the app.
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { createClient } from '@supabase/supabase-js';

export const ROOT = join(import.meta.dirname, '..');
export const EMAIL_DOMAIN = 'users.memorykeep.eu'; // keep in step with src/auth/supabase.ts

export function args(): Record<string, string | true> {
  const out: Record<string, string | true> = {};
  const list = process.argv.slice(2);
  for (let i = 0; i < list.length; i++) {
    const a = list[i]!;
    if (!a.startsWith('--')) continue;
    const next = list[i + 1];
    if (next !== undefined && !next.startsWith('--')) {
      out[a.slice(2)] = next;
      i++;
    } else out[a.slice(2)] = true;
  }
  return out;
}

export function fail(message: string): never {
  console.error(`\n✖ ${message}\n`);
  process.exit(1);
}

/** Supabase with the secret key. The URL comes from .env.local; the secret key only from the shell. */
export function adminClient() {
  let url = process.env.EXPO_PUBLIC_SUPABASE_URL;
  const envFile = join(ROOT, '.env.local');
  if (!url && existsSync(envFile)) {
    url = /^EXPO_PUBLIC_SUPABASE_URL=(.+)$/m.exec(readFileSync(envFile, 'utf8'))?.[1]?.trim();
  }
  const secret = process.env.SUPABASE_SECRET_KEY;
  if (!url) fail('Missing EXPO_PUBLIC_SUPABASE_URL (in .env.local or the shell).');
  if (!secret?.startsWith('sb_secret_'))
    fail('Missing SUPABASE_SECRET_KEY. Start the command with a space, then: SUPABASE_SECRET_KEY=sb_secret_… npm run …');
  return createClient(url, secret, { auth: { persistSession: false, autoRefreshToken: false } });
}
