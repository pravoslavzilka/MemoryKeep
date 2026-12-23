import { Image } from 'expo-image';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { formatDateRange, plural } from '@/domain/format';
import type { TripSummary } from '@/repos';
import { useMediaUrl } from '@/hooks/useMediaUrl';
import { colors, radius } from '@/theme';

import { Icon } from '../ui';

export function TripCard({
  summary,
  people,
  onPress,
  compact,
}: {
  summary: TripSummary;
  people?: string[];
  onPress: () => void;
  compact?: boolean;
}) {
  const { trip } = summary;
  const cover = useMediaUrl(summary.coverMediaId, ['thumb', 'preview']);
  const dates = formatDateRange(
    trip.startDate ?? summary.firstTakenAt?.slice(0, 10) ?? null,
    trip.endDate ?? summary.lastTakenAt?.slice(0, 10) ?? null,
  );
  const counts = [
    summary.photoCount ? plural(summary.photoCount, 'photo') : null,
    summary.videoCount ? plural(summary.videoCount, 'video') : null,
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [styles.card, compact && styles.compact, pressed && { opacity: 0.8 }]}
      accessibilityRole="button"
    >
      <View style={[styles.cover, compact && styles.coverCompact]}>
        {cover ? (
          <Image source={{ uri: cover }} style={StyleSheet.absoluteFill} contentFit="cover" transition={150} />
        ) : (
          <Icon name="images-outline" size={26} color={colors.muted} />
        )}
      </View>
      <View style={styles.body}>
        <Text style={styles.title} numberOfLines={1}>
          {trip.title}
        </Text>
        {dates ? <Text style={styles.meta}>{dates}</Text> : null}
        <Text style={styles.meta} numberOfLines={1}>
          {counts || 'No photos yet'}
          {!summary.center && (summary.photoCount || summary.videoCount) ? ' · not on map' : ''}
        </Text>
        {people && people.length ? (
          <Text style={styles.people} numberOfLines={1}>
            {people.join(', ')}
          </Text>
        ) : null}
      </View>
      <Icon name="chevron-forward" size={18} color={colors.muted} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 10,
    backgroundColor: colors.card,
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
  },
  compact: { shadowColor: '#000', shadowOpacity: 0.2, shadowRadius: 10, shadowOffset: { width: 0, height: 2 }, elevation: 6 },
  cover: {
    width: 72,
    height: 72,
    borderRadius: radius.sm,
    backgroundColor: '#e6e3dd',
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  coverCompact: { width: 60, height: 60 },
  body: { flex: 1, gap: 2 },
  title: { fontSize: 17, fontWeight: '700', color: colors.text },
  meta: { fontSize: 13, color: colors.muted },
  people: { fontSize: 13, color: colors.text },
});
