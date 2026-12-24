import type { FileStore } from './types';

/** In-memory FileStore for tests. */
export function createMemoryFileStore(): FileStore & { keys(): string[] } {
  const files = new Map<string, Blob>();
  return {
    keys: () => [...files.keys()].sort(),
    async put(key, source) {
      if (!(source instanceof Blob)) throw new Error('memory store accepts Blobs only');
      files.set(key, source);
      return { bytes: source.size };
    },
    async get(key) {
      return files.get(key) ?? null;
    },
    async getUrl(key) {
      return files.has(key) ? `memory://${key}` : null;
    },
    async delete(key) {
      files.delete(key);
    },
  };
}
