import { Image } from 'expo-image';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { formatDuration } from '@/domain/format';
import type { Media, Person } from '@/domain/types';
import { useMediaUrl } from '@/hooks/useMediaUrl';
import { colors } from '@/theme';

import { Avatar } from './members/Avatar';
import { Icon } from './ui';

/** Square grid tile for a media item, with states for importing / unsupported / failed. */
export function MediaThumb({
  media,
  size,
  onPress,
  selected,
  by,
}: {
  media: Media;
  size: number;
  onPress?: () => void;
  selected?: boolean;
  /** Who added it: shown as a small face in the corner. */
  by?: Pick<Person, 'name' | 'color'>;
}) {
  const url = useMediaUrl(media.id, ['thumb', 'poster', 'preview']);
  const unsupported = media.statusReason === 'heic_unsupported_web';
  const busy = media.status === 'importing' || media.status === 'processing';

  return (
    <Pressable
      onPress={onPress}
      style={[styles.tile, { width: size, height: size }]}
      accessibilityLabel={`${media.caption || media.originalFilename}${by ? `, pridal(a) ${by.name}` : ''}`}
    >
      {url ? (
        <Image source={{ uri: url }} style={StyleSheet.absoluteFill} contentFit="cover" transition={120} recyclingKey={media.id} />
      ) : (
        <View style={[StyleSheet.absoluteFill, styles.placeholder]}>
          <Icon
            name={
              media.status === 'failed'
                ? 'alert-circle-outline'
                : unsupported
                  ? 'image-outline'
                  : busy
                    ? 'hourglass-outline'
                    : media.kind === 'video'
                      ? 'videocam-outline'
                      : 'image-outline'
            }
            size={22}
            color={media.status === 'failed' ? colors.danger : colors.muted}
          />
          {unsupported ? <Text style={styles.note}>HEIC sa nepodarilo previesť</Text> : null}
          {media.status === 'failed' ? <Text style={styles.note}>Import zlyhal</Text> : null}
        </View>
      )}
      {media.kind === 'video' ? (
        <View style={styles.badge}>
          <Icon name="play" size={11} color="#fff" />
          {media.durationS ? <Text style={styles.badgeText}>{formatDuration(media.durationS)}</Text> : null}
        </View>
      ) : null}
      {media.caption ? <View style={styles.captionDot} /> : null}
      {by && size >= 64 ? (
        <View style={styles.by} accessibilityLabel={`Pridal(a) ${by.name}`}>
          <Avatar person={by} size={size >= 110 ? 22 : 18} />
        </View>
      ) : null}
      {selected !== undefined ? (
        <View style={[styles.check, selected && styles.checkOn]}>{selected ? <Icon name="checkmark" size={14} color="#fff" /> : null}</View>
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  tile: { backgroundColor: colors.paper, overflow: 'hidden', borderRadius: 4 },
  placeholder: { alignItems: 'center', justifyContent: 'center', padding: 4, gap: 4 },
  note: { fontSize: 12, color: colors.muted, textAlign: 'center' },
  by: { position: 'absolute', right: 4, bottom: 4, borderRadius: 12, borderWidth: 1.5, borderColor: '#fff' },
  badge: {
    position: 'absolute',
    left: 4,
    bottom: 4,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: 'rgba(0,0,0,0.55)',
    borderRadius: 8,
    paddingHorizontal: 5,
    paddingVertical: 1,
  },
  badgeText: { color: '#fff', fontSize: 13, fontWeight: '600' },
  captionDot: { position: 'absolute', right: 5, top: 5, width: 7, height: 7, borderRadius: 4, backgroundColor: '#fff' },
  check: {
    position: 'absolute',
    right: 5,
    top: 5,
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 2,
    borderColor: '#fff',
    backgroundColor: 'rgba(0,0,0,0.25)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkOn: { backgroundColor: colors.accent },
});
