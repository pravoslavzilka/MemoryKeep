import { Linking, Pressable, StyleSheet, Text, View } from 'react-native';

import { formatDayShort } from '@/domain/format';
import type { Person, Song, UUID } from '@/domain/types';
import { colors, radius } from '@/theme';

import { Avatar } from '../members/Avatar';
import { Icon } from '../ui';

/** Songs as a little playlist: title, artist, who added it; tap the link to listen. */
export function SongList({
  songs,
  byId,
  showDay,
  onRemove,
  canRemove,
  limit,
}: {
  songs: Song[];
  byId?: Map<UUID, Person>;
  /** Show the day each song belongs to. */
  showDay?: boolean;
  onRemove?: (song: Song) => void;
  /** Which songs this person may remove (default: all). */
  canRemove?: (song: Song) => boolean;
  /** Show at most this many, with "+N more". */
  limit?: number;
}) {
  const shown = limit ? songs.slice(0, limit) : songs;
  return (
    <View style={styles.list}>
      {shown.map((s) => {
        const by = s.addedById ? byId?.get(s.addedById) : undefined;
        return (
          <View key={s.id} style={styles.row}>
            <View style={styles.disc}>
              <Icon name="musical-note" size={16} color={colors.accent} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.title} numberOfLines={1}>
                {s.title}
              </Text>
              <Text style={styles.meta} numberOfLines={1}>
                {[s.artist || null, showDay && s.day ? formatDayShort(s.day) : null].filter(Boolean).join(' · ') || ' '}
              </Text>
            </View>
            {by ? <Avatar person={by} size={22} /> : null}
            {s.url ? (
              <Pressable
                onPress={() => void Linking.openURL(s.url!)}
                hitSlop={8}
                accessibilityRole="link"
                accessibilityLabel={`Vypočuť si ${s.title}`}
                style={styles.play}
              >
                <Icon name="play" size={14} color="#fff" />
              </Pressable>
            ) : null}
            {onRemove && (canRemove?.(s) ?? true) ? (
              <Pressable onPress={() => onRemove(s)} hitSlop={8} accessibilityLabel={`Odstrániť ${s.title}`}>
                <Icon name="close" size={18} color={colors.muted} />
              </Pressable>
            ) : null}
          </View>
        );
      })}
      {limit && songs.length > limit ? <Text style={styles.meta}>a ďalšie: {songs.length - limit}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  list: { gap: 8 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  disc: {
    width: 34,
    height: 34,
    borderRadius: radius.sm,
    backgroundColor: colors.accentSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: { fontSize: 16, fontWeight: '700', color: colors.text },
  meta: { fontSize: 14, color: colors.muted },
  play: { width: 28, height: 28, borderRadius: 14, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' },
});
