import { useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import type { Person } from '@/domain/types';
import { colors } from '@/theme';

import { Icon } from '../ui';
import { Avatar } from './Avatar';

/** Overlapping member circles (like the people in a shared document), with a chevron. */
export function FacePile({
  people,
  size = 32,
  max = 6,
  open,
  onPress,
  onHover,
  label,
}: {
  people: Pick<Person, 'id' | 'name' | 'color'>[];
  size?: number;
  max?: number;
  open: boolean;
  onPress?: () => void;
  /** Pointer entered (true) or left (false) the faces (web, mouse). */
  onHover?: (over: boolean) => void;
  label: string;
}) {
  const overlap = Math.round(size * 0.32);
  return (
    <Pressable
      onPress={onPress}
      onHoverIn={onHover && (() => onHover(true))}
      onHoverOut={onHover && (() => onHover(false))}
      style={[styles.pill, open && styles.pillOpen]}
      accessibilityRole="button"
      accessibilityState={{ expanded: open }}
      accessibilityLabel={`${label}: ${people.map((p) => p.name).join(', ')}`}
    >
      <View style={styles.faces}>
        {people.slice(0, max).map((p, i) => (
          <View key={p.id} style={[styles.face, { borderRadius: size / 2 + 2 }, i > 0 && { marginLeft: -overlap }, { zIndex: max - i }]}>
            <Avatar person={p} size={size} />
          </View>
        ))}
        {people.length > max ? (
          <View style={[styles.face, styles.more, { width: size + 4, height: size + 4, borderRadius: size / 2 + 2, marginLeft: -overlap }]}>
            <Text style={[styles.moreText, { fontSize: size * 0.4 }]}>+{people.length - max}</Text>
          </View>
        ) : null}
      </View>
      <Icon name={open ? 'chevron-up' : 'chevron-down'} size={size * 0.5} color={colors.muted} />
    </Pressable>
  );
}

/**
 * Faces only; hovering them (or tapping, on touch screens) shows `detail` underneath, e.g.
 * names and who added what. Used on trip cards, where the rest of the card opens the trip.
 */
export function FacePeek({
  people,
  detail,
  size = 26,
  label = 'Kto tam bol',
}: {
  people: Pick<Person, 'id' | 'name' | 'color'>[];
  detail: ReactNode;
  size?: number;
  label?: string;
}) {
  const [pinned, setPinned] = useState(false);
  const [overFaces, setOverFaces] = useState(false);
  const [overDetail, setOverDetail] = useState(false);
  if (!people.length) return null;
  const open = pinned || overFaces || overDetail;
  return (
    <View style={styles.peek}>
      <FacePile people={people} size={size} open={open} onPress={() => setPinned((o) => !o)} onHover={setOverFaces} label={label} />
      {open ? (
        // Staying over the detail keeps it open, so it can be read.
        <Pressable onHoverIn={() => setOverDetail(true)} onHoverOut={() => setOverDetail(false)} style={styles.detail}>
          {detail}
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 6,
    paddingLeft: 3,
    paddingRight: 9,
    paddingVertical: 3,
    borderRadius: 22,
    backgroundColor: colors.card,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
  },
  pillOpen: { borderColor: colors.accent, backgroundColor: colors.accentSoft },
  faces: { flexDirection: 'row', alignItems: 'center' },
  face: { borderWidth: 2, borderColor: colors.card },
  more: { alignItems: 'center', justifyContent: 'center', backgroundColor: colors.chip },
  moreText: { fontWeight: '700', color: colors.text },
  peek: { alignSelf: 'stretch', gap: 6 },
  detail: { backgroundColor: colors.paper, borderRadius: 12, padding: 10, gap: 6, cursor: 'auto' },
});
