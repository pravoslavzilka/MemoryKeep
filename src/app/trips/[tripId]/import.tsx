import { FlashList } from '@shopify/flash-list';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { MemberPicker } from '@/components/members/Avatar';
import { Button, Empty, Field, Icon, type IconName, ui } from '@/components/ui';
import { useMembers } from '@/hooks/useMembers';
import { notify } from '@/lib/confirm';
import { resetImport, resolveDuplicates, startImport, useImport, type ItemStatus } from '@/media/importQueue';
import { pickMedia } from '@/media/pick';
import { colors, radius } from '@/theme';

const STATUS: Record<ItemStatus, { icon: IconName; color: string; label: string }> = {
  queued: { icon: 'ellipse-outline', color: colors.muted, label: 'Waiting' },
  reading: { icon: 'search-outline', color: colors.muted, label: 'Reading' },
  'ready-to-import': { icon: 'ellipse-outline', color: colors.muted, label: 'Ready' },
  duplicate: { icon: 'copy-outline', color: '#e67700', label: 'Already imported' },
  importing: { icon: 'sync-outline', color: '#1971c2', label: 'Importing' },
  done: { icon: 'checkmark-circle', color: '#2f9e44', label: 'Done' },
  unsupported: { icon: 'eye-off-outline', color: '#e67700', label: 'Saved' },
  failed: { icon: 'alert-circle', color: colors.danger, label: 'Failed' },
  skipped: { icon: 'remove-circle-outline', color: colors.muted, label: 'Skipped' },
};

export default function ImportScreen() {
  const { tripId } = useLocalSearchParams<{ tripId: string }>();
  const state = useImport();
  const [picking, setPicking] = useState(false);
  const { members, meId } = useMembers();
  // undefined = follow "me" (the member using this device) until someone else is chosen.
  const [by, setBy] = useState<string | null | undefined>(undefined);
  const addedBy = by === undefined ? meId : by;
  const mine = state.tripId === tripId;
  const otherRunning = !mine && (state.phase === 'analyzing' || state.phase === 'importing' || state.phase === 'confirm-duplicates');
  const running = mine && (state.phase === 'analyzing' || state.phase === 'importing');

  const pick = async () => {
    setPicking(true);
    try {
      const files = await pickMedia();
      if (files.length) {
        resetImport();
        void startImport(tripId, files, addedBy).catch((e: unknown) => notify('Import failed', e instanceof Error ? e.message : String(e)));
      }
    } finally {
      setPicking(false);
    }
  };

  const items = mine ? state.items : [];
  const finished = items.filter((i) => ['done', 'unsupported', 'failed', 'skipped'].includes(i.status)).length;
  const failed = items.filter((i) => i.status === 'failed').length;
  const unsupported = items.filter((i) => i.status === 'unsupported').length;
  const skipped = items.filter((i) => i.status === 'skipped').length;

  return (
    <View style={styles.root}>
      <Stack.Screen options={{ title: 'Import' }} />
      <View style={[ui.page, { paddingBottom: 8 }]}>
        {members.length > 0 && !running ? (
          <Field label="Photos by" hint="Who took these photos and videos (shown on each one; can be changed later).">
            <MemberPicker members={members} value={addedBy} onChange={setBy} allowNone />
          </Field>
        ) : null}
        {otherRunning ? (
          <Text style={ui.muted}>Another trip is importing right now. Wait for it to finish.</Text>
        ) : (
          <Button
            title={items.length ? 'Import more photos & videos' : 'Choose photos & videos'}
            icon="images-outline"
            variant="primary"
            onPress={pick}
            busy={picking}
            disabled={running || state.phase === 'confirm-duplicates'}
          />
        )}
        {mine && items.length > 0 ? (
          <View style={ui.card}>
            <Text style={styles.summary}>
              {state.phase === 'analyzing'
                ? `Reading dates and places… (${items.filter((i) => i.status !== 'queued' && i.status !== 'reading').length}/${items.length})`
                : state.phase === 'importing'
                  ? `Importing ${finished} / ${items.length}`
                  : state.phase === 'finished'
                    ? `Finished — ${finished - failed - skipped} added${skipped ? `, ${skipped} skipped` : ''}${failed ? `, ${failed} failed` : ''}`
                    : `${items.length} files`}
            </Text>
            <View style={styles.bar}>
              <View style={[styles.fill, { width: `${(finished / items.length) * 100}%` }]} />
            </View>
            {unsupported ? (
              <Text style={ui.small}>
                {unsupported} HEIC photo{unsupported === 1 ? ' was' : 's were'} saved, but could not be converted for display. The originals
                show on iPhone/Android and in Safari.
              </Text>
            ) : null}
            {state.phase === 'finished' ? (
              <Button title="Back to the trip" icon="map-outline" onPress={() => router.back()} style={{ marginTop: 8 }} />
            ) : null}
          </View>
        ) : null}
        {mine && state.phase === 'confirm-duplicates' ? (
          <View style={[ui.card, styles.question]}>
            <Text style={styles.summary}>
              {state.duplicates} of these {state.duplicates === 1 ? 'is' : 'are'} already in this trip (same name, size and time).
            </Text>
            <View style={ui.row}>
              <Button title="Skip them" icon="play-skip-forward-outline" variant="primary" onPress={() => resolveDuplicates(true)} />
              <Button title="Import anyway" onPress={() => resolveDuplicates(false)} />
            </View>
          </View>
        ) : null}
      </View>
      <FlashList
        data={items}
        keyExtractor={(i) => i.key}
        contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 40 }}
        ListEmptyComponent={
          <Empty
            icon="cloud-upload-outline"
            title="Add photos and videos"
            text="Dates, places and time zones are read from each file. Originals are kept untouched."
          />
        }
        renderItem={({ item }) => {
          const s = STATUS[item.status];
          return (
            <View style={styles.item}>
              <Icon name={s.icon} size={18} color={s.color} />
              <Icon name={item.kind === 'video' ? 'videocam-outline' : 'image-outline'} size={16} color={colors.muted} />
              <Text style={styles.name} numberOfLines={1}>
                {item.name}
              </Text>
              <Text style={[styles.status, { color: s.color }]} numberOfLines={1}>
                {item.message ?? s.label}
              </Text>
            </View>
          );
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  summary: { fontSize: 15, fontWeight: '600', color: colors.text, marginBottom: 6 },
  bar: { height: 8, borderRadius: 4, backgroundColor: '#ebe8e2', overflow: 'hidden', marginBottom: 6 },
  fill: { height: 8, backgroundColor: colors.accent },
  question: { borderColor: '#e67700', borderWidth: 1, gap: 8 },
  item: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    maxWidth: 720,
    width: '100%',
    alignSelf: 'center',
  },
  name: { flex: 1, fontSize: 14, color: colors.text },
  status: { fontSize: 13, maxWidth: '45%', borderRadius: radius.sm },
});
