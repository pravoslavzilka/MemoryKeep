import { create } from 'zustand';

import { DecryptError, getSodium, isValidUsername, normalizeUsername, passwordKeys, unlockAccount, type AccountKeys } from '@/crypto';

import { forgetRemembered, loadRemembered, saveRemembered } from './deviceKey';
import type { Account } from './deviceKey.types';
import { accountEmail, supabase } from './supabase';

export type { Account };

export type AuthStatus =
  /** Supabase isn't configured (local development without .env.local): the app runs local-only. */
  | 'off'
  /** A production build without Supabase settings: refuse to open rather than run unprotected. */
  | 'misconfigured'
  | 'checking'
  | 'locked'
  | 'unlocked';

/** A member account as everyone sees it (from `profiles`). */
export interface Profile {
  userId: string;
  username: string;
  displayName: string;
  isAdmin: boolean;
  publicKey: string;
}

interface AuthState {
  status: AuthStatus;
  account: Account | null;
  /** All member accounts, me included. */
  profiles: Profile[];
}

export const useAuth = create<AuthState>(() => ({ status: 'checking', account: null, profiles: [] }));

const PROFILES_CACHE = 'mk.profiles';

/** Everyone's public profile. Cached so a remembered session also works offline. */
async function loadProfiles(me: Account): Promise<Profile[]> {
  const res = await supabase?.from('profiles').select('user_id, username, display_name, is_admin, public_key');
  if (res && !res.error && res.data) {
    const list: Profile[] = res.data.map((r) => ({
      userId: r.user_id as string,
      username: r.username as string,
      displayName: r.display_name as string,
      isAdmin: r.is_admin as boolean,
      publicKey: r.public_key as string,
    }));
    if (typeof localStorage !== 'undefined') localStorage.setItem(PROFILES_CACHE, JSON.stringify(list));
    return list;
  }
  try {
    const cached = typeof localStorage !== 'undefined' ? localStorage.getItem(PROFILES_CACHE) : null;
    if (cached) return JSON.parse(cached) as Profile[];
  } catch {
    // fall through
  }
  return [{ ...me }];
}

/** Re-read the member list (new accounts appear without signing in again). Updates the store only on change. */
export async function refreshProfiles(): Promise<void> {
  const { account, profiles } = useAuth.getState();
  if (!account) return;
  const next = await loadProfiles(account);
  if (JSON.stringify(next) !== JSON.stringify(profiles)) useAuth.setState({ profiles: next });
}

/**
 * The acting account for the repositories (who adds things, who may remove them).
 * null = sign-in is off (local development): nothing is restricted.
 */
export function getActor(): { id: string; isAdmin: boolean; isAccount(id: string): boolean } | null {
  const { status, account, profiles } = useAuth.getState();
  if (status !== 'unlocked' || !account) return null;
  const ids = new Set(profiles.map((p) => p.userId));
  ids.add(account.userId);
  return { id: account.userId, isAdmin: account.isAdmin, isAccount: (id) => ids.has(id) };
}

/**
 * The unlocked account keys. Kept outside the store on purpose (no devtools, no re-render copies).
 * E2E: trip keys are opened with these; they are wiped on sign out.
 */
let keys: AccountKeys | null = null;
export const getAccountKeys = (): AccountKeys | null => keys;

export type AuthErrorCode = 'bad-credentials' | 'network' | 'not-set-up' | 'keys' | 'server';

export class AuthError extends Error {
  constructor(
    readonly code: AuthErrorCode,
    detail?: string,
  ) {
    super(detail ?? code);
    this.name = 'AuthError';
  }
}

async function setUnlocked(account: Account, k: AccountKeys) {
  keys = k;
  const profiles = await loadProfiles(account);
  useAuth.setState({ status: 'unlocked', account, profiles });
}

async function lock() {
  const s = await getSodium();
  if (keys) s.memzero(keys.secretKey);
  keys = null;
  useAuth.setState({ status: 'locked', account: null, profiles: [] });
}

/** At start: reopen a remembered session, otherwise show the login screen. */
export async function restoreSession(): Promise<void> {
  if (!supabase) {
    useAuth.setState({ status: __DEV__ ? 'off' : 'misconfigured' });
    return;
  }
  const remembered = await loadRemembered();
  const { data } = await supabase.auth.getSession();
  const user = data.session?.user;
  if (remembered && user && user.id === remembered.account.userId) {
    const s = await getSodium();
    const publicKey = s.from_base64(remembered.account.publicKey, s.base64_variants.URLSAFE_NO_PADDING);
    if (s.memcmp(s.crypto_scalarmult_base(remembered.secretKey), publicKey)) {
      await setUnlocked(remembered.account, { publicKey, secretKey: remembered.secretKey });
      return;
    }
  }
  // Half a session (e.g. not remembered, or the server session expired): start clean.
  await forgetRemembered();
  if (user) await supabase.auth.signOut({ scope: 'local' });
  await lock();
}

/** Sign in and unlock. Throws AuthError. */
export async function signIn(usernameTyped: string, password: string, remember: boolean): Promise<void> {
  if (!supabase) throw new AuthError('server', 'Supabase is not configured');
  const username = normalizeUsername(usernameTyped);
  if (!isValidUsername(username) || !password) throw new AuthError('bad-credentials');

  const pw = await passwordKeys(username, password);
  const { data, error } = await supabase.auth.signInWithPassword({ email: accountEmail(username), password: pw.authSecret });
  if (error || !data.user) {
    if (error?.code === 'invalid_credentials' || error?.status === 400) throw new AuthError('bad-credentials');
    if (error?.name === 'AuthRetryableFetchError' || error?.status === 0) throw new AuthError('network', error.message);
    throw new AuthError('server', error?.message);
  }
  const userId = data.user.id;
  try {
    const [profile, stored] = await Promise.all([
      supabase.from('profiles').select('username, display_name, public_key, is_admin').eq('user_id', userId).maybeSingle(),
      supabase.from('account_keys').select('wrapped_secret_key, recovery_wrapped_secret_key').eq('user_id', userId).maybeSingle(),
    ]);
    if (profile.error || stored.error) throw new AuthError('server', (profile.error ?? stored.error)?.message);
    if (!profile.data || !stored.data) throw new AuthError('not-set-up');

    const k = await unlockAccount(username, pw.kek, {
      publicKey: profile.data.public_key as string,
      wrappedSecretKey: stored.data.wrapped_secret_key as string,
      recoveryWrappedSecretKey: stored.data.recovery_wrapped_secret_key as string,
    });
    const account: Account = {
      userId,
      username,
      displayName: profile.data.display_name as string,
      isAdmin: profile.data.is_admin as boolean,
      publicKey: profile.data.public_key as string,
    };
    if (remember) await saveRemembered(account, k.secretKey);
    else await forgetRemembered();
    await setUnlocked(account, k);
  } catch (e) {
    await supabase.auth.signOut({ scope: 'local' });
    if (e instanceof AuthError) throw e;
    if (e instanceof DecryptError) throw new AuthError('keys', e.message);
    throw new AuthError('server', e instanceof Error ? e.message : String(e));
  }
}

/** Sign out on this device: forget the keys and the session. */
export async function signOut(): Promise<void> {
  // SYNC: once trips are synced, sign out must also wipe the local database and cached files.
  // Not yet: today the local database is the only copy of the data.
  await forgetRemembered();
  if (typeof localStorage !== 'undefined') localStorage.removeItem(PROFILES_CACHE);
  await supabase?.auth.signOut({ scope: 'local' });
  await lock();
}

/** Keep the store honest if Supabase drops the session (e.g. refresh token revoked by the admin). */
supabase?.auth.onAuthStateChange((event) => {
  if (event === 'SIGNED_OUT' && useAuth.getState().status === 'unlocked') {
    void forgetRemembered().then(lock);
  }
});
