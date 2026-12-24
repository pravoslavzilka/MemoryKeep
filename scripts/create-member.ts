// Create a member account (admin only).
//   SUPABASE_SECRET_KEY=sb_secret_… npm run member:create -- --username anna --name "Anna Nováková" [--password …] [--admin]
// Prints the member's sheet (username, password, recovery code) and saves it to secrets/members/<username>.txt.
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { createAccountKeys, generatePassword, generateRecoveryCode, isValidUsername, normalizeUsername } from '../src/crypto';

import { adminClient, args, EMAIL_DOMAIN, fail, ROOT } from './admin-common';

// Wrapped in main(): tsx compiles .ts scripts as CommonJS, which has no top-level await.
async function main() {
  const a = args();
  const username = normalizeUsername(String(a.username ?? ''));
  const name = typeof a.name === 'string' ? a.name.trim() : '';
  if (!isValidUsername(username)) fail('--username: 2–32 characters, a–z, 0–9, dot, dash or underscore (e.g. anna).');
  if (!name) fail('--name: the name others will see, e.g. "Anna Nováková".');
  const password = typeof a.password === 'string' ? a.password : await generatePassword();
  if (password.length < 10) fail('--password: at least 10 characters (or leave it out to generate one).');

  const supabase = adminClient();
  const taken = await supabase.from('profiles').select('user_id').eq('username', username).maybeSingle();
  if (taken.error) fail(`Cannot read profiles (did you run supabase/migrations/*.sql?): ${taken.error.message}`);
  if (taken.data) fail(`Username "${username}" already exists.`);

  const recoveryCode = await generateRecoveryCode();
  console.log('Deriving keys (Argon2id)…');
  const { authSecret, stored } = await createAccountKeys(username, password, recoveryCode);

  const created = await supabase.auth.admin.createUser({
    email: `${username}@${EMAIL_DOMAIN}`,
    password: authSecret,
    email_confirm: true,
    user_metadata: { username },
  });
  if (created.error || !created.data.user) fail(`Creating the user failed: ${created.error?.message}`);
  const userId = created.data.user.id;

  const profile = await supabase.from('profiles').insert({
    user_id: userId,
    username,
    display_name: name,
    public_key: stored.publicKey,
    is_admin: a.admin === true,
  });
  const keys = profile.error
    ? profile
    : await supabase.from('account_keys').insert({
        user_id: userId,
        wrapped_secret_key: stored.wrappedSecretKey,
        recovery_wrapped_secret_key: stored.recoveryWrappedSecretKey,
        recovery_verifier: stored.recoveryVerifier,
        kdf: stored.kdf,
      });
  if (keys.error) {
    await supabase.auth.admin.deleteUser(userId);
    fail(`Saving keys failed, user removed again: ${keys.error.message}`);
  }

  const sheet = `MemoryKeep — prístup pre ${name}
  ================================================

  Adresa:               https://app.memorykeep.eu
  Používateľské meno:   ${username}
  Heslo:                ${password}

  Záchranný kód (ak zabudnete heslo):
      ${recoveryCode}

  Heslo nikomu neposielajte. Záchranný kód odložte na bezpečné miesto:
  bez hesla aj bez neho sa k šifrovaným spomienkam nedá dostať.
  `;
  const dir = join(ROOT, 'secrets', 'members');
  mkdirSync(dir, { recursive: true });
  const file = join(dir, `${username}.txt`);
  writeFileSync(file, sheet, { mode: 0o600 });
  console.log(`\n${sheet}\n✔ Created ${username} (${userId}). Sheet saved to ${file}`);
}

main().catch((e: unknown) => fail(e instanceof Error ? e.message : String(e)));
