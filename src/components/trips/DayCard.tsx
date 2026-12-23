import { router } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { formatDayLong, plural } from '@/domain/format';
import type { TimelineDay } from '@/domain/timeline';
import type { Person, UUID } from '@/domain/types';
import { colors, dayColor, fonts, radius, shadow } from '@/theme';

import { Markdown } from '../Markdown';
import { MediaTile } from '../MediaTile';
import { Avatar } from '../members/Avatar';
import { Icon } from '../ui';

/**
 * One day of a trip as a card: a few photos as a preview, who took them, how many notes
 * and songs. Tapping it opens the day.
 */
export function DayCard({
  tripId,
  day,
  coverId,
  songCount,
  byId,
  focused,
  onShowOnMap,
  width,
}: {
  tripId: UUID;
  day: TimelineDay;
  /** The day's cover photo (chosen, or the first photo). */
  coverId: UUID | null;
  songCount: number;
  byId: Map<UUID, Person>;
  focused: boolean;
  onShowOnMap?: () => void;
  /** Width available for the card (decides how many preview tiles fit). */
  width: number;
}) {
  const color = day.index >= 0 ? dayColor(day.index) : colors.muted;
  const photos = day.media.filter((m) => m.status !== 'failed');
  const cover = coverId ?? photos[0]?.id ?? null;
  const rest = photos.filter((m) => m.id !== cover);
  const smallCols = width >= 520 ? 2 : 1;
  const small = rest.slice(0, smallCols * 2);
  const more = photos.length - (cover ? 1 : 0) - small.length;
  const height = width >= 520 ? 200 : 168;

  // "Anna 12 · Bob 3": who took the day's photos.
  const counts = new Map<UUID | null, number>();
  for (const m of day.media) counts.set(m.addedById, (counts.get(m.addedById) ?? 0) + 1);
  const contributors = [...counts]
    .filter(([id]) => id && byId.has(id))
    .sort((a, b) => b[1] - a[1])
    .map(([id, n]) => ({ person: byId.get(id!)!, n }));
  const firstNote = day.entries.find((e) => e.body.trim());

  const open = () => day.day && router.push({ pathname: '/trips/[tripId]/days/[day]', params: { tripId, day: day.day } });

  // The map button sits over the card instead of inside it (no button inside a button).
  return (
    <View style={[styles.card, focused && { borderColor: color, borderWidth: 2 }]}>
      <Pressable
        onPress={open}
        disabled={!day.day}
        style={({ pressed }) => [styles.inner, pressed && { opacity: 0.9 }]}
        accessibilityRole="button"
        accessibilityLabel={day.day ? `Otvoriť deň ${day.index + 1}` : 'Fotky a poznámky bez dátumu'}
      >
        <View style={styles.head}>
          <View style={[styles.badge, { backgroundColor: color }]}>
            <Text style={styles.badgeText}>{day.index >= 0 ? day.index + 1 : '?'}</Text>
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.title} numberOfLines={1}>
              {day.day ? formatDayLong(day.day) : 'Bez dátumu'}
            </Text>
            <Text style={styles.meta} numberOfLines={1}>
              {[
                photos.length ? plural(photos.length, 'photo') : 'Bez fotiek',
                day.entries.length ? plural(day.entries.length, 'note') : null,
                songCount ? plural(songCount, 'song') : null,
              ]
                .filter(Boolean)
                .join(' · ')}
            </Text>
          </View>
          {/* Room for the map button laid over the card. */}
          {onShowOnMap ? <View style={{ width: 38 }} /> : null}
          {day.day ? <Icon name="chevron-forward" size={20} color={colors.muted} /> : null}
        </View>

        {cover ? (
          <View style={[styles.mosaic, { height }]}>
            <MediaTile mediaId={cover} big style={styles.big} />
            {Array.from({ length: smallCols }, (_, c) => (
              <View key={c} style={styles.col}>
                {[0, 1].map((r) => {
                  const m = small[c * 2 + r];
                  const last = c === smallCols - 1 && r === 1;
                  return m ? (
                    <MediaTile key={m.id} mediaId={m.id} style={styles.small} overlay={last && more > 0 ? `+${more}` : undefined} />
                  ) : (
                    <View key={r} style={[styles.small, styles.blank]} />
                  );
                })}
              </View>
            ))}
          </View>
        ) : null}

        {contributors.length || firstNote ? (
          <View style={styles.foot}>
            {contributors.length ? (
              <View style={styles.people}>
                <Icon name="camera-outline" size={16} color={colors.muted} />
                {contributors.map((c) => (
                  <View key={c.person.id} style={styles.person}>
                    <Avatar person={c.person} size={22} />
                    <Text style={styles.personText}>
                      {c.person.name} <Text style={styles.count}>{c.n}</Text>
                    </Text>
                  </View>
                ))}
              </View>
            ) : null}
            {firstNote ? (
              <View style={[styles.note, { borderLeftColor: color }]}>
                <Markdown text={firstNote.body} numberOfLines={2} />
              </View>
            ) : null}
          </View>
        ) : null}
      </Pressable>
      {onShowOnMap ? (
        <Pressable
          onPress={onShowOnMap}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel={`Zobraziť deň ${day.index + 1} na mape`}
          style={[styles.mapBtn, focused && { backgroundColor: color }]}
        >
          <Icon name="map-outline" size={18} color={focused ? '#fff' : colors.text} />
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.card,
    borderRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    ...shadow,
  },
  inner: { padding: 14, gap: 12 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  badge: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  badgeText: { color: '#fff', fontWeight: '800', fontSize: 17 },
  title: { fontSize: 20, fontWeight: '700', color: colors.text, fontFamily: fonts.serif },
  meta: { fontSize: 15, color: colors.muted },
  mapBtn: {
    position: 'absolute',
    top: 14,
    right: 44,
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.chip,
  },
  mosaic: { flexDirection: 'row', gap: 6 },
  big: { flex: 2 },
  col: { flex: 1, gap: 6 },
  small: { flex: 1 },
  blank: { backgroundColor: colors.paper, borderRadius: 10 },
  foot: { gap: 10 },
  people: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 10 },
  person: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  personText: { fontSize: 15, fontWeight: '600', color: colors.text },
  count: { color: colors.muted, fontWeight: '500' },
  note: { borderLeftWidth: 3, paddingLeft: 10 },
});
