import { Pressable, StyleSheet, Text, View } from 'react-native';

import { plural } from '@/domain/format';
import type { SearchDocKind, TripMatch } from '@/domain/search';
import type { Contribution } from '@/domain/stats';
import type { Person, UUID } from '@/domain/types';
import type { Place } from '@/lib/geocode';
import type { TripSummary } from '@/repos';
import { colors, radius } from '@/theme';

import { TripCard } from '../trips/TripCard';
import { Icon, SectionTitle, type IconName } from '../ui';

const KIND: Record<SearchDocKind, { icon: IconName; label: string }> = {
  title: { icon: 'map-outline', label: 'Názov' },
  description: { icon: 'document-text-outline', label: 'Popis' },
  fact: { icon: 'stats-chart-outline', label: 'Údaj' },
  note: { icon: 'create-outline', label: 'Poznámka' },
  caption: { icon: 'image-outline', label: 'Popis fotky' },
  song: { icon: 'musical-notes-outline', label: 'Pieseň' },
  place: { icon: 'location-outline', label: 'Miesto' },
  member: { icon: 'person-outline', label: 'Člen' },
};

export function SearchResults({
  query,
  places,
  placesLoading,
  placesError,
  selectedPlace,
  onSelectPlace,
  placeTrips,
  placeTripCount,
  textMatches,
  summaries,
  peopleOf,
  contributionsOf,
  byId,
  onOpenTrip,
}: {
  query: string;
  places: Place[];
  placesLoading: boolean;
  placesError: string | null;
  selectedPlace: Place | null;
  onSelectPlace: (p: Place) => void;
  placeTrips: { tripId: UUID; count: number }[];
  /** Trips at each found place (by place id). */
  placeTripCount: (placeId: string) => number;
  textMatches: TripMatch[];
  summaries: TripSummary[];
  peopleOf: (tripId: UUID) => Person[];
  contributionsOf: (tripId: UUID) => Contribution[];
  byId: Map<UUID, Person>;
  onOpenTrip: (id: UUID) => void;
}) {
  const summary = (id: UUID) => summaries.find((s) => s.trip.id === id);
  const card = (id: UUID, children?: React.ReactNode) => {
    const s = summary(id);
    return s ? (
      <TripCard key={id} summary={s} people={peopleOf(id)} contributions={contributionsOf(id)} byId={byId} onPress={() => onOpenTrip(id)}>
        {children}
      </TripCard>
    ) : null;
  };
  const nothing = !placesLoading && placeTrips.length === 0 && textMatches.length === 0;

  return (
    <View style={styles.root}>
      <SectionTitle>Miesta</SectionTitle>
      {placesLoading ? <Text style={styles.muted}>Hľadám „{query}“ na mape…</Text> : null}
      {placesError ? (
        <Text style={styles.muted}>Hľadanie miest potrebuje internet ({placesError}). Zobrazujú sa len zhody v texte.</Text>
      ) : null}
      {!placesLoading && !placesError && places.length === 0 && query.trim().length >= 3 ? (
        <Text style={styles.muted}>Miesto „{query}“ sa nenašlo.</Text>
      ) : null}
      {query.trim().length < 3 ? <Text style={styles.muted}>Na hľadanie miest napíšte aspoň 3 písmená.</Text> : null}
      {places.length ? (
        <View style={styles.places}>
          {places.map((p) => {
            const on = selectedPlace?.id === p.id;
            return (
              <Pressable
                key={p.id}
                onPress={() => onSelectPlace(p)}
                accessibilityRole="button"
                accessibilityState={{ selected: on }}
                style={[styles.place, on && styles.placeOn]}
              >
                <Icon name="location" size={14} color={on ? '#fff' : colors.accent} />
                <View style={styles.placeText}>
                  <Text style={[styles.placeName, on && { color: '#fff' }]} numberOfLines={1}>
                    {p.name}
                  </Text>
                  <Text style={[styles.placeDetail, on && { color: '#ddd' }]} numberOfLines={1}>
                    {p.detail}
                  </Text>
                </View>
                {placeTripCount(p.id) > 0 ? (
                  <View style={[styles.count, on && { backgroundColor: '#fff' }]}>
                    <Text style={[styles.countText, on && { color: colors.text }]}>{plural(placeTripCount(p.id), 'trip')}</Text>
                  </View>
                ) : null}
              </Pressable>
            );
          })}
        </View>
      ) : null}
      {selectedPlace ? (
        placeTrips.length ? (
          <View style={styles.list}>
            <Text style={styles.heading}>
              {selectedPlace.name}: {plural(placeTrips.length, 'trip')}
            </Text>
            {placeTrips.map((t) =>
              card(
                t.tripId,
                <Text style={styles.hitText}>
                  <Icon name="location-outline" size={12} color={colors.accent} /> {plural(t.count, 'photoOrNote')} z tohto miesta
                </Text>,
              ),
            )}
          </View>
        ) : (
          <Text style={styles.muted}>Z miesta {selectedPlace.name} zatiaľ nie sú žiadne fotky ani poznámky.</Text>
        )
      ) : places.length > 0 ? (
        <Text style={styles.muted}>Z týchto miest nemáte z výletov žiadne fotky ani poznámky — ťuknutím si miesto pozriete na mape.</Text>
      ) : null}

      <SectionTitle>Text vo výletoch</SectionTitle>
      {textMatches.length === 0 ? (
        <Text style={styles.muted}>
          Žiadny výlet nespomína „{query}“ v názve, mieste, popise, údajoch, poznámkach, popisoch fotiek, piesňach ani členoch.
        </Text>
      ) : (
        <View style={styles.list}>
          {textMatches.map((m) =>
            card(
              m.tripId,
              <View style={styles.hits}>
                {m.hits.map((h, i) => (
                  <View key={i} style={styles.hit}>
                    <Icon name={KIND[h.kind].icon} size={12} color={colors.muted} />
                    <Text style={styles.hitText} numberOfLines={2}>
                      <Text style={styles.hitKind}>{KIND[h.kind].label}: </Text>
                      {h.snippet}
                    </Text>
                  </View>
                ))}
              </View>,
            ),
          )}
        </View>
      )}
      {nothing && !placesError ? <Text style={styles.muted}>Nič sa nenašlo. Skúste iné miesto alebo slovo.</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { gap: 10 },
  muted: { color: colors.muted, fontSize: 15 },
  places: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  place: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: radius.md,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
    maxWidth: 280,
  },
  placeOn: { backgroundColor: colors.chipActive, borderColor: colors.chipActive },
  placeText: { flexShrink: 1 },
  count: { backgroundColor: colors.accentSoft, borderRadius: 8, paddingHorizontal: 6, paddingVertical: 1 },
  countText: { fontSize: 13, fontWeight: '700', color: colors.accent },
  placeName: { fontWeight: '700', color: colors.text, fontSize: 16 },
  placeDetail: { color: colors.muted, fontSize: 13 },
  heading: { fontWeight: '700', color: colors.text },
  list: { gap: 8 },
  hits: { gap: 2, marginTop: 2 },
  hit: { flexDirection: 'row', gap: 4, alignItems: 'flex-start' },
  hitText: { fontSize: 14, color: colors.text, flex: 1 },
  hitKind: { fontWeight: '700', color: colors.muted },
});
