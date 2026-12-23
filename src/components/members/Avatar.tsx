import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { initials } from '@/domain/members';
import type { Person, UUID } from '@/domain/types';
import { colors } from '@/theme';

/** Coloured circle with a member's initials. */
export function Avatar({ person, size = 24 }: { person: Pick<Person, 'name' | 'color'> | null | undefined; size?: number }) {
  return (
    <View
      style={[styles.avatar, { width: size, height: size, borderRadius: size / 2, backgroundColor: person?.color ?? '#adb5bd' }]}
      accessibilityElementsHidden
    >
      <Text style={[styles.initials, { fontSize: size * 0.42 }]}>{person ? initials(person.name) : '?'}</Text>
    </View>
  );
}

/** Avatar + name, optionally pressable / selected. */
export function MemberChip({
  person,
  active,
  onPress,
  suffix,
}: {
  person: Pick<Person, 'name' | 'color'> | null;
  active?: boolean;
  onPress?: () => void;
  suffix?: string;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      accessibilityRole={onPress ? 'button' : undefined}
      accessibilityState={{ selected: !!active }}
      accessibilityLabel={person?.name ?? 'Unknown'}
      style={[styles.chip, active && styles.chipActive, active && person?.color ? { borderColor: person.color } : null]}
    >
      <Avatar person={person} size={20} />
      <Text style={[styles.chipText, active && { color: colors.text }]} numberOfLines={1}>
        {person?.name ?? 'Unknown'}
        {suffix ? <Text style={styles.suffix}> {suffix}</Text> : null}
      </Text>
    </Pressable>
  );
}

/** Pick one member (or "nobody" when `allowNone`). */
export function MemberPicker({
  members,
  value,
  onChange,
  allowNone,
  noneLabel = 'Unknown',
}: {
  members: Person[];
  value: UUID | null;
  onChange: (id: UUID | null) => void;
  allowNone?: boolean;
  noneLabel?: string;
}) {
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row} keyboardShouldPersistTaps="handled">
      {members.map((p) => (
        <MemberChip key={p.id} person={p} active={value === p.id} onPress={() => onChange(p.id)} />
      ))}
      {allowNone ? (
        <Pressable
          onPress={() => onChange(null)}
          accessibilityRole="button"
          accessibilityState={{ selected: value === null }}
          style={[styles.chip, value === null && styles.chipActive]}
        >
          <Text style={styles.chipText}>{noneLabel}</Text>
        </Pressable>
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  avatar: { alignItems: 'center', justifyContent: 'center' },
  initials: { color: '#fff', fontWeight: '800' },
  row: { gap: 6, alignItems: 'center' },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingLeft: 4,
    paddingRight: 10,
    paddingVertical: 4,
    borderRadius: 16,
    backgroundColor: colors.chip,
    borderWidth: 2,
    borderColor: 'transparent',
    maxWidth: 200,
  },
  chipActive: { backgroundColor: '#fff', borderColor: colors.chipActive },
  chipText: { fontSize: 13, fontWeight: '600', color: colors.text },
  suffix: { fontWeight: '400', color: colors.muted },
});
