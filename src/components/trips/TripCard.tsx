import { Image } from 'expo-image';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { formatDateRange, plural } from '@/domain/format';
import type { Contribution } from '@/domain/stats';
import type { Person } from '@/domain/types';
import type { TripSummary } from '@/repos';
import { useMediaUrl } from '@/hooks/useMediaUrl';
import { colors, fonts, radius, shadow } from '@/theme';

import { Avatar } from '../members/Avatar';
import { Icon } from '../ui';

/** "Photos: Anna 26, Bob 14 · Places: Anna 2 · Notes: Bob 1" */
export function contributionText(contributions: Contribution[], byId: Map<string, Person>): string {
  const part = (label: string, pick: (c: Contribution) => number) => {
    const list = contributions
      .filter((c) => pick(c) > 0 && byId.has(c.personId))
      .sort((a, b) => pick(b) - pick(a))
      .map((c) => `${byId.get(c.personId)!.name} ${pick(c)}`);
    return list.length ? `${label}: ${list.join(', ')}` : null;
  };
  return [
    part('Fotky', (c) => c.photos + c.videos),
    part('Miesta', (c) => c.places),
    part('Poznámky', (c) => c.notes),
    part('Piesne', (c) => c.songs),
  ]
    .filter(Boolean)
    .join(' · ');
}

export function TripCard({
  summary,
  people,
  contributions = [],
  byId,
  onPress,
  compact,
  children,
}: {
  summary: TripSummary;
  /** Members who were on the trip. */
  people?: Person[];
  contributions?: Contribution[];
  byId?: Map<string, Person>;
  onPress: () => void;
  compact?: boolean;
  /** Extra content under the card text (e.g. search snippets). */
  children?: React.ReactNode;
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
  const added = byId ? contributionText(contributions, byId) : '';

  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [styles.card, compact && styles.compact, pressed && { opacity: 0.8 }]}
      accessibilityRole="button"
      accessibilityLabel={trip.title}
    >
      <View style={[styles.cover, compact && styles.coverCompact]}>
        {cover ? (
          <Image source={{ uri: cover }} style={StyleSheet.absoluteFill} contentFit="cover" transition={150} />
        ) : (
          <Icon name="images-outline" size={26} color={colors.muted} />
        )}
        {trip.icon ? (
          <View style={styles.iconBadge}>
            <Text style={styles.iconText}>{trip.icon}</Text>
          </View>
        ) : null}
      </View>
      <View style={styles.body}>
        <Text style={styles.title} numberOfLines={1}>
          {trip.title}
        </Text>
        {trip.place ? (
          <View style={styles.placeRow}>
            <Icon name="location-outline" size={14} color={colors.accent} />
            <Text style={styles.place} numberOfLines={1}>
              {trip.place}
            </Text>
          </View>
        ) : null}
        <Text style={styles.meta} numberOfLines={1}>
          {[dates, counts || 'Zatiaľ bez fotiek', !summary.center && (summary.photoCount || summary.videoCount) ? 'nie je na mape' : null]
            .filter(Boolean)
            .join(' · ')}
        </Text>
        {people && people.length ? (
          <View style={styles.people}>
            {people.map((p) => (
              <View key={p.id} style={styles.person}>
                <Avatar person={p} size={18} />
                <Text style={styles.personName}>{p.name}</Text>
              </View>
            ))}
          </View>
        ) : null}
        {added && !compact ? (
          <Text style={styles.added} numberOfLines={2}>
            {added}
          </Text>
        ) : null}
        {children}
      </View>
      <Icon name="chevron-forward" size={18} color={colors.muted} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    padding: 12,
    backgroundColor: colors.card,
    borderRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    ...shadow,
  },
  compact: { shadowColor: '#000', shadowOpacity: 0.2, shadowRadius: 10, shadowOffset: { width: 0, height: 2 }, elevation: 6 },
  cover: {
    width: 88,
    height: 88,
    borderRadius: radius.md,
    backgroundColor: colors.paper,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
    alignSelf: 'flex-start',
  },
  coverCompact: { width: 60, height: 60 },
  iconBadge: {
    position: 'absolute',
    left: 3,
    top: 3,
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: 'rgba(255,255,255,0.92)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconText: { fontSize: 17 },
  body: { flex: 1, gap: 3 },
  title: { fontSize: 20, fontWeight: '700', color: colors.text, fontFamily: fonts.serif },
  placeRow: { flexDirection: 'row', alignItems: 'center', gap: 3 },
  place: { fontSize: 15, color: colors.accent, fontWeight: '600', flexShrink: 1 },
  meta: { fontSize: 15, color: colors.muted },
  people: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 1 },
  person: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  personName: { fontSize: 15, color: colors.text, fontWeight: '500' },
  added: { fontSize: 14, color: colors.muted },
});
