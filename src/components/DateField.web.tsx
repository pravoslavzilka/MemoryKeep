// Web: the browser's own calendar / clock pickers (<input type="date|time">).
import type { CSSProperties } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { colors, radius, type } from '@/theme';

import { OFFSETS, type DateFieldProps, type OffsetFieldProps, type TimeFieldProps } from './DateField.types';
import { Icon } from './ui';

const box: CSSProperties = {
  boxSizing: 'border-box',
  width: '100%',
  minWidth: 0,
  height: 48,
  padding: '0 12px',
  fontSize: type.md,
  fontFamily: 'inherit',
  color: colors.text,
  background: colors.card,
  border: `1px solid ${colors.border}`,
  borderRadius: radius.md,
  outline: 'none',
  colorScheme: 'light',
};

export function DateField({ value, onChange, label, min, max, clearable }: DateFieldProps) {
  return (
    <View style={styles.row}>
      <input
        type="date"
        aria-label={label}
        value={value}
        min={min}
        max={max}
        onChange={(e) => onChange(e.currentTarget.value)}
        style={box}
      />
      {clearable && value ? (
        <Pressable onPress={() => onChange('')} accessibilityLabel={`Vymazať: ${label}`} hitSlop={8} style={styles.clear}>
          <Icon name="close-circle" size={20} color={colors.muted} />
        </Pressable>
      ) : null}
    </View>
  );
}

export function TimeField({ value, onChange, label }: TimeFieldProps) {
  return <input type="time" aria-label={label} value={value} onChange={(e) => onChange(e.currentTarget.value)} style={box} />;
}

export function OffsetField({ value, onChange, label }: OffsetFieldProps) {
  const options = OFFSETS.includes(value) ? OFFSETS : [value, ...OFFSETS];
  return (
    <select aria-label={label} value={value} onChange={(e) => onChange(e.currentTarget.value)} style={box}>
      {options.map((o) => (
        <option key={o} value={o}>
          UTC{o}
        </option>
      ))}
    </select>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  clear: { padding: 4 },
});
