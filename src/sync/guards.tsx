import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import { useEffect } from 'react';
import { Platform } from 'react-native';
import { create } from 'zustand';

import { useImport } from '@/media/importQueue';

import { useSync } from './runtime';

const TAG = 'memorykeep-upload';

/** Photos are being imported, or this device has changes not on the server yet. */
export function useUnsentWork(): boolean {
  const unsent = useSync((s) => s.state !== 'off' && s.unsent);
  const importing = useImport((s) => s.phase === 'analyzing' || s.phase === 'importing');
  return unsent || importing;
}

/** "Keep the screen on until everything is sent" (switched off by itself when done). */
export const useKeepScreenOn = create<{ on: boolean }>(() => ({ on: false }));
export const setKeepScreenOn = (on: boolean) => useKeepScreenOn.setState({ on });

/**
 * Mounted once while signed in:
 * - asks before the page is closed or reloaded while something isn't sent yet (web);
 * - keeps the screen from dimming while "keep the screen on" is chosen and work remains.
 */
export function SyncGuards() {
  const busy = useUnsentWork();
  const keepOn = useKeepScreenOn((s) => s.on);

  useEffect(() => {
    if (Platform.OS !== 'web' || !busy) return;
    const ask = (e: BeforeUnloadEvent) => {
      // Browsers show their own "Leave site?" text; a custom message isn't displayed.
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', ask);
    return () => window.removeEventListener('beforeunload', ask);
  }, [busy]);

  // Done: let the screen dim again and switch the option off.
  useEffect(() => {
    if (keepOn && !busy) setKeepScreenOn(false);
  }, [keepOn, busy]);

  useEffect(() => {
    if (!keepOn || !busy) return;
    let active = false;
    let stopped = false;
    const acquire = () => {
      if (Platform.OS === 'web' && document.visibilityState !== 'visible') return;
      activateKeepAwakeAsync(TAG).then(
        () => {
          active = true;
          if (stopped) void deactivateKeepAwake(TAG).catch(() => {}); // finished while asking
        },
        () => {}, // not supported or refused (e.g. battery saver): the screen may still dim
      );
    };
    acquire();
    // Browsers drop the lock when the tab is hidden; take it again when it's back.
    const onVisible = () => {
      if (document.visibilityState === 'visible') acquire();
    };
    if (Platform.OS === 'web') document.addEventListener('visibilitychange', onVisible);
    return () => {
      stopped = true;
      if (Platform.OS === 'web') document.removeEventListener('visibilitychange', onVisible);
      if (active) void deactivateKeepAwake(TAG).catch(() => {});
    };
  }, [keepOn, busy]);

  return null;
}
