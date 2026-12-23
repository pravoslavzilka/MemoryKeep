/** Bytes to store: a Blob (web, generated variants) or a local file URI (native picker/manipulator output). */
export type FileSource = Blob | { uri: string };

/**
 * Opaque key/value file storage. Keys are storageKeys like `media/{mediaId}/{variant}.{ext}`.
 * E2E: `put` will encrypt with the trip key before writing; `get`/`getUrl` will decrypt.
 * SYNC: `put` will also enqueue an upload to B2; `get` will fall back to download.
 */
export interface FileStore {
  put(key: string, source: FileSource): Promise<{ bytes: number }>;
  get(key: string): Promise<Blob | null>;
  /** A URL an <Image>/<Video> can load, or null if the file is missing. */
  getUrl(key: string): Promise<string | null>;
  delete(key: string): Promise<void>;
}
