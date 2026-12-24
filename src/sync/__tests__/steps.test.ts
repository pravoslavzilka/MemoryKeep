import { describe, expect, it } from 'vitest';

import { readBlobBytes, StepTimeoutError, withTimeout } from '../steps';

describe('sync steps', () => {
  it('turns a hang into an error naming the step', async () => {
    await expect(withTimeout(new Promise(() => {}), 20, 'odkaz na nahranie')).rejects.toBeInstanceOf(StepTimeoutError);
    await expect(withTimeout(Promise.resolve(7), 20, 'x')).resolves.toBe(7);
  });

  it('reads a blob another way when arrayBuffer() never finishes (Safari)', async () => {
    const blob = new Blob([new Uint8Array([1, 2, 3])]);
    Object.defineProperty(blob, 'arrayBuffer', { value: () => new Promise(() => {}) });
    expect([...(await readBlobBytes(blob, 30))]).toEqual([1, 2, 3]);
  });
});
