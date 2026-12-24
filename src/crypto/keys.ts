import { open, seal } from './box';
import { normalizeRecoveryCode } from './codes';
import { DecryptError, fromB64, getSodium, toB64 } from './sodium';

/**
 * Account keys.
 *
 * One password both signs in and unlocks. Argon2id turns (username, password) into a master key,
 * which is split in two:
 *  - authSecret: used as the Supabase password. The server sees only this, never the real password,
 *    and can't get from it to the other half.
 *  - kek (key-encryption key): never leaves the device; unwraps the account's X25519 secret key,
 *    which is stored on the server only wrapped.
 * The recovery code works the same way with its own wrapped copy of the secret key.
 */

export interface KdfParams {
  alg: 'argon2id13';
  /** Argon2 passes. */
  ops: number;
  /** Argon2 memory in bytes. */
  mem: number;
}

/** 3 passes over 64 MiB: ~0.1 s on a laptop, ~1 s on an older phone browser. */
export const KDF_V1: KdfParams = { alg: 'argon2id13', ops: 3, mem: 64 * 1024 * 1024 };

/** What the server stores per account (all base64url). Only publicKey is readable by other members. */
export interface StoredAccountKeys {
  publicKey: string;
  wrappedSecretKey: string;
  recoveryWrappedSecretKey: string;
  /** Hash of the recovery auth key: lets a recovery request prove it knows the code. */
  recoveryVerifier: string;
  kdf: KdfParams;
}

export interface AccountKeys {
  publicKey: Uint8Array;
  secretKey: Uint8Array;
}

type Purpose = 'password' | 'recovery';

/** Usernames are lowercase ASCII so the derived salt never depends on how they're typed. */
export function normalizeUsername(username: string): string {
  return username.trim().toLowerCase();
}

export function isValidUsername(username: string): boolean {
  return /^[a-z0-9][a-z0-9._-]{1,31}$/.test(username);
}

const secretContext = (username: string, purpose: Purpose) =>
  purpose === 'password' ? `account/${username}/secret-key` : `account/${username}/secret-key/recovery`;

async function stretch(username: string, secret: string, purpose: Purpose, kdf: KdfParams) {
  if (kdf.alg !== 'argon2id13') throw new Error(`Unknown KDF ${kdf.alg}`);
  const s = await getSodium();
  // Deterministic per-user salt, so signing in needs nothing from the server first.
  const salt = s.crypto_generichash(s.crypto_pwhash_SALTBYTES, `MemoryKeep/v1/${purpose}/${username}`, null);
  const master = s.crypto_pwhash(32, secret, salt, kdf.ops, kdf.mem, s.crypto_pwhash_ALG_ARGON2ID13);
  const auth = s.crypto_kdf_derive_from_key(32, 1, 'MKauth01', master);
  const kek = s.crypto_kdf_derive_from_key(32, 2, 'MKkek_01', master);
  s.memzero(master);
  return { auth, kek };
}

/** Keys from the password. `authSecret` is what goes to Supabase as the password. */
export async function passwordKeys(username: string, password: string, kdf: KdfParams = KDF_V1) {
  const s = await getSodium();
  const { auth, kek } = await stretch(username, password.normalize('NFC'), 'password', kdf);
  return { authSecret: `mk1.${toB64(s, auth)}`, kek };
}

/** Keys from the recovery code. */
export async function recoveryKeys(username: string, code: string, kdf: KdfParams = KDF_V1) {
  const s = await getSodium();
  const { auth, kek } = await stretch(username, normalizeRecoveryCode(code), 'recovery', kdf);
  return { verifier: toB64(s, s.crypto_generichash(32, auth, null)), kek };
}

/** New account: fresh X25519 key pair wrapped under both the password and the recovery code. */
export async function createAccountKeys(username: string, password: string, recoveryCode: string) {
  const s = await getSodium();
  const pair = s.crypto_box_keypair();
  const pw = await passwordKeys(username, password);
  const rc = await recoveryKeys(username, recoveryCode);
  const stored: StoredAccountKeys = {
    publicKey: toB64(s, pair.publicKey),
    wrappedSecretKey: toB64(s, await seal(pw.kek, pair.privateKey, secretContext(username, 'password'))),
    recoveryWrappedSecretKey: toB64(s, await seal(rc.kek, pair.privateKey, secretContext(username, 'recovery'))),
    recoveryVerifier: rc.verifier,
    kdf: KDF_V1,
  };
  return { authSecret: pw.authSecret, stored, keys: { publicKey: pair.publicKey, secretKey: pair.privateKey } };
}

/** Unwrap the secret key and check that it really belongs to the stored public key. */
export async function unlockAccount(
  username: string,
  kek: Uint8Array,
  stored: Pick<StoredAccountKeys, 'publicKey' | 'wrappedSecretKey' | 'recoveryWrappedSecretKey'>,
  purpose: Purpose = 'password',
): Promise<AccountKeys> {
  const s = await getSodium();
  const wrapped = purpose === 'password' ? stored.wrappedSecretKey : stored.recoveryWrappedSecretKey;
  const secretKey = await open(kek, fromB64(s, wrapped), secretContext(username, purpose));
  const publicKey = fromB64(s, stored.publicKey);
  if (!s.memcmp(s.crypto_scalarmult_base(secretKey), publicKey)) throw new DecryptError('account key (public key mismatch)');
  return { publicKey, secretKey };
}

/** After a password change or a recovery: the new Supabase password and the newly wrapped secret key. */
export async function rewrapForPassword(username: string, keys: AccountKeys, newPassword: string) {
  const s = await getSodium();
  const pw = await passwordKeys(username, newPassword);
  return {
    authSecret: pw.authSecret,
    wrappedSecretKey: toB64(s, await seal(pw.kek, keys.secretKey, secretContext(username, 'password'))),
  };
}
