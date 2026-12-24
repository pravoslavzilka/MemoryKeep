import _sodium from 'libsodium-wrappers-sumo';

export type Sodium = typeof _sodium;

/** libsodium, ready to use. Loads once (WebAssembly on web). */
export async function getSodium(): Promise<Sodium> {
  // eslint-disable-next-line import/no-named-as-default-member -- `ready` must be awaited on the same object we use.
  await _sodium.ready;
  return _sodium;
}

/** Thrown when data can't be decrypted: wrong key, wrong context (AAD) or tampered/truncated bytes. */
export class DecryptError extends Error {
  constructor(what: string) {
    super(`Cannot decrypt ${what}`);
    this.name = 'DecryptError';
  }
}

/** Format version, the first byte of every blob we produce. Bump it when a format changes. */
export const FORMAT_V1 = 1;

export const toB64 = (s: Sodium, bytes: Uint8Array): string => s.to_base64(bytes, s.base64_variants.URLSAFE_NO_PADDING);
export const fromB64 = (s: Sodium, text: string): Uint8Array => s.from_base64(text, s.base64_variants.URLSAFE_NO_PADDING);

export function concat(...parts: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let o = 0;
  for (const p of parts) {
    out.set(p, o);
    o += p.length;
  }
  return out;
}
