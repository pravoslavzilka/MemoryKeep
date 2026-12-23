import { useState } from 'react';
import { Text, View } from 'react-native';

import type { GeoPoint } from '@/domain/types';
import { placeNameFor } from '@/lib/geocode';
import { colors } from '@/theme';

import { DateField } from './DateField';
import { IconPicker } from './IconPicker';
import { Button, Field, Input } from './ui';

export interface TripFormValue {
  title: string;
  startDate: string;
  endDate: string;
  place: string;
  description: string;
  icon: string | null;
}

/** Title, dates, location, icon and description; shared by "new trip" and "edit trip". */
export function TripFormFields({
  value,
  onChange,
  error,
  around,
}: {
  value: TripFormValue;
  onChange: (v: TripFormValue) => void;
  error?: string | null;
  /** Centre of the trip's photos, for "Suggest from photos". */
  around?: GeoPoint | null;
}) {
  const set = (patch: Partial<TripFormValue>) => onChange({ ...value, ...patch });
  const [looking, setLooking] = useState(false);
  const [lookupError, setLookupError] = useState<string | null>(null);

  const suggest = async () => {
    if (!around) return;
    setLooking(true);
    setLookupError(null);
    try {
      const name = await placeNameFor(around);
      if (name) set({ place: name });
      else setLookupError('No place name found here.');
    } catch {
      setLookupError('Could not look the place up (offline?).');
    } finally {
      setLooking(false);
    }
  };

  return (
    <View style={{ gap: 18 }}>
      <Field label="Title">
        <Input value={value.title} onChangeText={(title) => set({ title })} placeholder="Dolomites 2026" autoFocus={!value.title} />
      </Field>
      <View style={{ flexDirection: 'row', gap: 12, flexWrap: 'wrap' }}>
        <View style={{ flex: 1, minWidth: 200 }}>
          <Field label="Start date" hint="Optional">
            <DateField
              label="Start date"
              value={value.startDate}
              onChange={(startDate) => set({ startDate })}
              max={value.endDate || undefined}
              clearable
            />
          </Field>
        </View>
        <View style={{ flex: 1, minWidth: 200 }}>
          <Field label="End date" hint="Filled from photos if empty">
            <DateField
              label="End date"
              value={value.endDate}
              onChange={(endDate) => set({ endDate })}
              min={value.startDate || undefined}
              clearable
            />
          </Field>
        </View>
      </View>
      <Field
        label="Location"
        hint={
          around
            ? '“Suggest from photos” sends the rough centre of the photos (about 1 km) to an online map service.'
            : 'E.g. “High Tatras, Slovakia”.'
        }
      >
        <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
          <View style={{ flex: 1 }}>
            <Input
              value={value.place}
              onChangeText={(place) => set({ place })}
              placeholder="High Tatras, Slovakia"
              accessibilityLabel="Location"
            />
          </View>
          {around ? <Button title="Suggest from photos" icon="locate-outline" small onPress={() => void suggest()} busy={looking} /> : null}
        </View>
        {lookupError ? <Text style={{ color: colors.danger }}>{lookupError}</Text> : null}
      </Field>
      <Field label="Icon" hint="Shown on the map pin and next to the title. Tap again to remove.">
        <IconPicker value={value.icon} onChange={(icon) => set({ icon })} />
      </Field>
      <Field label="Description" hint="Markdown: **bold**, *italic*, # heading, - list">
        <Input
          value={value.description}
          onChangeText={(description) => set({ description })}
          multiline
          placeholder="What was this trip about?"
        />
      </Field>
      {error ? <Text style={{ color: colors.danger }}>{error}</Text> : null}
    </View>
  );
}

export function useTripForm(initial: Partial<TripFormValue> = {}) {
  return useState<TripFormValue>({ title: '', startDate: '', endDate: '', place: '', description: '', icon: null, ...initial });
}
