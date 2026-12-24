import type { FileStore } from '../storage/types';

/**
 * The app's file store: the device's own files first; a file this device doesn't have yet
 * (a photo another member added) is downloaded, decrypted and kept on first use.
 * SYNC: the downloader is plugged in once sync starts.
 */
export function createSyncedFileStore(local: FileStore) {
  let fetcher: ((key: string) => Promise<Blob | null>) | null = null;
  const inflight = new Map<string, Promise<Blob | null>>();

  function fetchRemote(key: string): Promise<Blob | null> {
    if (!fetcher) return Promise.resolve(null);
    let p = inflight.get(key);
    if (!p) {
      p = fetcher(key)
        .catch((e: unknown) => {
          console.warn('[sync] download failed', key, e);
          return null;
        })
        .finally(() => inflight.delete(key));
      inflight.set(key, p);
    }
    return p;
  }

  const store: FileStore = {
    put: (key, source) => local.put(key, source),
    delete: (key) => local.delete(key),
    async get(key) {
      return (await local.get(key)) ?? (await fetchRemote(key));
    },
    async getUrl(key) {
      const url = await local.getUrl(key);
      if (url) return url;
      return (await fetchRemote(key)) ? local.getUrl(key) : null;
    },
  };

  return {
    store,
    setFetcher(f: ((key: string) => Promise<Blob | null>) | null) {
      fetcher = f;
    },
  };
}
