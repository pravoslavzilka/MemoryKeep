import { StyleSheet, Switch, Text, View } from 'react-native';

import { ui } from '@/components/ui';
import { setKeepScreenOn, useKeepScreenOn } from '@/sync/guards';
import { colors } from '@/theme';

/** Switch: keep the phone's screen on until everything is sent (turns itself off when done). */
export function KeepScreenOnRow() {
  const keepOn = useKeepScreenOn((s) => s.on);
  return (
    <View style={styles.row}>
      <View style={{ flex: 1 }}>
        <Text style={styles.title}>Nechať obrazovku zapnutú</Text>
        <Text style={ui.muted}>Telefón nestmavne ani sa nezamkne. Vypne sa samo, keď je všetko odoslané.</Text>
      </View>
      <Switch
        value={keepOn}
        onValueChange={setKeepScreenOn}
        accessibilityLabel="Nechať obrazovku zapnutú, kým sa všetko neodošle"
        trackColor={{ true: colors.accent }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 6, padding: 12, borderRadius: 12, backgroundColor: colors.card },
  title: { fontWeight: '600', color: colors.text },
});
