import { concat, DecryptError, FORMAT_V1, getSodium } from './sodium';

/**
 * Symmetric encryption of small things (records, wrapped keys) with XChaCha20-Poly1305.
 * Blob: [version 1][nonce 24][ciphertext + tag 16].
 *
 * `context` is authenticated but not encrypted (AAD): it ties the blob to where it belongs,
 * e.g. `trip/<tripId>/media/<mediaId>`, so a server can't swap blobs between records.
 */
export async function seal(key: Uint8Array, plaintext: Uint8Array | string, context: string): Promise<Uint8Array> {
  const s = await getSodium();
  const nonce = s.randombytes_buf(s.crypto_aead_xchacha20poly1305_ietf_NPUBBYTES);
  const ct = s.crypto_aead_xchacha20poly1305_ietf_encrypt(plaintext, context, null, nonce, key);
  return concat(Uint8Array.of(FORMAT_V1), nonce, ct);
}

export async function open(key: Uint8Array, blob: Uint8Array, context: string): Promise<Uint8Array> {
  const s = await getSodium();
  const n = s.crypto_aead_xchacha20poly1305_ietf_NPUBBYTES;
  if (blob.length < 1 + n + s.crypto_aead_xchacha20poly1305_ietf_ABYTES || blob[0] !== FORMAT_V1) throw new DecryptError(context);
  try {
    return s.crypto_aead_xchacha20poly1305_ietf_decrypt(null, blob.subarray(1 + n), context, blob.subarray(1, 1 + n), key);
  } catch {
    throw new DecryptError(context);
  }
}

/** JSON helpers on top of seal/open. */
export async function sealJson(key: Uint8Array, value: unknown, context: string): Promise<Uint8Array> {
  return seal(key, JSON.stringify(value), context);
}

export async function openJson<T>(key: Uint8Array, blob: Uint8Array, context: string): Promise<T> {
  return JSON.parse(new TextDecoder().decode(await open(key, blob, context))) as T;
}

/** A new random 32-byte symmetric key (trip key, file key). */
export async function newKey(): Promise<Uint8Array> {
  const s = await getSodium();
  return s.crypto_aead_xchacha20poly1305_ietf_keygen();
}

/**
 * Seal a key to a person's public key (X25519 sealed box): used to give each trip member the trip key.
 * Only the holder of the matching secret key can open it; the sender stays anonymous.
 * Blob: [version 1][sealed box].
 */
export async function sealToPublicKey(publicKey: Uint8Array, secret: Uint8Array): Promise<Uint8Array> {
  const s = await getSodium();
  return concat(Uint8Array.of(FORMAT_V1), s.crypto_box_seal(secret, publicKey));
}

export async function openSealed(publicKey: Uint8Array, secretKey: Uint8Array, blob: Uint8Array): Promise<Uint8Array> {
  const s = await getSodium();
  if (blob[0] !== FORMAT_V1) throw new DecryptError('sealed key');
  try {
    return s.crypto_box_seal_open(blob.subarray(1), publicKey, secretKey);
  } catch {
    throw new DecryptError('sealed key');
  }
}
