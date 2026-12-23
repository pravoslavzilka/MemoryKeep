import { FlashList } from '@shopify/flash-list';
import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { BottomSheet, type SheetSnap } from '@/components/BottomSheet';
import { clampPadding, Map, type MapPoint } from '@/components/Map';
import { TripCard } from '@/components/trips/TripCard';
import { Button, Chip, Empty, Icon } from '@/components/ui';
import { matchesFilter, tripYears } from '@/domain/filters';
import { boundsOf } from '@/domain/timeline';
import { useRepoQuery } from '@/hooks/useRepoQuery';
import { useUi } from '@/state/uiStore';
import { colors } from '@/theme';

const TRIP_PIN = '#d9480f';

export default function HomeMap() {
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const [snap, setSnap] = useState<SheetSnap>('half');
  const [selected, setSelected] = useState<string | null>(null);
  const { years, personIds, toggleYear, togglePerson, clearFilters } = useUi();

  const { data } = useRepoQuery(
    async ({ tripsRepo, peopleRepo }) => {
      const [summaries, people] = await Promise.all([tripsRepo.listSummaries(), peopleRepo.list()]);
      return { summaries, people };
    },
    [],
    { topics: ['trips', 'media', 'people'] },
  );
  const summaries = useMemo(() => data?.summaries ?? [], [data]);
  const people = useMemo(() => data?.people ?? [], [data]);
  const nameOf = useMemo(() => new globalThis.Map(people.map((p) => [p.id, p.name])), [people]);

  const allYears = useMemo(() => {
    const ys = new Set<number>();
    for (const s of summaries)
      for (const y of tripYears({ ...s.trip, firstTakenAt: s.firstTakenAt, lastTakenAt: s.lastTakenAt })) ys.add(y);
    return [...ys].sort((a, b) => b - a);
  }, [summaries]);

  const filtered = useMemo(
    () =>
      summaries.filter((s) =>
        matchesFilter(
          {
            tripId: s.trip.id,
            startDate: s.trip.startDate,
            endDate: s.trip.endDate,
            firstTakenAt: s.firstTakenAt,
            lastTakenAt: s.lastTakenAt,
            personIds: s.personIds,
          },
          { years, personIds },
        ),
      ),
    [summaries, years, personIds],
  );

  const points: MapPoint[] = useMemo(
    () =>
      filtered.flatMap((s) =>
        s.center
          ? [{ id: s.trip.id, lat: s.center.lat, lon: s.center.lon, kind: 'trip' as const, color: TRIP_PIN, title: s.trip.title }]
          : [],
      ),
    [filtered],
  );

  const sheetTop = snap === 'full' ? height * 0.08 : snap === 'half' ? height * 0.48 : height - 150;
  const bounds = boundsOf(points.map((p) => ({ lat: p.lat, lon: p.lon })));
  const viewport = bounds
    ? {
        bounds,
        key: `${points.map((p) => p.id).join(',')}`,
        maxZoom: 9,
        padding: clampPadding({ top: insets.top + 110, left: 40, right: 40, bottom: Math.max(60, height - sheetTop + 30) }, width, height),
      }
    : undefined;

  const selectedSummary = selected ? filtered.find((s) => s.trip.id === selected) : undefined;
  const open = (id: string) => router.push({ pathname: '/trips/[tripId]', params: { tripId: id } });
  const filtering = years.length > 0 || personIds.length > 0;

  return (
    <View style={styles.root}>
      <Map style={StyleSheet.absoluteFill} points={points} cluster viewport={viewport} onPointPress={setSelected} />

      {/* Filters */}
      <View style={[styles.filters, { paddingTop: insets.top + 8 }]} pointerEvents="box-none">
        <View style={styles.brandRow} pointerEvents="box-none">
          <Text style={styles.brand}>MemoryKeep</Text>
          {filtering ? <Chip label="Clear filters" onPress={clearFilters} /> : null}
        </View>
        {allYears.length > 0 ? (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
            {allYears.map((y) => (
              <Chip key={y} label={String(y)} active={years.includes(y)} onPress={() => toggleYear(y)} />
            ))}
          </ScrollView>
        ) : null}
        {people.length > 0 ? (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
            {people.map((p) => (
              <Chip key={p.id} label={p.name} active={personIds.includes(p.id)} onPress={() => togglePerson(p.id)} />
            ))}
          </ScrollView>
        ) : null}
      </View>

      {/* Tapped trip */}
      {selectedSummary ? (
        <View style={[styles.popup, { bottom: height - sheetTop + 12 }]}>
          <TripCard
            summary={selectedSummary}
            people={selectedSummary.personIds.map((id) => nameOf.get(id) ?? '')}
            onPress={() => open(selectedSummary.trip.id)}
            compact
          />
          <View style={styles.popupClose}>
            <Chip label="Close" onPress={() => setSelected(null)} />
          </View>
        </View>
      ) : null}

      <BottomSheet
        snap={snap}
        onSnapChange={setSnap}
        header={
          <View style={styles.sheetHeader}>
            <Text style={styles.sheetTitle}>
              {filtering
                ? `${filtered.length} of ${summaries.length} trips`
                : summaries.length === 1
                  ? '1 trip'
                  : `${summaries.length} trips`}
            </Text>
            <Button title="New trip" icon="add" variant="primary" small onPress={() => router.push('/trips/new')} />
          </View>
        }
      >
        <FlashList
          data={filtered}
          keyExtractor={(s) => s.trip.id}
          contentContainerStyle={{ paddingHorizontal: 12, paddingBottom: insets.bottom + 24 }}
          ItemSeparatorComponent={() => <View style={{ height: 8 }} />}
          renderItem={({ item }) => (
            <TripCard summary={item} people={item.personIds.map((id) => nameOf.get(id) ?? '')} onPress={() => open(item.trip.id)} />
          )}
          ListEmptyComponent={
            data ? (
              summaries.length === 0 ? (
                <Empty
                  icon="map-outline"
                  title="No trips yet"
                  text="Create a trip, then import photos — they'll appear here on the map."
                  action={<Button title="Create your first trip" icon="add" variant="primary" onPress={() => router.push('/trips/new')} />}
                />
              ) : (
                <Empty
                  icon="filter-outline"
                  title="No trips match these filters"
                  action={<Button title="Clear filters" onPress={clearFilters} />}
                />
              )
            ) : null
          }
        />
      </BottomSheet>

      {summaries.length > 0 && points.length === 0 && filtered.length > 0 ? (
        <View style={[styles.hint, { top: insets.top + 120 }]} pointerEvents="none">
          <Icon name="information-circle-outline" size={16} color={colors.muted} />
          <Text style={styles.hintText}>Trips appear on the map once they have photos with GPS.</Text>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  filters: { position: 'absolute', left: 0, right: 0, top: 0, gap: 6 },
  brandRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 12 },
  brand: {
    fontSize: 20,
    fontWeight: '800',
    color: colors.text,
    backgroundColor: 'rgba(255,255,255,0.9)',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 8,
    overflow: 'hidden',
  },
  chips: { gap: 6, paddingHorizontal: 12 },
  sheetHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, paddingBottom: 10 },
  sheetTitle: { fontSize: 18, fontWeight: '700', color: colors.text },
  popup: { position: 'absolute', left: 12, right: 12, maxWidth: 520, alignSelf: 'center' },
  popupClose: { position: 'absolute', right: 8, top: -36 },
  hint: {
    position: 'absolute',
    alignSelf: 'center',
    flexDirection: 'row',
    gap: 6,
    alignItems: 'center',
    backgroundColor: 'rgba(255,255,255,0.92)',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 12,
  },
  hintText: { color: colors.muted, fontSize: 13 },
});
