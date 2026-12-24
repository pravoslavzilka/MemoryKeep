import { router } from 'expo-router';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { plural } from '@/domain/format';
import type { Entry, Media, UUID } from '@/domain/types';
import { colors, radius, shadow } from '@/theme';

import { MediaTile } from '../MediaTile';
import { Icon } from '../ui';

/**
 * Photos and notes taken at one spot (a map cluster that zooming can't split), as a strip
 * of thumbnails; tap one to open it.
 */
export function PlaceGroup({
  tripId,
  ids,
  media,
  entries,
  onClose,
}: {
  tripId: UUID;
  ids: string[];
  media: Media[];
  entries: Entry[];
  onClose: () => void;
}) {
  const items = ids.flatMap((id): { id: string; kind: 'media' | 'entry' }[] => {
    if (media.some((m) => m.id === id)) return [{ id, kind: 'media' }];
    return entries.some((e) => e.id === id) ? [{ id, kind: 'entry' }] : [];
  });
  const notes = items.filter((i) => i.kind === 'entry').length;
  const videos = items.filter((i) => media.find((m) => m.id === i.id)?.kind === 'video').length;
  const photos = items.length - notes - videos;
  return (
    <View style={styles.card}>
      <View style={styles.head}>
        <Icon name="location" size={17} color={colors.accent} />
        <Text style={styles.title}>
          Na jednom mieste:{' '}
          {[photos ? plural(photos, 'photo') : null, videos ? plural(videos, 'video') : null, notes ? plural(notes, 'note') : null]
            .filter(Boolean)
            .join(' · ')}
        </Text>
        <Pressable onPress={onClose} hitSlop={10} accessibilityLabel="Zavrieť">
          <Icon name="close" size={20} color={colors.muted} />
        </Pressable>
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.strip}>
        {items.map((i) =>
          i.kind === 'media' ? (
            <MediaTile
              key={i.id}
              mediaId={i.id}
              style={styles.tile}
              onPress={() => router.push({ pathname: '/trips/[tripId]/media/[mediaId]', params: { tripId, mediaId: i.id } })}
            />
          ) : (
            <Pressable
              key={i.id}
              style={[styles.tile, styles.note]}
              onPress={() => router.push({ pathname: '/trips/[tripId]/notes/[entryId]', params: { tripId, entryId: i.id } })}
              accessibilityRole="button"
              accessibilityLabel="Otvoriť poznámku"
            >
              <Icon name="create-outline" size={26} color={colors.accent} />
            </Pressable>
          ),
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: colors.card, borderRadius: radius.md, padding: 12, gap: 10, ...shadow, shadowOpacity: 0.2, elevation: 6 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  title: { flex: 1, fontSize: 16, fontWeight: '700', color: colors.text },
  strip: { gap: 8 },
  tile: { width: 76, height: 76, borderRadius: radius.sm },
  note: { backgroundColor: colors.accentSoft, alignItems: 'center', justifyContent: 'center' },
});
