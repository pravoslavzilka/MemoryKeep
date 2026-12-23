import { Image } from 'expo-image';
import { Pressable, StyleSheet, Text, View, type ViewStyle } from 'react-native';

import type { UUID, VariantKind } from '@/domain/types';
import { useMediaUrl } from '@/hooks/useMediaUrl';
import { colors } from '@/theme';

import { Icon } from './ui';

/** A photo that fills whatever box it is given (for mosaics and covers). */
export function MediaTile({
  mediaId,
  style,
  onPress,
  big,
  overlay,
  label,
}: {
  mediaId: UUID | null | undefined;
  style?: ViewStyle | ViewStyle[];
  onPress?: () => void;
  /** Use the large preview instead of the thumbnail. */
  big?: boolean;
  /** Text over a dark veil, e.g. "+12". */
  overlay?: string;
  label?: string;
}) {
  const prefer: VariantKind[] = big ? ['preview', 'thumb', 'poster'] : ['thumb', 'poster', 'preview'];
  const url = useMediaUrl(mediaId, prefer);
  return (
    <Pressable onPress={onPress} disabled={!onPress} style={[styles.tile, style]} accessibilityLabel={label}>
      {url ? (
        <Image
          source={{ uri: url }}
          style={StyleSheet.absoluteFill}
          contentFit="cover"
          transition={150}
          recyclingKey={mediaId ?? undefined}
        />
      ) : (
        <View style={[StyleSheet.absoluteFill, styles.empty]}>
          <Icon name="image-outline" size={22} color={colors.muted} />
        </View>
      )}
      {overlay ? (
        <View style={[StyleSheet.absoluteFill, styles.veil]}>
          <Text style={styles.overlay}>{overlay}</Text>
        </View>
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  tile: { backgroundColor: colors.paper, overflow: 'hidden', borderRadius: 10 },
  empty: { alignItems: 'center', justifyContent: 'center' },
  veil: { backgroundColor: 'rgba(30,20,12,0.45)', alignItems: 'center', justifyContent: 'center' },
  overlay: { color: '#fff', fontSize: 20, fontWeight: '700' },
});
