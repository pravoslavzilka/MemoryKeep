import { concat, DecryptError, FORMAT_V1, getSodium } from './sodium';

/** Plaintext bytes per encrypted chunk. Each chunk adds 17 bytes. */
export const FILE_CHUNK = 1024 * 1024;

/**
 * File encryption with libsodium secretstream (XChaCha20-Poly1305), chunk by chunk, so big videos
 * can later be streamed. Every file has its own random key (see newKey), itself sealed with the trip key.
 * Blob: [version 1][stream header 24][chunk 1]...[chunk n]; the last chunk carries the FINAL tag,
 * so a cut-off file is detected. `context` (e.g. the storageKey) is authenticated with every chunk.
 */
export async function encryptFile(key: Uint8Array, data: Uint8Array, context: string): Promise<Uint8Array> {
  const s = await getSodium();
  const { state, header } = s.crypto_secretstream_xchacha20poly1305_init_push(key);
  const parts: Uint8Array[] = [Uint8Array.of(FORMAT_V1), header];
  let o = 0;
  do {
    const end = Math.min(o + FILE_CHUNK, data.length);
    const last = end === data.length;
    const tag = last ? s.crypto_secretstream_xchacha20poly1305_TAG_FINAL : s.crypto_secretstream_xchacha20poly1305_TAG_MESSAGE;
    parts.push(s.crypto_secretstream_xchacha20poly1305_push(state, data.subarray(o, end), context, tag));
    o = end;
  } while (o < data.length);
  return concat(...parts);
}

export async function decryptFile(key: Uint8Array, blob: Uint8Array, context: string): Promise<Uint8Array> {
  const s = await getSodium();
  const H = s.crypto_secretstream_xchacha20poly1305_HEADERBYTES;
  const A = s.crypto_secretstream_xchacha20poly1305_ABYTES;
  if (blob.length < 1 + H + A || blob[0] !== FORMAT_V1) throw new DecryptError(`file ${context}`);
  let state;
  try {
    state = s.crypto_secretstream_xchacha20poly1305_init_pull(blob.subarray(1, 1 + H), key);
  } catch {
    throw new DecryptError(`file ${context}`);
  }
  const parts: Uint8Array[] = [];
  let o = 1 + H;
  let final = false;
  while (o < blob.length) {
    if (final) throw new DecryptError(`file ${context} (data after the end)`);
    const end = Math.min(o + FILE_CHUNK + A, blob.length);
    // NB: libsodium returns `false` (it does not throw) for a forged or damaged chunk.
    let r: { message: Uint8Array; tag: number } | false;
    try {
      r = s.crypto_secretstream_xchacha20poly1305_pull(state, blob.subarray(o, end), context);
    } catch {
      r = false;
    }
    if (!r) throw new DecryptError(`file ${context}`);
    parts.push(r.message);
    final = r.tag === s.crypto_secretstream_xchacha20poly1305_TAG_FINAL;
    o = end;
  }
  if (!final) throw new DecryptError(`file ${context} (cut off)`);
  return concat(...parts);
}
