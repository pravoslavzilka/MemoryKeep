import { useAuth } from '@/auth/session';
import { IconButton, type IconName } from '@/components/ui';
import { plural } from '@/domain/format';
import { notify } from '@/lib/confirm';
import { syncNow, useSync, type SyncState } from '@/sync/runtime';
import { colors } from '@/theme';

const ICON: Record<SyncState, IconName> = {
  off: 'cloud-outline',
  idle: 'cloud-done-outline',
  syncing: 'sync-outline',
  offline: 'cloud-offline-outline',
  error: 'cloud-outline',
};

const LABEL: Record<SyncState, string> = {
  off: 'Synchronizácia je vypnutá',
  idle: 'Všetko je synchronizované',
  syncing: 'Synchronizujem…',
  offline: 'Ste offline — zmeny sa odošlú po pripojení',
  error: 'Synchronizácia sa nepodarila',
};

const time = (iso: string) => new Date(iso).toLocaleTimeString('sk-SK', { hour: '2-digit', minute: '2-digit' });

/** Cloud icon: sync state at a glance; tap for details and to sync now. Hidden when sign-in is off. */
export function SyncBadge({ background }: { background?: string }) {
  const signedIn = useAuth((s) => s.status === 'unlocked');
  const { state, lastSyncAt, pendingUploads, problem } = useSync();
  if (!signedIn) return null;
  const onPress = () => {
    const lines = [
      LABEL[state],
      lastSyncAt ? `Naposledy: ${time(lastSyncAt)}` : null,
      pendingUploads ? `Čaká na odoslanie: ${plural(pendingUploads, 'photo')}` : null,
      state === 'error' && problem ? `Podrobnosti: ${problem}` : null,
      'Fotky aj poznámky sa pred odoslaním šifrujú v tomto zariadení.',
    ];
    notify('Synchronizácia', lines.filter(Boolean).join('\n'));
    void syncNow();
  };
  return (
    <IconButton
      icon={ICON[state]}
      label={LABEL[state]}
      onPress={onPress}
      background={background}
      color={state === 'error' ? colors.danger : state === 'offline' ? colors.muted : colors.text}
    />
  );
}
