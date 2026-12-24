import { Platform } from 'react-native';
import { create } from 'zustand';

import { getAccountKeys, refreshProfiles, useAuth } from '../auth/session';
import { supabase } from '../auth/supabase';
import { getSyncContext } from '../repos';
import { createSyncEngine, type SyncEngine } from './engine';
import { SessionEndedError } from './remote';
import { withTimeout } from './steps';
import { createSupabaseRemote } from './supabaseRemote';

export type SyncState = 'off' | 'idle' | 'syncing' | 'offline' | 'error';

interface SyncStatus {
  state: SyncState;
  lastSyncAt: string | null;
  /** Files not uploaded yet (retried on the next round). */
  pendingUploads: number;
  /** First problem of the last round, for the details popup (kept while the next round runs). */
  problem: string | null;
  /** How many problems the last round had. */
  problems: number;
  /** The server no longer accepts this sign-in: the user must sign in again. */
  sessionEnded: boolean;
  /** This device has changes or files that aren't on the server yet (closing the app would delay them). */
  unsent: boolean;
  /** What the current round is doing ("Šifrujem a nahrávam fotky"), with progress when known. */
  step: { text: string; done?: number; total?: number } | null;
}

export const useSync = create<SyncStatus>(() => ({
  state: 'off',
  lastSyncAt: null,
  pendingUploads: 0,
  problem: null,
  problems: 0,
  sessionEnded: false,
  unsent: false,
  step: null,
}));

const EVERY_MS = 60_000;
const AFTER_CHANGE_MS = 4_000;

let engine: SyncEngine | null = null;
let timer: ReturnType<typeof setInterval> | null = null;
let debounce: ReturnType<typeof setTimeout> | null = null;
let stopListening: (() => void) | null = null;
let running: Promise<void> | null = null;
let again = false;
/** A local change happened since the current round started. */
let changedSinceStart = false;

const online = () => Platform.OS !== 'web' || typeof navigator === 'undefined' || navigator.onLine !== false;

async function round(): Promise<void> {
  if (!engine) return;
  if (!online()) {
    useSync.setState({ state: 'offline' });
    return;
  }
  useSync.setState({ state: 'syncing', step: { text: 'Načítavam členov' } });
  changedSinceStart = false;
  try {
    await withTimeout(refreshProfiles(), 30_000, 'načítanie členov');
    const report = await engine.syncOnce();
    if (report.errors.length) console.warn('[sync]', report.errors);
    const failedPushes = report.errors.some((e) => e.startsWith('push ') || e.startsWith('trip '));
    useSync.setState({
      state: report.errors.length ? 'error' : 'idle',
      lastSyncAt: new Date().toISOString(),
      pendingUploads: report.pendingUploads,
      problem: report.errors[0] ?? null,
      problems: report.errors.length,
      sessionEnded: false,
      unsent: changedSinceStart || report.pendingUploads > 0 || failedPushes,
      step: null,
    });
    if (report.pulled) void engine.prefetchThumbs().catch(() => {});
  } catch (e) {
    console.warn('[sync] round failed', e);
    useSync.setState({
      state: online() ? 'error' : 'offline',
      problem: e instanceof Error ? e.message : String(e),
      problems: 1,
      sessionEnded: e instanceof SessionEndedError,
      step: null,
    });
  }
}

/** Run a sync round now (or right after the one in progress). */
export function syncNow(): Promise<void> {
  if (running) {
    again = true;
    return running;
  }
  running = round().finally(() => {
    running = null;
    if (again) {
      again = false;
      void syncNow();
    }
  });
  return running;
}

/** Start syncing for the signed-in account. Safe to call twice. */
export function startSync(): void {
  if (engine || !supabase) return;
  const keys = getAccountKeys();
  const account = useAuth.getState().account;
  if (!keys || !account) return;
  const ctx = getSyncContext();
  engine = createSyncEngine({
    db: ctx.db,
    files: ctx.localFiles,
    events: ctx.events,
    remote: createSupabaseRemote(supabase, account.userId),
    me: { id: account.userId, keys },
    profiles: () => useAuth.getState().profiles.map((p) => ({ userId: p.userId, publicKey: p.publicKey })),
    newId: ctx.newId,
    clock: ctx.clock,
    log: (m, e) => console.warn('[sync]', m, e ?? ''),
    onStep: (text, done, total) => useSync.setState({ step: { text, done, total } }),
  });
  const e = engine;
  ctx.setFetcher((key) => e.downloadFile(key));

  // Local edits sync a few seconds later (not the sync's own writes).
  const unsub = ctx.events.subscribe(() => {
    if (e.isApplying()) return;
    changedSinceStart = true;
    if (!useSync.getState().unsent) useSync.setState({ unsent: true });
    if (debounce) clearTimeout(debounce);
    debounce = setTimeout(() => void syncNow(), AFTER_CHANGE_MS);
  });
  timer = setInterval(() => void syncNow(), EVERY_MS);
  const wake = () => void syncNow();
  if (Platform.OS === 'web' && typeof window !== 'undefined') {
    window.addEventListener('online', wake);
    window.addEventListener('focus', wake);
  }
  stopListening = () => {
    unsub();
    if (Platform.OS === 'web' && typeof window !== 'undefined') {
      window.removeEventListener('online', wake);
      window.removeEventListener('focus', wake);
    }
  };
  // Until the first round is done we don't know whether an earlier session left work behind.
  useSync.setState({ unsent: true });
  void syncNow();
}

export function stopSync(): void {
  if (!engine) return; // never started (e.g. at startup before sign-in)
  if (timer) clearInterval(timer);
  if (debounce) clearTimeout(debounce);
  stopListening?.();
  timer = debounce = null;
  stopListening = null;
  engine = null;
  getSyncContext().setFetcher(null);
  useSync.setState({ state: 'off', pendingUploads: 0, problem: null, problems: 0, sessionEnded: false, unsent: false, step: null });
}
