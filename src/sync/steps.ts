/** A step of a sync round that takes too long fails with this, naming the step. */
export class StepTimeoutError extends Error {}

/** `p`, or an error after `ms` (a hang becomes a readable error instead of waiting forever). */
export function withTimeout<T>(p: Promise<T>, ms: number, step: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const limit = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new StepTimeoutError(`${step}: bez odpovede ${Math.round(ms / 1000)} s`)), ms);
  });
  return Promise.race([p, limit]).finally(() => clearTimeout(timer));
}

/**
 * The bytes of a stored file. Safari sometimes never finishes `blob.arrayBuffer()` for a blob
 * read back from IndexedDB, so two other ways are tried before giving up.
 */
export async function readBlobBytes(blob: Blob, ms = 20_000): Promise<Uint8Array> {
  const ways: [string, () => Promise<ArrayBuffer>][] = [
    ['arrayBuffer', () => blob.arrayBuffer()],
    [
      'FileReader',
      () =>
        new Promise<ArrayBuffer>((resolve, reject) => {
          const r = new FileReader();
          r.onload = () => resolve(r.result as ArrayBuffer);
          r.onerror = () => reject(r.error ?? new Error('FileReader failed'));
          r.readAsArrayBuffer(blob);
        }),
    ],
    [
      'objectURL',
      async () => {
        const url = URL.createObjectURL(blob);
        try {
          return await (await fetch(url)).arrayBuffer();
        } finally {
          URL.revokeObjectURL(url);
        }
      },
    ],
  ];
  const failures: string[] = [];
  for (const [name, read] of ways) {
    if (name !== 'arrayBuffer' && typeof FileReader === 'undefined' && typeof URL.createObjectURL !== 'function') break;
    try {
      return new Uint8Array(await withTimeout(read(), ms, `čítanie súboru (${name})`));
    } catch (e) {
      failures.push(e instanceof Error ? e.message : String(e));
    }
  }
  throw new Error(`súbor sa nedá prečítať z prehliadača: ${failures.join('; ')}`);
}
