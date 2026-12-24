import { Image } from 'expo-image';
import { StyleSheet, Text, View } from 'react-native';

import { formatMoment } from '@/domain/format';
import type { Entry, Media, Person, UUID } from '@/domain/types';
import { useMediaUrl } from '@/hooks/useMediaUrl';
import { colors, radius, shadow } from '@/theme';

import { Markdown } from '../Markdown';
import { Icon } from '../ui';

const WIDTH = 220;
const GAP = 14;

/**
 * A preview shown while the mouse is over a photo or note on the map: the photo's
 * thumbnail, or the start of the note. Placed beside the point, kept inside the map.
 */
export function MapHoverCard({
  hover,
  media,
  entries,
  byId,
  mapWidth,
}: {
  hover: { id: string; x: number; y: number } | null;
  media: Media[];
  entries: Entry[];
  byId: Map<UUID, Person>;
  mapWidth: number;
}) {
  const m = hover ? media.find((x) => x.id === hover.id) : undefined;
  const e = hover && !m ? entries.find((x) => x.id === hover.id) : undefined;
  if (!hover || (!m && !e)) return null;
  // Right of the point, or left of it near the right edge; above the point when there is room.
  const left = hover.x + GAP + WIDTH > mapWidth ? Math.max(4, hover.x - GAP - WIDTH) : hover.x + GAP;
  const top = Math.max(8, hover.y - 90);
  return (
    <View style={[styles.card, { left, top }]} pointerEvents="none">
      {m ? <MediaPreview media={m} by={m.addedById ? byId.get(m.addedById) : undefined} /> : null}
      {e ? <NotePreview entry={e} by={e.authorId ? byId.get(e.authorId) : undefined} /> : null}
    </View>
  );
}

function MediaPreview({ media, by }: { media: Media; by: Person | undefined }) {
  const url = useMediaUrl(media.id, ['thumb', 'poster', 'preview']);
  return (
    <>
      <View style={styles.thumb}>
        {url ? (
          <Image source={{ uri: url }} style={StyleSheet.absoluteFill} contentFit="cover" />
        ) : (
          <Icon name={media.kind === 'video' ? 'videocam-outline' : 'image-outline'} size={28} color={colors.muted} />
        )}
        {media.kind === 'video' ? (
          <View style={styles.play}>
            <Icon name="play" size={16} color="#fff" />
          </View>
        ) : null}
      </View>
      <Text style={styles.meta} numberOfLines={2}>
        {[media.caption || null, media.takenAt ? formatMoment(media.takenAt, media.tzOffsetMin) : null, by?.name]
          .filter(Boolean)
          .join(' · ') || media.originalFilename}
      </Text>
    </>
  );
}

function NotePreview({ entry, by }: { entry: Entry; by: Person | undefined }) {
  return (
    <>
      <View style={styles.noteHead}>
        <Icon name="create-outline" size={16} color={colors.accent} />
        <Text style={styles.noteTitle} numberOfLines={1}>
          {['Poznámka', by?.name, entry.happenedAt ? formatMoment(entry.happenedAt, entry.tzOffsetMin) : null].filter(Boolean).join(' · ')}
        </Text>
      </View>
      {entry.body ? <Markdown text={entry.body} numberOfLines={5} /> : <Text style={styles.meta}>Prázdna poznámka</Text>}
    </>
  );
}

const styles = StyleSheet.create({
  card: {
    position: 'absolute',
    width: WIDTH,
    backgroundColor: colors.card,
    borderRadius: radius.md,
    padding: 8,
    gap: 6,
    ...shadow,
    shadowOpacity: 0.22,
    elevation: 8,
  },
  thumb: {
    height: 140,
    borderRadius: radius.sm,
    overflow: 'hidden',
    backgroundColor: colors.paper,
    alignItems: 'center',
    justifyContent: 'center',
  },
  play: {
    position: 'absolute',
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: 'rgba(0,0,0,0.5)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  meta: { fontSize: 13, color: colors.muted },
  noteHead: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  noteTitle: { flex: 1, fontSize: 13, fontWeight: '700', color: colors.muted },
});
