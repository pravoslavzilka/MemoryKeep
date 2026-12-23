import { router } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { plural } from '@/domain/format';
import { useImport } from '@/media/importQueue';
import { colors } from '@/theme';

import { Icon } from '../ui';

/** Small progress line shown on the trip while its import runs. */
export function ImportBanner({ tripId }: { tripId: string }) {
  const { tripId: importing, phase, items } = useImport();
  if (importing !== tripId || phase === 'idle') return null;
  const done = items.filter((i) => ['done', 'unsupported', 'failed', 'skipped'].includes(i.status)).length;
  const failed = items.filter((i) => i.status === 'failed').length;
  const added = items.filter((i) => i.status === 'done' || i.status === 'unsupported').length;
  const skipped = items.filter((i) => i.status === 'skipped').length;
  const text =
    phase === 'analyzing'
      ? `Načítava sa: ${plural(items.length, ['súbor', 'súbory', 'súborov'])}…`
      : phase === 'confirm-duplicates'
        ? 'Niektoré súbory tu už sú — ťuknite a vyberte'
        : phase === 'importing'
          ? `Importuje sa ${done} / ${items.length}…`
          : `Import hotový — pridané: ${added}${skipped ? `, preskočené: ${skipped}` : ''}${failed ? `, chyby: ${failed}` : ''}`;
  return (
    <Pressable onPress={() => router.push({ pathname: '/trips/[tripId]/import', params: { tripId } })} style={styles.banner}>
      <Icon name={phase === 'finished' ? 'checkmark-circle-outline' : 'cloud-upload-outline'} size={18} color={colors.text} />
      <Text style={styles.text}>{text}</Text>
      <View style={styles.bar}>
        <View style={[styles.fill, { width: `${items.length ? (done / items.length) * 100 : 0}%` }]} />
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: colors.accentSoft,
    padding: 10,
    borderRadius: 10,
    marginBottom: 8,
  },
  text: { flex: 1, fontSize: 16, color: colors.text },
  bar: { width: 70, height: 6, borderRadius: 3, backgroundColor: '#ffe0c2', overflow: 'hidden' },
  fill: { height: 6, backgroundColor: colors.accent },
});
