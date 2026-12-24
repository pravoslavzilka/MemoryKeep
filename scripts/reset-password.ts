// Set a new password for a member who forgot theirs, using their recovery code (admin only).
//   SUPABASE_SECRET_KEY=sb_secret_… npm run member:reset -- --username anna --recovery "XXXX-…" [--password …]
// The member keeps the same keys, so nothing they can read is lost.
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';

import { generatePassword, normalizeUsername, recoveryKeys, rewrapForPassword, unlockAccount, type KdfParams } from '../src/crypto';

import { adminClient, args, fail, ROOT } from './admin-common';

// Wrapped in main(): tsx compiles .ts scripts as CommonJS, which has no top-level await.
async function main() {
  const a = args();
  const username = normalizeUsername(String(a.username ?? ''));
  if (typeof a.recovery !== 'string') fail("--recovery: the member's recovery code.");
  const password = typeof a.password === 'string' ? a.password : await generatePassword();
  if (password.length < 10) fail('--password: at least 10 characters (or leave it out to generate one).');

  const supabase = adminClient();
  const profile = await supabase.from('profiles').select('user_id, public_key').eq('username', username).maybeSingle();
  if (profile.error || !profile.data) fail(`No member "${username}". ${profile.error?.message ?? ''}`);
  const userId = profile.data.user_id as string;
  const stored = await supabase.from('account_keys').select('*').eq('user_id', userId).single();
  if (stored.error) fail(stored.error.message);

  console.log('Checking the recovery code (Argon2id)…');
  const rc = await recoveryKeys(username, a.recovery, stored.data.kdf as KdfParams);
  if (rc.verifier !== stored.data.recovery_verifier) fail('Wrong recovery code.');
  const keys = await unlockAccount(
    username,
    rc.kek,
    {
      publicKey: profile.data.public_key as string,
      wrappedSecretKey: stored.data.wrapped_secret_key as string,
      recoveryWrappedSecretKey: stored.data.recovery_wrapped_secret_key as string,
    },
    'recovery',
  );
  const next = await rewrapForPassword(username, keys, password);

  const upd = await supabase.auth.admin.updateUserById(userId, { password: next.authSecret });
  if (upd.error) fail(`Changing the password failed: ${upd.error.message}`);
  const saved = await supabase
    .from('account_keys')
    .update({ wrapped_secret_key: next.wrappedSecretKey, updated_at: new Date().toISOString() })
    .eq('user_id', userId);
  if (saved.error) fail(`Password changed but saving the key failed — run this again: ${saved.error.message}`);

  const file = join(ROOT, 'secrets', 'members', `${username}.txt`);
  if (existsSync(file))
    writeFileSync(file, readFileSync(file, 'utf8').replace(/^Heslo:.*$/m, `Heslo:                ${password}`), { mode: 0o600 });
  console.log(`\n✔ New password for ${username}: ${password}\n  (the recovery code stays the same)`);
}

main().catch((e: unknown) => fail(e instanceof Error ? e.message : String(e)));
