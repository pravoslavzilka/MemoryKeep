import { Image } from 'expo-image';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { formatDateRange, plural } from '@/domain/format';
import type { Contribution } from '@/domain/stats';
import type { Person } from '@/domain/types';
import type { TripSummary } from '@/repos';
import { useMediaUrl } from '@/hooks/useMediaUrl';
import { colors, fonts, radius, shadow } from '@/theme';

import { Avatar } from '../members/Avatar';
import { FacePeek } from '../members/FacePile';
import { Icon } from '../ui';

/** "12 fotiek · 2 miesta · 1 poznámka": what one member added to a trip. */
export function contributionLine(c: Contribution | undefined): string {
  if (!c) return '';
  return [
    c.photos ? plural(c.photos, 'photo') : null,
    c.videos ? plural(c.videos, 'video') : null,
    c.places ? plural(c.places, 'place') : null,
    c.notes ? plural(c.notes, 'note') : null,
    c.songs ? plural(c.songs, 'song') : null,
  ]
    .filter(Boolean)
    .join(' · ');
}

/** A trip's members as faces; hover (or tap) shows each one's name and what they added. */
export function TripPeoplePeek({
  people,
  contributions,
  byId,
  size,
}: {
  people: Person[];
  contributions: Contribution[];
  byId?: Map<string, Person>;
  size?: number;
}) {
  // Everyone who was there, then anyone else who added something; busiest first.
  const total = (id: string) => {
    const c = contributions.find((x) => x.personId === id);
    return c ? c.photos + c.videos + c.places + c.notes + c.songs : 0;
  };
  const others = contributions.flatMap((c) =>
    people.some((p) => p.id === c.personId) || !byId?.has(c.personId) ? [] : [byId.get(c.personId)!],
  );
  const faces = [...people, ...others].sort((a, b) => total(b.id) - total(a.id));
  return (
    <FacePeek
      people={faces}
      size={size}
      label="Kto tam bol a kto čo pridal"
      detail={faces.map((p) => {
        const line = contributionLine(contributions.find((c) => c.personId === p.id));
        return (
          <View key={p.id} style={styles.peekRow}>
            <Avatar person={p} size={20} />
            <Text style={styles.peekText} numberOfLines={2}>
              <Text style={styles.peekName}>{p.name}</Text>
              {line ? `  ${line}` : ''}
            </Text>
          </View>
        );
      })}
    />
  );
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

  return (
    // The whole card opens the trip through a layer underneath, so the faces on top can be
    // their own button (a button can't sit inside another one).
    <View style={[styles.card, compact && styles.compact]}>
      <Pressable
        onPress={onPress}
        style={({ pressed }) => [StyleSheet.absoluteFill, styles.press, pressed && styles.pressed]}
        accessibilityRole="button"
        accessibilityLabel={trip.title}
      />
      <View style={[styles.cover, compact && styles.coverCompact]} pointerEvents="none">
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
      <View style={styles.body} pointerEvents="box-none">
        <View style={styles.text} pointerEvents="none">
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
        </View>
        {(people && people.length) || contributions.length ? (
          <TripPeoplePeek people={people ?? []} contributions={contributions} byId={byId} size={compact ? 22 : 24} />
        ) : null}
        {children ? <View pointerEvents="none">{children}</View> : null}
      </View>
      <View pointerEvents="none">
        <Icon name="chevron-forward" size={18} color={colors.muted} />
      </View>
    </View>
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
  body: { flex: 1, gap: 6 },
  text: { gap: 3 },
  press: { borderRadius: radius.lg },
  pressed: { backgroundColor: 'rgba(90,62,43,0.06)' },
  title: { fontSize: 20, fontWeight: '700', color: colors.text, fontFamily: fonts.serif },
  placeRow: { flexDirection: 'row', alignItems: 'center', gap: 3 },
  place: { fontSize: 15, color: colors.accent, fontWeight: '600', flexShrink: 1 },
  meta: { fontSize: 15, color: colors.muted },
  peekRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  peekText: { flex: 1, fontSize: 14, color: colors.muted },
  peekName: { fontSize: 15, fontWeight: '700', color: colors.text },
});
