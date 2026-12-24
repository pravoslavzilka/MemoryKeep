import { router, Stack } from 'expo-router';
import { useState } from 'react';
import { ScrollView } from 'react-native';

import { TripFormFields, useTripForm } from '@/components/TripForm';
import { Button, ui } from '@/components/ui';
import { getRepos } from '@/repos';

export default function NewTrip() {
  const [value, setValue] = useTripForm();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      const trip = await getRepos().tripsRepo.create({
        title: value.title,
        description: value.description,
        startDate: value.startDate.trim() || null,
        endDate: value.endDate.trim() || null,
        icon: value.icon,
        place: value.place,
      });
      router.replace({ pathname: '/trips/[tripId]', params: { tripId: trip.id } });
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setBusy(false);
    }
  };

  return (
    <ScrollView contentContainerStyle={ui.page} keyboardShouldPersistTaps="handled">
      <Stack.Screen options={{ title: 'Nový výlet' }} />
      <TripFormFields value={value} onChange={setValue} error={error} />
      <Button title="Vytvoriť výlet" icon="checkmark" variant="primary" onPress={save} busy={busy} disabled={!value.title.trim()} />
    </ScrollView>
  );
}
