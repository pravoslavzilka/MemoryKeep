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
      else setLookupError('Pre toto miesto sa nenašiel názov.');
    } catch {
      setLookupError('Miesto sa nepodarilo vyhľadať (ste offline?).');
    } finally {
      setLooking(false);
    }
  };

  return (
    <View style={{ gap: 18 }}>
      <Field label="Názov">
        <Input value={value.title} onChangeText={(title) => set({ title })} placeholder="Dolomity 2026" autoFocus={!value.title} />
      </Field>
      <View style={{ flexDirection: 'row', gap: 12, flexWrap: 'wrap' }}>
        <View style={{ flex: 1, minWidth: 200 }}>
          <Field label="Začiatok" hint="Nepovinné">
            <DateField
              label="Začiatok"
              value={value.startDate}
              onChange={(startDate) => set({ startDate })}
              max={value.endDate || undefined}
              clearable
            />
          </Field>
        </View>
        <View style={{ flex: 1, minWidth: 200 }}>
          <Field label="Koniec" hint="Ak je prázdny, doplní sa z fotiek">
            <DateField
              label="Koniec"
              value={value.endDate}
              onChange={(endDate) => set({ endDate })}
              min={value.startDate || undefined}
              clearable
            />
          </Field>
        </View>
      </View>
      <Field
        label="Miesto"
        hint={
          around
            ? '„Navrhnúť z fotiek“ pošle približný stred fotiek (na cca 1 km) online mapovej službe.'
            : 'Napr. „Vysoké Tatry, Slovensko“.'
        }
      >
        <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
          <View style={{ flex: 1 }}>
            <Input
              value={value.place}
              onChangeText={(place) => set({ place })}
              placeholder="Vysoké Tatry, Slovensko"
              accessibilityLabel="Miesto"
            />
          </View>
          {around ? <Button title="Navrhnúť z fotiek" icon="locate-outline" small onPress={() => void suggest()} busy={looking} /> : null}
        </View>
        {lookupError ? <Text style={{ color: colors.danger }}>{lookupError}</Text> : null}
      </Field>
      <Field label="Ikona" hint="Zobrazí sa na mape a pri názve. Ďalším ťuknutím ju odstránite.">
        <IconPicker value={value.icon} onChange={(icon) => set({ icon })} />
      </Field>
      <Field label="Popis" hint="Markdown: **tučné**, *kurzíva*, # nadpis, - zoznam">
        <Input
          value={value.description}
          onChangeText={(description) => set({ description })}
          multiline
          placeholder="O čom bol tento výlet?"
        />
      </Field>
      {error ? <Text style={{ color: colors.danger }}>{error}</Text> : null}
    </View>
  );
}

export function useTripForm(initial: Partial<TripFormValue> = {}) {
  return useState<TripFormValue>({ title: '', startDate: '', endDate: '', place: '', description: '', icon: null, ...initial });
}
