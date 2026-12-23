import * as Location from 'expo-location';
import { useState } from 'react';
import { Modal, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { formatCoord } from '@/domain/format';
import type { GeoPoint } from '@/domain/types';
import { colors } from '@/theme';

import { Map } from './Map';
import { Button } from './ui';

interface Props {
  visible: boolean;
  initial: GeoPoint | null;
  /** Where to centre when there is no initial point (e.g. the trip's centre). */
  around?: GeoPoint | null;
  onCancel: () => void;
  onPick: (point: GeoPoint | null) => void;
}

/** Full-screen map: tap to place the pin, or use the device's current location. */
export function LocationPicker(props: Props) {
  return (
    <Modal visible={props.visible} animationType="slide" onRequestClose={props.onCancel}>
      {props.visible ? <PickerBody {...props} /> : null}
    </Modal>
  );
}

function PickerBody({ initial, around, onCancel, onPick }: Props) {
  const insets = useSafeAreaInsets();
  const [pin, setPin] = useState<GeoPoint | null>(initial);
  const [locating, setLocating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fitKey, setFitKey] = useState('initial');

  const center = pin ?? around ?? null;
  const span = pin || around ? 0.05 : 60;
  const viewport = center
    ? {
        bounds: [center.lon - span, center.lat - span / 2, center.lon + span, center.lat + span / 2] as [number, number, number, number],
        key: fitKey,
      }
    : undefined;

  const useCurrent = async () => {
    setLocating(true);
    setError(null);
    try {
      const perm = await Location.requestForegroundPermissionsAsync();
      if (!perm.granted) throw new Error('Prístup k polohe nebol povolený.');
      const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
      setPin({ lat: pos.coords.latitude, lon: pos.coords.longitude });
      setFitKey(`gps:${Date.now()}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setLocating(false);
    }
  };

  return (
    <View style={styles.root}>
      <Map style={StyleSheet.absoluteFill} pin={pin} viewport={viewport} onMapPress={setPin} />
      <View style={[styles.top, { paddingTop: insets.top + 8 }]}>
        <Text style={styles.title}>Ťuknite do mapy a nastavte miesto</Text>
        <Text style={styles.coord}>{pin ? formatCoord(pin.lat, pin.lon) : 'Bez miesta'}</Text>
        {error ? <Text style={styles.error}>{error}</Text> : null}
      </View>
      <View style={[styles.bottom, { paddingBottom: insets.bottom + 12 }]}>
        <Button title="Použiť aktuálnu polohu" icon="locate-outline" onPress={useCurrent} busy={locating} />
        <View style={styles.row}>
          <Button title="Zrušiť" onPress={onCancel} style={{ flex: 1 }} />
          {initial ? <Button title="Odstrániť" variant="danger" onPress={() => onPick(null)} style={{ flex: 1 }} /> : null}
          <Button title="Uložiť" variant="primary" icon="checkmark" onPress={() => onPick(pin)} disabled={!pin} style={{ flex: 1 }} />
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  top: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    backgroundColor: 'rgba(255,255,255,0.94)',
    paddingHorizontal: 16,
    paddingBottom: 10,
    gap: 2,
  },
  title: { fontSize: 17, fontWeight: '700', color: colors.text },
  coord: { fontSize: 15, color: colors.muted },
  error: { fontSize: 15, color: colors.danger },
  bottom: { position: 'absolute', left: 0, right: 0, bottom: 0, padding: 12, gap: 8, backgroundColor: 'rgba(255,255,255,0.94)' },
  row: { flexDirection: 'row', gap: 8 },
});
