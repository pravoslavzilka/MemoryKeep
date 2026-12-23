// Native file store: files live under the app's document directory at {storageKey}.
import { File, Paths } from 'expo-file-system';

import type { FileStore } from './types';

function fileFor(key: string): File {
  return new File(Paths.document, key);
}

export const fileStore: FileStore = {
  async put(key, source) {
    const target = fileFor(key);
    const dir = target.parentDirectory;
    if (!dir.exists) dir.create({ intermediates: true, idempotent: true });
    if (target.exists) target.delete();
    if (source instanceof Blob) {
      target.create();
      target.write(new Uint8Array(await source.arrayBuffer()));
    } else {
      await new File(source.uri).copy(target);
    }
    return { bytes: target.size };
  },

  async get(key) {
    const file = fileFor(key);
    return file.exists ? file : null;
  },

  async getUrl(key) {
    const file = fileFor(key);
    return file.exists ? file.uri : null;
  },

  async delete(key) {
    const file = fileFor(key);
    if (file.exists) file.delete();
    const dir = file.parentDirectory;
    if (dir.exists && dir.list().length === 0) dir.delete();
  },
};
