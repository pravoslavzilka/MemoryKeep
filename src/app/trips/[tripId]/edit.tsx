import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { ScrollView, Text, View } from 'react-native';

import { TripFormFields, useTripForm } from '@/components/TripForm';
import { Button, Chip, Field, IconButton, Input, SectionTitle, ui } from '@/components/ui';
import { centroid } from '@/domain/geo';
import type { GeoPoint, Person, Trip, TripFact } from '@/domain/types';
import { useRepoQuery } from '@/hooks/useRepoQuery';
import { confirm } from '@/lib/confirm';
import { getRepos } from '@/repos';
import { colors } from '@/theme';

export default function EditTrip() {
  const { tripId } = useLocalSearchParams<{ tripId: string }>();
  const { data } = useRepoQuery(
    async ({ tripsRepo, peopleRepo, mediaRepo }) => ({
      trip: await tripsRepo.get(tripId),
      center: centroid((await mediaRepo.listGeotagged(tripId)).flatMap((m) => (m.location ? [m.location] : []))),
      people: await peopleRepo.listForTrip(tripId),
      everyone: await peopleRepo.list(),
    }),
    [tripId],
    { tripId, topics: ['trips', 'people'] },
  );

  if (!data) return null;
  if (!data.trip) return <Text style={{ padding: 24 }}>Trip not found.</Text>;
  return <EditTripForm trip={data.trip} people={data.people} everyone={data.everyone} center={data.center} />;
}

function EditTripForm({ trip, people, everyone, center }: { trip: Trip; people: Person[]; everyone: Person[]; center: GeoPoint | null }) {
  const tripId = trip.id;
  const [form, setForm] = useTripForm({
    title: trip.title,
    startDate: trip.startDate ?? '',
    endDate: trip.endDate ?? '',
    description: trip.description,
    icon: trip.icon,
    place: trip.place ?? '',
  });
  const [facts, setFacts] = useState<TripFact[]>(trip.facts);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [newPerson, setNewPerson] = useState('');
  const data = { trip, people, everyone };

  const { peopleRepo, tripsRepo } = getRepos();
  const onTrip = new Set(data.people.map((p) => p.id));
  const suggestions = data.everyone.filter(
    (p) => !onTrip.has(p.id) && (newPerson.trim() === '' || p.name.toLowerCase().includes(newPerson.trim().toLowerCase())),
  );

  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      await tripsRepo.update(tripId, {
        title: form.title,
        description: form.description,
        startDate: form.startDate.trim() || null,
        endDate: form.endDate.trim() || null,
        icon: form.icon,
        place: form.place,
        facts,
      });
      router.back();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setBusy(false);
    }
  };

  const addPerson = async (name: string) => {
    if (!name.trim()) return;
    await peopleRepo.addByNameToTrip(tripId, name);
    setNewPerson('');
  };

  const remove = async () => {
    if (await confirm('Delete trip?', `"${trip.title}" and everything in it will be hidden.`, 'Delete', true)) {
      await tripsRepo.softDelete(tripId);
      router.dismissTo('/');
    }
  };

  const setFact = (i: number, patch: Partial<TripFact>) => setFacts((fs) => fs.map((f, j) => (j === i ? { ...f, ...patch } : f)));

  return (
    <ScrollView contentContainerStyle={ui.page} keyboardShouldPersistTaps="handled">
      <Stack.Screen options={{ title: 'Edit trip' }} />
      <TripFormFields value={form} onChange={setForm} around={center} />

      <SectionTitle>People</SectionTitle>
      <View style={ui.wrap}>
        {data.people.length === 0 ? <Text style={ui.muted}>No one added yet.</Text> : null}
        {data.people.map((p) => (
          <Chip key={p.id} label={p.name} onRemove={() => void peopleRepo.removeFromTrip(tripId, p.id)} />
        ))}
      </View>
      <View style={ui.row}>
        <View style={{ flex: 1 }}>
          <Input
            value={newPerson}
            onChangeText={setNewPerson}
            placeholder="Add a name"
            onSubmitEditing={() => void addPerson(newPerson)}
            returnKeyType="done"
          />
        </View>
        <Button title="Add" icon="person-add-outline" onPress={() => void addPerson(newPerson)} disabled={!newPerson.trim()} />
      </View>
      {suggestions.length ? (
        <View style={ui.wrap}>
          {suggestions.slice(0, 12).map((p) => (
            <Chip key={p.id} label={`+ ${p.name}`} onPress={() => void peopleRepo.addToTrip(tripId, p.id)} />
          ))}
        </View>
      ) : null}

      <SectionTitle
        right={<Button title="Add fact" icon="add" small onPress={() => setFacts((fs) => [...fs, { label: '', value: '' }])} />}
      >
        Interesting facts
      </SectionTitle>
      {facts.length === 0 ? (
        <Text style={ui.muted}>E.g. “Distance hiked — 64 km”, “Highest point — 3 343 m”, “Weather — sunny, 28 °C”.</Text>
      ) : null}
      {facts.map((f, i) => (
        <View key={i} style={ui.row}>
          <View style={{ flex: 1 }}>
            <Field label="Label">
              <Input value={f.label} onChangeText={(label) => setFact(i, { label })} placeholder="Distance hiked" />
            </Field>
          </View>
          <View style={{ flex: 1 }}>
            <Field label="Value">
              <Input value={f.value} onChangeText={(value) => setFact(i, { value })} placeholder="64 km" />
            </Field>
          </View>
          <View style={{ paddingTop: 22 }}>
            <IconButton
              icon="trash-outline"
              label="Remove fact"
              color={colors.danger}
              onPress={() => setFacts((fs) => fs.filter((_, j) => j !== i))}
            />
          </View>
        </View>
      ))}

      {error ? <Text style={{ color: colors.danger }}>{error}</Text> : null}
      <Button title="Save" icon="checkmark" variant="primary" onPress={save} busy={busy} disabled={!form.title.trim()} />
      <Button title="Delete trip" icon="trash-outline" variant="danger" onPress={remove} />
    </ScrollView>
  );
}
