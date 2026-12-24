import type { Account, StoredDeviceAccount } from './deviceKey.types';

/**
 * "Remember me on this device" (web).
 *
 * The account secret key is kept encrypted with a device key: a WebCrypto AES-GCM key created as
 * NON-EXTRACTABLE and stored in IndexedDB. Scripts on the page can use it but nobody can read its bytes,
 * so copying the browser's storage to another computer gives nothing usable.
 * Signing out deletes both.
 */

const DB = 'memorykeep-device';
const STORE = 'keys';
const ITEM = 'mk.account';

function idb<T>(mode: IDBTransactionMode, run: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onerror = () => reject(req.error);
    req.onsuccess = () => {
      const tx = req.result.transaction(STORE, mode);
      const r = run(tx.objectStore(STORE));
      r.onsuccess = () => resolve(r.result);
      r.onerror = () => reject(r.error);
      tx.oncomplete = () => req.result.close();
    };
  });
}

const b64 = (b: Uint8Array) => btoa(String.fromCharCode(...b));
const unb64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

export async function saveRemembered(account: Account, secretKey: Uint8Array): Promise<void> {
  const key = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(
    await crypto.subtle.encrypt(
      { name: 'AES-GCM', iv, additionalData: new TextEncoder().encode(account.userId) },
      key,
      new Uint8Array(secretKey),
    ),
  );
  await idb('readwrite', (s) => s.put(key, 'device'));
  const stored: StoredDeviceAccount = { account, iv: b64(iv), blob: b64(ct) };
  localStorage.setItem(ITEM, JSON.stringify(stored));
}

export async function loadRemembered(): Promise<{ account: Account; secretKey: Uint8Array } | null> {
  const raw = localStorage.getItem(ITEM);
  if (!raw) return null;
  try {
    const stored = JSON.parse(raw) as StoredDeviceAccount;
    const key = await idb<CryptoKey | undefined>('readonly', (s) => s.get('device') as IDBRequest<CryptoKey | undefined>);
    if (!key) return null;
    const secretKey = new Uint8Array(
      await crypto.subtle.decrypt(
        { name: 'AES-GCM', iv: unb64(stored.iv), additionalData: new TextEncoder().encode(stored.account.userId) },
        key,
        unb64(stored.blob),
      ),
    );
    return { account: stored.account, secretKey };
  } catch {
    return null;
  }
}

export async function forgetRemembered(): Promise<void> {
  localStorage.removeItem(ITEM);
  try {
    await idb('readwrite', (s) => s.delete('device'));
  } catch {
    // Nothing stored.
  }
}
