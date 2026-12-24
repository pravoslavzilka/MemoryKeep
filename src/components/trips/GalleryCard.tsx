import { Pressable, StyleSheet, Text, View } from 'react-native';

import { formatDateRange, plural } from '@/domain/format';
import type { Contribution } from '@/domain/stats';
import type { Person } from '@/domain/types';
import type { TripSummary } from '@/repos';
import { colors, fonts, shadow } from '@/theme';

import { MediaTile } from '../MediaTile';
import { Card, Icon } from '../ui';
import { TripPeoplePeek } from './TripCard';

/** A trip in the gallery: a big photo, a strip of smaller ones, where, when and who. */
export function GalleryCard({
  summary,
  people,
  contributions,
  byId,
  onPress,
  width,
}: {
  summary: TripSummary;
  people: Person[];
  contributions: Contribution[];
  byId: Map<string, Person>;
  onPress: () => void;
  width: number;
}) {
  const { trip } = summary;
  const dates = formatDateRange(
    trip.startDate ?? summary.firstTakenAt?.slice(0, 10) ?? null,
    trip.endDate ?? summary.lastTakenAt?.slice(0, 10) ?? null,
  );
  const strip = summary.previewMediaIds.slice(0, 4);
  const thumb = Math.floor((width - 32 - 6 * 3) / 4);

  return (
    // Opened through a layer underneath, so the faces can be their own button.
    <Card style={[styles.card, { width }]}>
      <Pressable
        onPress={onPress}
        style={({ pressed }) => [StyleSheet.absoluteFill, pressed && styles.pressed]}
        accessibilityRole="button"
        accessibilityLabel={trip.title}
      />
      <View style={styles.coverWrap} pointerEvents="none">
        {summary.coverMediaId ? (
          <MediaTile mediaId={summary.coverMediaId} big style={styles.cover} />
        ) : (
          <View style={[styles.cover, styles.noCover]}>
            <Text style={{ fontSize: 56 }}>{trip.icon ?? '🗺️'}</Text>
          </View>
        )}
        {trip.icon && summary.coverMediaId ? (
          <View style={styles.icon}>
            <Text style={{ fontSize: 24 }}>{trip.icon}</Text>
          </View>
        ) : null}
      </View>
      {strip.length ? (
        <View style={styles.strip} pointerEvents="none">
          {strip.map((id) => (
            <MediaTile key={id} mediaId={id} style={{ width: thumb, height: thumb }} />
          ))}
        </View>
      ) : null}
      <View style={styles.body} pointerEvents="box-none">
        <View style={styles.text} pointerEvents="none">
          <Text style={styles.title} numberOfLines={2}>
            {trip.title}
          </Text>
          {trip.place ? (
            <View style={styles.line}>
              <Icon name="location" size={16} color={colors.accent} />
              <Text style={styles.place} numberOfLines={1}>
                {trip.place}
              </Text>
            </View>
          ) : null}
          <View style={styles.line}>
            <Icon name="calendar-outline" size={16} color={colors.muted} />
            <Text style={styles.meta} numberOfLines={1}>
              {[
                dates || 'Bez dátumov',
                summary.photoCount ? plural(summary.photoCount, 'photo') : null,
                summary.videoCount ? plural(summary.videoCount, 'video') : null,
              ]
                .filter(Boolean)
                .join(' · ')}
            </Text>
          </View>
        </View>
        <TripPeoplePeek people={people} contributions={contributions} byId={byId} />
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { padding: 0, overflow: 'hidden', gap: 0 },
  coverWrap: {},
  text: { gap: 6 },
  pressed: { backgroundColor: 'rgba(90,62,43,0.06)' },
  cover: { height: 210, borderRadius: 0 },
  noCover: { backgroundColor: colors.paper, alignItems: 'center', justifyContent: 'center' },
  icon: {
    position: 'absolute',
    left: 12,
    bottom: -22,
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: colors.card,
    alignItems: 'center',
    justifyContent: 'center',
    ...shadow,
  },
  strip: { flexDirection: 'row', gap: 6, paddingHorizontal: 16, paddingTop: 30 },
  body: { padding: 16, paddingTop: 12, gap: 6 },
  title: { fontSize: 22, fontWeight: '700', color: colors.text, fontFamily: fonts.serif },
  line: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  place: { fontSize: 16, color: colors.accent, fontWeight: '600', flexShrink: 1 },
  meta: { fontSize: 15, color: colors.muted, flexShrink: 1 },
});
