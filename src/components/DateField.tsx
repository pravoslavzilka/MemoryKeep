// iOS / Android: the system date & time pickers.
import DateTimePicker, { type DateTimePickerEvent } from '@react-native-community/datetimepicker';
import { useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';

import { formatDayLong } from '@/domain/format';
import { colors, radius, type } from '@/theme';

import type { DateFieldProps, OffsetFieldProps, TimeFieldProps } from './DateField.types';
import { Icon, Input } from './ui';

const pad = (n: number) => String(n).padStart(2, '0');
// Pickers work with local Date objects; only the calendar fields are used.
const toDate = (day: string) => {
  const [y, m, d] = day.split('-').map(Number) as [number, number, number];
  return new Date(y, m - 1, d, 12);
};
const fromDate = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

export function DateField({ value, onChange, label, min, max, clearable }: DateFieldProps) {
  const [open, setOpen] = useState(false);
  const pick = (e: DateTimePickerEvent, d?: Date) => {
    if (Platform.OS === 'android') setOpen(false);
    if (e.type === 'set' && d) onChange(fromDate(d));
  };
  return (
    <View style={{ gap: 6 }}>
      <View style={styles.row}>
        <Pressable onPress={() => setOpen((o) => !o)} accessibilityRole="button" accessibilityLabel={label} style={styles.box}>
          <Icon name="calendar-outline" size={18} color={colors.muted} />
          <Text style={[styles.text, !value && styles.placeholder]}>{value ? formatDayLong(value) : 'Vyberte dátum'}</Text>
        </Pressable>
        {clearable && value ? (
          <Pressable onPress={() => onChange('')} accessibilityLabel={`Vymazať: ${label}`} hitSlop={8}>
            <Icon name="close-circle" size={20} color={colors.muted} />
          </Pressable>
        ) : null}
      </View>
      {open ? (
        <DateTimePicker
          value={value ? toDate(value) : new Date()}
          mode="date"
          display={Platform.OS === 'ios' ? 'inline' : 'default'}
          minimumDate={min ? toDate(min) : undefined}
          maximumDate={max ? toDate(max) : undefined}
          locale="sk-SK"
          onChange={pick}
        />
      ) : null}
    </View>
  );
}

export function TimeField({ value, onChange, label }: TimeFieldProps) {
  const [open, setOpen] = useState(false);
  const [h, m] = (value || '12:00').split(':').map(Number) as [number, number];
  const pick = (e: DateTimePickerEvent, d?: Date) => {
    if (Platform.OS === 'android') setOpen(false);
    if (e.type === 'set' && d) onChange(`${pad(d.getHours())}:${pad(d.getMinutes())}`);
  };
  return (
    <View style={{ gap: 6 }}>
      <Pressable onPress={() => setOpen((o) => !o)} accessibilityRole="button" accessibilityLabel={label} style={styles.box}>
        <Icon name="time-outline" size={18} color={colors.muted} />
        <Text style={[styles.text, !value && styles.placeholder]}>{value || 'Čas'}</Text>
      </Pressable>
      {open ? (
        <DateTimePicker
          value={new Date(2000, 0, 1, h, m)}
          mode="time"
          is24Hour
          locale="sk-SK"
          display={Platform.OS === 'ios' ? 'spinner' : 'default'}
          onChange={pick}
        />
      ) : null}
    </View>
  );
}

export function OffsetField({ value, onChange, label }: OffsetFieldProps) {
  return <Input value={value} onChangeText={onChange} placeholder="+02:00" autoCapitalize="none" accessibilityLabel={label} />;
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  box: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    height: 48,
    paddingHorizontal: 12,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
  },
  text: { fontSize: type.md, color: colors.text },
  placeholder: { color: colors.muted },
});
