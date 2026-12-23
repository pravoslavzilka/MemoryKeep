import { useState } from 'react';
import { Text, View } from 'react-native';

import { IconPicker } from './IconPicker';
import { Field, Input } from './ui';

export interface TripFormValue {
  title: string;
  startDate: string;
  endDate: string;
  description: string;
  icon: string | null;
}

/** Title, dates and description; shared by "new trip" and "edit trip". */
export function TripFormFields({
  value,
  onChange,
  error,
}: {
  value: TripFormValue;
  onChange: (v: TripFormValue) => void;
  error?: string | null;
}) {
  const set = (patch: Partial<TripFormValue>) => onChange({ ...value, ...patch });
  return (
    <View style={{ gap: 16 }}>
      <Field label="Title">
        <Input value={value.title} onChangeText={(title) => set({ title })} placeholder="Dolomites 2026" autoFocus={!value.title} />
      </Field>
      <View style={{ flexDirection: 'row', gap: 12 }}>
        <View style={{ flex: 1 }}>
          <Field label="Start date" hint="YYYY-MM-DD, optional">
            <Input
              value={value.startDate}
              onChangeText={(startDate) => set({ startDate })}
              placeholder="2026-07-10"
              autoCapitalize="none"
            />
          </Field>
        </View>
        <View style={{ flex: 1 }}>
          <Field label="End date" hint="Filled from photos if empty">
            <Input value={value.endDate} onChangeText={(endDate) => set({ endDate })} placeholder="2026-07-20" autoCapitalize="none" />
          </Field>
        </View>
      </View>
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
      {error ? <Text style={{ color: '#c92a2a' }}>{error}</Text> : null}
    </View>
  );
}

export function useTripForm(initial: Partial<TripFormValue> = {}) {
  return useState<TripFormValue>({ title: '', startDate: '', endDate: '', description: '', icon: null, ...initial });
}
