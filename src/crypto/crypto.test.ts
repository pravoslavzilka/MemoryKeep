import { describe, expect, it } from 'vitest';

import {
  createAccountKeys,
  decryptFile,
  DecryptError,
  encryptFile,
  FILE_CHUNK,
  generatePassword,
  generateRecoveryCode,
  isValidUsername,
  newKey,
  normalizeRecoveryCode,
  normalizeUsername,
  open,
  openJson,
  openSealed,
  passwordKeys,
  recoveryKeys,
  rewrapForPassword,
  seal,
  sealJson,
  sealToPublicKey,
  unlockAccount,
} from './index';
import { getSodium } from './sodium';

const bytes = (n: number) => Uint8Array.from({ length: n }, (_, i) => (i * 31 + 7) & 255);

describe('records (seal/open)', () => {
  it('round-trips and checks the context', async () => {
    const key = await newKey();
    const blob = await sealJson(key, { title: 'Dolomity', days: 3 }, 'trip/1');
    expect(blob[0]).toBe(1);
    expect(await openJson(key, blob, 'trip/1')).toEqual({ title: 'Dolomity', days: 3 });
    await expect(open(key, blob, 'trip/2')).rejects.toBeInstanceOf(DecryptError);
    await expect(open(await newKey(), blob, 'trip/1')).rejects.toBeInstanceOf(DecryptError);
  });

  it('rejects tampered, truncated and unknown-version blobs', async () => {
    const key = await newKey();
    const blob = await seal(key, 'ahoj', 'x');
    const bad = blob.slice();
    bad[bad.length - 1]! ^= 1;
    await expect(open(key, bad, 'x')).rejects.toBeInstanceOf(DecryptError);
    await expect(open(key, blob.subarray(0, 20), 'x')).rejects.toBeInstanceOf(DecryptError);
    const v2 = blob.slice();
    v2[0] = 2;
    await expect(open(key, v2, 'x')).rejects.toBeInstanceOf(DecryptError);
  });

  it('uses a fresh nonce every time', async () => {
    const key = await newKey();
    const a = await seal(key, 'same', 'x');
    const b = await seal(key, 'same', 'x');
    expect(Buffer.from(a).equals(Buffer.from(b))).toBe(false);
  });
});

describe('trip keys sealed to members', () => {
  it('only the recipient opens it', async () => {
    const s = await getSodium();
    const anna = s.crypto_box_keypair();
    const bob = s.crypto_box_keypair();
    const tripKey = await newKey();
    const sealed = await sealToPublicKey(anna.publicKey, tripKey);
    expect(await openSealed(anna.publicKey, anna.privateKey, sealed)).toEqual(tripKey);
    await expect(openSealed(bob.publicKey, bob.privateKey, sealed)).rejects.toBeInstanceOf(DecryptError);
  });
});

describe('files', () => {
  it.each([0, 1, FILE_CHUNK - 1, FILE_CHUNK, FILE_CHUNK + 1, 3 * FILE_CHUNK + 123])('round-trips %i bytes', async (n) => {
    const key = await newKey();
    const data = bytes(n);
    const blob = await encryptFile(key, data, 'media/abc');
    expect(blob.length).toBe(1 + 24 + n + 17 * Math.max(1, Math.ceil(n / FILE_CHUNK)));
    expect(await decryptFile(key, blob, 'media/abc')).toEqual(data);
  });

  // libsodium's pull() returns false instead of throwing on a bad chunk: make sure we still fail.
  it('detects a flipped bit in any chunk', async () => {
    const key = await newKey();
    const blob = await encryptFile(key, bytes(2 * FILE_CHUNK + 10), 'm');
    for (const at of [30, 25 + FILE_CHUNK + 20, blob.length - 3]) {
      const bad = blob.slice();
      bad[at]! ^= 1;
      await expect(decryptFile(key, bad, 'm')).rejects.toBeInstanceOf(DecryptError);
    }
  });

  it('detects a cut-off file, extra data, swapped chunks and a wrong context', async () => {
    const key = await newKey();
    const blob = await encryptFile(key, bytes(2 * FILE_CHUNK + 10), 'm');
    const firstTwo = 1 + 24 + 2 * (FILE_CHUNK + 17);
    await expect(decryptFile(key, blob.subarray(0, firstTwo), 'm')).rejects.toThrow(/cut off/);
    const extra = new Uint8Array(blob.length + 40);
    extra.set(blob);
    await expect(decryptFile(key, extra, 'm')).rejects.toBeInstanceOf(DecryptError);
    const C = FILE_CHUNK + 17;
    const swapped = blob.slice();
    swapped.set(blob.subarray(25 + C, 25 + 2 * C), 25);
    swapped.set(blob.subarray(25, 25 + C), 25 + C);
    await expect(decryptFile(key, swapped, 'm')).rejects.toBeInstanceOf(DecryptError);
    await expect(decryptFile(key, blob, 'other')).rejects.toBeInstanceOf(DecryptError);
    await expect(decryptFile(await newKey(), blob, 'm')).rejects.toBeInstanceOf(DecryptError);
  });
});

describe('accounts', () => {
  it('password unlocks, recovery unlocks, wrong ones fail', async () => {
    const recovery = await generateRecoveryCode();
    const made = await createAccountKeys('anna', 'Tajne-Heslo-1', recovery);
    expect(made.authSecret).toMatch(/^mk1\.[A-Za-z0-9_-]{43}$/);
    expect(made.authSecret.length).toBeLessThanOrEqual(72); // Supabase (bcrypt) limit

    const pw = await passwordKeys('anna', 'Tajne-Heslo-1');
    expect(pw.authSecret).toBe(made.authSecret); // same password -> same Supabase password
    const keys = await unlockAccount('anna', pw.kek, made.stored);
    expect(keys.secretKey).toEqual(made.keys.secretKey);

    const wrong = await passwordKeys('anna', 'tajne-heslo-1');
    expect(wrong.authSecret).not.toBe(made.authSecret);
    await expect(unlockAccount('anna', wrong.kek, made.stored)).rejects.toBeInstanceOf(DecryptError);

    // Same password for another user gives different keys (per-user salt).
    expect((await passwordKeys('bob', 'Tajne-Heslo-1')).authSecret).not.toBe(made.authSecret);

    // Recovery code: typed sloppily still works.
    const sloppy = recovery.toLowerCase().replace(/-/g, ' ').replace(/0/g, 'o');
    const rc = await recoveryKeys('anna', sloppy);
    expect(rc.verifier).toBe(made.stored.recoveryVerifier);
    expect((await unlockAccount('anna', rc.kek, made.stored, 'recovery')).secretKey).toEqual(made.keys.secretKey);
    // The recovery copy is not openable with the password key, and vice versa.
    await expect(unlockAccount('anna', pw.kek, made.stored, 'recovery')).rejects.toBeInstanceOf(DecryptError);
  });

  it('a new password keeps the same key pair', async () => {
    const made = await createAccountKeys('cyril', 'stare', await generateRecoveryCode());
    const next = await rewrapForPassword('cyril', made.keys, 'nove-heslo');
    const pw = await passwordKeys('cyril', 'nove-heslo');
    expect(pw.authSecret).toBe(next.authSecret);
    const keys = await unlockAccount('cyril', pw.kek, { ...made.stored, wrappedSecretKey: next.wrappedSecretKey });
    expect(keys.publicKey).toEqual(made.keys.publicKey);
  });

  it('rejects a secret key that does not match the public key', async () => {
    const a = await createAccountKeys('anna', 'x', await generateRecoveryCode());
    const b = await createAccountKeys('anna', 'x', await generateRecoveryCode());
    const pw = await passwordKeys('anna', 'x');
    await expect(unlockAccount('anna', pw.kek, { ...a.stored, publicKey: b.stored.publicKey })).rejects.toThrow(/mismatch/);
  });
});

describe('codes and usernames', () => {
  it('generates readable codes', async () => {
    expect(await generatePassword()).toMatch(/^([0-9A-HJKMNP-TV-Z]{4}-){3}[0-9A-HJKMNP-TV-Z]{4}$/);
    expect((await generateRecoveryCode()).split('-')).toHaveLength(8);
    expect(normalizeRecoveryCode(' ab1o-il ')).toBe('AB1011');
  });

  it('normalizes usernames', () => {
    expect(normalizeUsername('  Anna ')).toBe('anna');
    expect(isValidUsername('anna')).toBe(true);
    expect(isValidUsername('anna.novak-2')).toBe(true);
    expect(isValidUsername('a')).toBe(false);
    expect(isValidUsername('anna novak')).toBe(false);
    expect(isValidUsername('ánna')).toBe(false);
  });
});
