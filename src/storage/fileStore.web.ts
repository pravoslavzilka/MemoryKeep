// Web file store: blobs in IndexedDB keyed by storageKey.
import type { FileStore } from './types';

const DB_NAME = 'memorykeep-files';
const STORE = 'files';

let dbPromise: Promise<IDBDatabase> | null = null;

function openDb(): Promise<IDBDatabase> {
  dbPromise ??= new Promise((resolve, reject) => {
    // Ask the browser not to evict our data under storage pressure (best effort).
    void navigator.storage?.persist?.();
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('IndexedDB open failed'));
  });
  return dbPromise;
}

async function tx<T>(mode: IDBTransactionMode, run: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const t = db.transaction(STORE, mode);
    const req = run(t.objectStore(STORE));
    t.oncomplete = () => resolve(req.result);
    t.onerror = () => reject(t.error ?? req.error ?? new Error('IndexedDB transaction failed'));
    t.onabort = () => reject(t.error ?? new Error('IndexedDB transaction aborted'));
  });
}

// Object URLs are cached so a grid of thumbnails doesn't re-read IndexedDB on every render.
const urlCache = new Map<string, string>();

export const fileStore: FileStore = {
  async put(key, source) {
    const blob = source instanceof Blob ? source : await (await fetch(source.uri)).blob();
    await tx('readwrite', (s) => s.put(blob, key));
    const old = urlCache.get(key);
    if (old) {
      URL.revokeObjectURL(old);
      urlCache.delete(key);
    }
    return { bytes: blob.size };
  },

  async get(key) {
    const value = await tx<unknown>('readonly', (s) => s.get(key));
    return value instanceof Blob ? value : null;
  },

  async getUrl(key) {
    const cached = urlCache.get(key);
    if (cached) return cached;
    const blob = await this.get(key);
    if (!blob) return null;
    const url = URL.createObjectURL(blob);
    urlCache.set(key, url);
    return url;
  },

  async delete(key) {
    await tx('readwrite', (s) => s.delete(key));
    const url = urlCache.get(key);
    if (url) {
      URL.revokeObjectURL(url);
      urlCache.delete(key);
    }
  },
};
