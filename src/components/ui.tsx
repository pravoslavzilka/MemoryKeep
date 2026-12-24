import Ionicons from '@expo/vector-icons/Ionicons';
import type { ComponentProps, ComponentRef, ReactNode, Ref } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View, type TextInputProps, type ViewStyle } from 'react-native';

import { colors, fonts, radius, shadow, type } from '@/theme';

export type IconName = ComponentProps<typeof Ionicons>['name'];

export function Icon({ name, size = 20, color = colors.text }: { name: IconName; size?: number; color?: string }) {
  return <Ionicons name={name} size={size} color={color} />;
}

interface ButtonProps {
  title: string;
  onPress: () => void;
  icon?: IconName;
  variant?: 'primary' | 'secondary' | 'danger' | 'ghost';
  disabled?: boolean;
  busy?: boolean;
  small?: boolean;
  style?: ViewStyle;
  /** Text/icon colour override (e.g. on dark backgrounds). */
  tint?: string;
}

export function Button({ title, onPress, icon, variant = 'secondary', disabled, busy, small, style, tint }: ButtonProps) {
  const fg = tint ?? (variant === 'primary' ? colors.accentText : variant === 'danger' ? colors.danger : colors.text);
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      disabled={disabled || busy}
      style={({ pressed }) => [
        styles.button,
        small && styles.buttonSmall,
        variant === 'primary' && { backgroundColor: colors.accent, borderColor: colors.accent },
        variant === 'ghost' && { backgroundColor: 'transparent', borderColor: 'transparent' },
        (disabled || busy) && { opacity: 0.5 },
        pressed && { opacity: 0.75 },
        style,
      ]}
    >
      {busy ? <ActivityIndicator size="small" color={fg} /> : icon ? <Icon name={icon} size={small ? 16 : 18} color={fg} /> : null}
      <Text style={[styles.buttonText, small && styles.buttonTextSmall, { color: fg }]}>{title}</Text>
    </Pressable>
  );
}

export function IconButton({
  icon,
  onPress,
  label,
  color = colors.text,
  background = 'rgba(255,255,255,0.92)',
  size = 22,
}: {
  icon: IconName;
  onPress: () => void;
  label: string;
  color?: string;
  background?: string;
  size?: number;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      hitSlop={8}
      style={({ pressed }) => [styles.iconButton, { backgroundColor: background }, pressed && { opacity: 0.7 }]}
    >
      <Icon name={icon} size={size} color={color} />
    </Pressable>
  );
}

export function Chip({
  label,
  active,
  onPress,
  color,
  onRemove,
  floating,
}: {
  label: string;
  active?: boolean;
  onPress?: () => void;
  color?: string;
  onRemove?: () => void;
  /** White with a shadow, for chips floating over the map. */
  floating?: boolean;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      accessibilityRole={onPress ? 'button' : undefined}
      accessibilityState={{ selected: !!active }}
      style={[
        styles.chip,
        floating && styles.chipFloating,
        active && { backgroundColor: colors.chipActive },
        color && !active ? { borderColor: color } : null,
      ]}
    >
      {color ? <View style={[styles.dot, { backgroundColor: color }]} /> : null}
      <Text style={[styles.chipText, active && { color: '#fff' }]} numberOfLines={1}>
        {label}
      </Text>
      {onRemove ? (
        <Pressable onPress={onRemove} hitSlop={8} accessibilityLabel={`Odstrániť ${label}`}>
          <Icon name="close" size={14} color={active ? '#fff' : colors.muted} />
        </Pressable>
      ) : null}
    </Pressable>
  );
}

export function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: string }) {
  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      {children}
      {hint ? <Text style={styles.hint}>{hint}</Text> : null}
    </View>
  );
}

export function Input({ ref, ...props }: TextInputProps & { ref?: Ref<ComponentRef<typeof TextInput>> }) {
  return (
    <TextInput
      ref={ref}
      placeholderTextColor="#9a9da3"
      {...props}
      style={[styles.input, props.multiline && styles.multiline, props.style]}
    />
  );
}

export function SectionTitle({ children, right, icon }: { children: ReactNode; right?: ReactNode; icon?: IconName }) {
  return (
    <View style={styles.sectionRow}>
      <View style={styles.sectionLeft}>
        {icon ? <Icon name={icon} size={20} color={colors.accent} /> : null}
        <Text style={styles.sectionTitle} accessibilityRole="header">
          {children}
        </Text>
      </View>
      {right}
    </View>
  );
}

/** A paper card with a soft shadow. */
export function Card({
  children,
  style,
  onPress,
  label,
}: {
  children: ReactNode;
  style?: ViewStyle | ViewStyle[];
  onPress?: () => void;
  label?: string;
}) {
  if (onPress) {
    return (
      <Pressable
        onPress={onPress}
        accessibilityRole="button"
        accessibilityLabel={label}
        style={({ pressed }) => [ui.card, style, pressed && { opacity: 0.85 }]}
      >
        {children}
      </Pressable>
    );
  }
  return <View style={[ui.card, style]}>{children}</View>;
}

export function Empty({ icon, title, text, action }: { icon: IconName; title: string; text?: string; action?: ReactNode }) {
  return (
    <View style={styles.empty}>
      <Icon name={icon} size={36} color={colors.muted} />
      <Text style={styles.emptyTitle}>{title}</Text>
      {text ? <Text style={styles.emptyText}>{text}</Text> : null}
      {action}
    </View>
  );
}

export const ui = StyleSheet.create({
  page: { padding: 18, gap: 18, paddingBottom: 56, maxWidth: 760, width: '100%', alignSelf: 'center' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  muted: { color: colors.muted },
  small: { fontSize: type.sm, color: colors.muted },
  title: { fontSize: type.xxl, fontWeight: '700', color: colors.text, fontFamily: fonts.serif },
  card: {
    backgroundColor: colors.card,
    borderRadius: radius.lg,
    padding: 16,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    ...shadow,
  },
});

const styles = StyleSheet.create({
  button: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: 16,
    paddingVertical: 11,
    borderRadius: radius.md,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
  },
  buttonSmall: { paddingHorizontal: 12, paddingVertical: 7 },
  buttonText: { fontSize: 17, fontWeight: '600' },
  buttonTextSmall: { fontSize: 15 },
  iconButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOpacity: 0.15,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 1 },
    elevation: 3,
  },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 18,
    backgroundColor: colors.chip,
    borderWidth: 1,
    borderColor: 'transparent',
    maxWidth: 220,
  },
  chipFloating: {
    backgroundColor: colors.card,
    shadowColor: '#000',
    shadowOpacity: 0.15,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 1 },
    elevation: 3,
  },
  chipText: { fontSize: 15, fontWeight: '600', color: colors.text },
  dot: { width: 8, height: 8, borderRadius: 4 },
  field: { gap: 6 },
  label: { fontSize: type.sm, fontWeight: '700', color: colors.text },
  hint: { fontSize: type.xs, color: colors.muted },
  input: {
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: type.md,
    color: colors.text,
    // Web: a warm focus ring instead of the browser's black one.
    outlineColor: colors.accent,
  },
  multiline: { minHeight: 120, textAlignVertical: 'top' },
  sectionRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  sectionLeft: { flexDirection: 'row', alignItems: 'center', gap: 8, flexShrink: 1 },
  sectionTitle: { fontSize: type.lg, fontWeight: '700', color: colors.text, fontFamily: fonts.serif },
  empty: { alignItems: 'center', gap: 8, padding: 24 },
  emptyTitle: { fontSize: 19, fontWeight: '600', color: colors.text, textAlign: 'center' },
  emptyText: { color: colors.muted, textAlign: 'center' },
});
