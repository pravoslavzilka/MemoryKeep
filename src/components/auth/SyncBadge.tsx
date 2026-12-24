import { useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';

import { signOut, useAuth } from '@/auth/session';
import { Button, IconButton, ui, type IconName } from '@/components/ui';

import { KeepScreenOnRow } from './KeepScreenOnRow';
import { plural } from '@/domain/format';
import { useKeepScreenOn, useUnsentWork } from '@/sync/guards';
import { syncNow, useSync, type SyncState } from '@/sync/runtime';
import { colors, fonts } from '@/theme';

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

/** Cloud icon: sync state at a glance; tap for details, "sync now" and "keep the screen on". */
export function SyncBadge({ background }: { background?: string }) {
  const signedIn = useAuth((s) => s.status === 'unlocked');
  const { state, lastSyncAt, pendingUploads, problem, problems, step, sessionEnded } = useSync();
  const busy = useUnsentWork();
  const keepOn = useKeepScreenOn((s) => s.on);
  const [open, setOpen] = useState(false);
  if (!signedIn) return null;

  const label = busy && state !== 'offline' && state !== 'error' ? 'Odosielam zmeny a fotky…' : LABEL[state];
  const icon: IconName = busy && state !== 'offline' && state !== 'error' ? 'cloud-upload-outline' : ICON[state];

  return (
    <>
      <IconButton
        icon={keepOn ? 'sunny-outline' : icon}
        label={label}
        onPress={() => {
          setOpen(true);
          void syncNow();
        }}
        background={background}
        color={state === 'error' ? colors.danger : state === 'offline' ? colors.muted : colors.text}
      />
      <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)}>
        <Pressable style={styles.backdrop} onPress={() => setOpen(false)} accessibilityLabel="Zavrieť">
          <Pressable style={styles.panel} onPress={() => {}}>
            <Text style={styles.title}>Synchronizácia</Text>
            <Text style={styles.state}>{label}</Text>
            {state === 'syncing' && step ? (
              <Text style={ui.muted}>
                Práve: {step.text}
                {step.total ? ` (${Math.min(step.done ?? 0, step.total) + 1} z ${step.total})` : ''}
              </Text>
            ) : null}
            {lastSyncAt ? <Text style={ui.muted}>Naposledy: {time(lastSyncAt)}</Text> : null}
            {pendingUploads ? <Text style={ui.muted}>Čaká na odoslanie: {plural(pendingUploads, 'photo')}</Text> : null}
            {problem ? (
              <Text style={styles.problem} selectable>
                {state === 'error' ? 'Podrobnosti' : 'Minulé kolo'}: {problems > 1 ? `${problems} problémov, prvý: ` : ''}
                {problem}
              </Text>
            ) : null}

            {busy ? (
              <>
                <Text style={styles.warn}>
                  Nechajte aplikáciu otvorenú, kým sa všetko neodošle. Fotky sa šifrujú a nahrávajú priamo z tohto zariadenia.
                </Text>
                <KeepScreenOnRow />
              </>
            ) : (
              <Text style={ui.muted}>Všetko z tohto zariadenia je na serveri. Aplikáciu môžete zavrieť.</Text>
            )}

            <Text style={[ui.muted, { marginTop: 4 }]}>Fotky aj poznámky sa pred odoslaním šifrujú v tomto zariadení.</Text>
            <View style={styles.buttons}>
              {sessionEnded ? (
                <Button
                  title="Prihlásiť sa znova"
                  icon="log-in-outline"
                  variant="primary"
                  small
                  onPress={() => {
                    setOpen(false);
                    // Local trips and photos stay on this device; they upload after signing in.
                    void signOut();
                  }}
                />
              ) : null}
              <Button title="Synchronizovať teraz" icon="sync-outline" onPress={() => void syncNow()} small />
              <Button title="Zavrieť" variant="primary" onPress={() => setOpen(false)} small />
            </View>
          </Pressable>
        </Pressable>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.35)', alignItems: 'center', justifyContent: 'center', padding: 20 },
  panel: { backgroundColor: colors.bg, borderRadius: 16, padding: 20, gap: 8, width: '100%', maxWidth: 420 },
  title: { fontFamily: fonts.serif, fontSize: 22, color: colors.text },
  state: { fontSize: 16, fontWeight: '600', color: colors.text },
  problem: { color: colors.danger },
  warn: { color: colors.text, marginTop: 6 },
  buttons: { flexDirection: 'row', justifyContent: 'flex-end', gap: 8, marginTop: 10, flexWrap: 'wrap' },
});
