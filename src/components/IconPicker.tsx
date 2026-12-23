import { Pressable, StyleSheet, Text, View } from 'react-native';

import { TRIP_ICONS } from '@/domain/members';
import { colors, radius } from '@/theme';

/** Grid of emoji for a trip's icon; tapping the selected one clears it. */
export function IconPicker({ value, onChange }: { value: string | null; onChange: (icon: string | null) => void }) {
  return (
    <View style={styles.grid}>
      {TRIP_ICONS.map((icon) => {
        const on = value === icon;
        return (
          <Pressable
            key={icon}
            onPress={() => onChange(on ? null : icon)}
            accessibilityRole="button"
            accessibilityLabel={`Ikona ${icon}`}
            accessibilityState={{ selected: on }}
            style={[styles.cell, on && styles.on]}
          >
            <Text style={styles.emoji}>{icon}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  cell: {
    width: 44,
    height: 44,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.card,
    borderWidth: 2,
    borderColor: colors.border,
  },
  on: { borderColor: colors.accent, backgroundColor: colors.accentSoft },
  emoji: { fontSize: 26 },
});
