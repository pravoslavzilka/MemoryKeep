import type { Account } from './deviceKey.types';

// "Remember me" is web-only for the beta. Native will keep the key in the OS keychain (expo-secure-store).
export async function saveRemembered(_account: Account, _secretKey: Uint8Array): Promise<void> {}
export async function loadRemembered(): Promise<{ account: Account; secretKey: Uint8Array } | null> {
  return null;
}
export async function forgetRemembered(): Promise<void> {}
