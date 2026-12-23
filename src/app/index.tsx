import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { BottomSheet, type SheetSnap } from '@/components/BottomSheet';
import { SearchResults } from '@/components/home/SearchResults';
import { StatsPanel } from '@/components/home/StatsPanel';
import { clampPadding, Map, type MapPoint, type MapViewport } from '@/components/Map';
import { MemberChip } from '@/components/members/Avatar';
import { TripCard } from '@/components/trips/TripCard';
import { Button, Chip, Empty, Icon, IconButton, SectionTitle } from '@/components/ui';
import { HOME_BOUNDS, HOME_NAME, HOME_POINT } from '@/config';
import { matchesFilter, tripYears } from '@/domain/filters';
import { padBounds, searchTrips } from '@/domain/search';
import { computeOverview, type Contribution } from '@/domain/stats';
import { boundsOf } from '@/domain/timeline';
import type { Person, UUID } from '@/domain/types';
import { useDebounced } from '@/hooks/useDebounced';
import { useMembers } from '@/hooks/useMembers';
import { usePlaces } from '@/hooks/usePlaces';
import { useRepoQuery } from '@/hooks/useRepoQuery';
import type { Place } from '@/lib/geocode';
import { getRepos } from '@/repos';
import { useUi } from '@/state/uiStore';
import { colors } from '@/theme';

const TRIP_PIN = '#d9480f';
/** Side-by-side panel layout from this width. */
const WIDE = 900;

type MapMode = 'home' | 'all';

export default function HomeMap() {
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const wide = width >= WIDE;
  const [snap, setSnap] = useState<SheetSnap>('half');
  const [selected, setSelected] = useState<string | null>(null);
  const [tab, setTab] = useState<'trips' | 'stats'>('trips');
  const [mapMode, setMapMode] = useState<{ mode: MapMode; n: number }>({ mode: 'home', n: 0 });
  const [query, setQuery] = useState('');
  const [placeId, setPlaceId] = useState<string | null>(null);
  const { years, personIds, toggleYear, togglePerson, clearFilters } = useUi();
  const { members, meId, byId } = useMembers();

  const { data } = useRepoQuery(async ({ tripsRepo, statsRepo }) => {
    const [summaries, contributions, links, items] = await Promise.all([
      tripsRepo.listSummaries(),
      statsRepo.contributions(),
      statsRepo.tripMembers(),
      statsRepo.items(),
    ]);
    return { summaries, contributions, links, items };
  }, []);
  const summaries = useMemo(() => data?.summaries ?? [], [data]);

  const contributionsBy = useMemo(() => {
    const m = new globalThis.Map<UUID, Contribution[]>();
    for (const c of data?.contributions ?? []) m.set(c.tripId, [...(m.get(c.tripId) ?? []), c]);
    return m;
  }, [data]);
  const peopleOf = (tripId: UUID): Person[] =>
    (summaries.find((s) => s.trip.id === tripId)?.personIds ?? []).flatMap((id) => byId.get(id) ?? []);
  const contributionsOf = (tripId: UUID) => contributionsBy.get(tripId) ?? [];

  const overview = useMemo(
    () =>
      data
        ? computeOverview({
            trips: data.summaries.map((s) => ({ id: s.trip.id, startDate: s.trip.startDate, endDate: s.trip.endDate })),
            items: data.items,
            contributions: data.contributions,
            tripMembers: data.links,
            home: HOME_POINT,
          })
        : null,
    [data],
  );

  // ---- filters ----
  const allYears = useMemo(() => {
    const ys = new Set<number>();
    for (const s of summaries)
      for (const y of tripYears({ ...s.trip, firstTakenAt: s.firstTakenAt, lastTakenAt: s.lastTakenAt })) ys.add(y);
    return [...ys].sort((a, b) => b - a);
  }, [summaries]);
  const filtering = years.length > 0 || personIds.length > 0;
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

  // ---- search: text on device + places online ----
  const q = useDebounced(query.trim(), 300);
  const searching = q.length > 0;
  const { data: docs } = useRepoQuery(({ searchRepo }) => searchRepo.documents(), [searching], {
    topics: ['trips', 'media', 'entries', 'people', 'board'],
  });
  const textMatches = useMemo(
    () => (searching && docs ? searchTrips(docs, q).filter((m) => filtered.some((s) => s.trip.id === m.tripId)) : []),
    [docs, q, searching, filtered],
  );
  const { places, loading: placesLoading, error: placesError } = usePlaces(q);
  // How many trips each found place has (so we can prefer places you have actually been to).
  const placesKey = places.map((p) => p.id).join(',');
  const { data: placeHits } = useRepoQuery(
    ({ searchRepo }) => Promise.all(places.map((p) => searchRepo.tripsWithin(p.bounds))),
    [placesKey],
    { topics: ['media', 'entries', 'trips'] },
  );
  const tripsAt = useMemo(() => {
    const visible = new Set(filtered.map((s) => s.trip.id));
    return new globalThis.Map(places.map((p, i) => [p.id, (placeHits?.[i] ?? []).filter((t) => visible.has(t.tripId))] as const));
  }, [places, placeHits, filtered]);
  // A place tapped by the user, else the first place with trips; none if no place has any.
  const selectedPlace: Place | null = searching
    ? (places.find((p) => p.id === placeId) ?? places.find((p) => (tripsAt.get(p.id)?.length ?? 0) > 0) ?? null)
    : null;
  const placeKey = selectedPlace?.bounds.join(',') ?? '';
  const placeTrips = useMemo(() => (selectedPlace ? (tripsAt.get(selectedPlace.id) ?? []) : []), [selectedPlace, tripsAt]);
  const placeTripCount = (id: string) => tripsAt.get(id)?.length ?? 0;

  // ---- map ----
  const shown = useMemo(() => {
    if (!searching) return filtered;
    const ids = new Set([...placeTrips.map((t) => t.tripId), ...textMatches.map((m) => m.tripId)]);
    return filtered.filter((s) => ids.has(s.trip.id));
  }, [searching, filtered, placeTrips, textMatches]);

  const points: MapPoint[] = useMemo(
    () =>
      shown.flatMap((s) =>
        s.center
          ? [
              {
                id: s.trip.id,
                lat: s.center.lat,
                lon: s.center.lon,
                kind: 'trip' as const,
                color: TRIP_PIN,
                title: s.trip.title,
                icon: s.trip.icon,
              },
            ]
          : [],
      ),
    [shown],
  );

  const sheetTop = snap === 'full' ? height * 0.08 : snap === 'half' ? height * 0.48 : height - 150;
  const padding = clampPadding({ top: insets.top + 130, left: 40, right: 40, bottom: Math.max(60, height - sheetTop + 30) }, width, height);
  const fitPoints = (key: string): MapViewport | undefined => {
    const b = boundsOf(points.map((p) => ({ lat: p.lat, lon: p.lon })));
    return b ? { bounds: padBounds(b, 20), key, maxZoom: 9, padding } : undefined;
  };
  const homeViewport: MapViewport = { bounds: HOME_BOUNDS, key: `home:${mapMode.n}`, maxZoom: 9, padding };
  const viewport: MapViewport | undefined =
    searching && selectedPlace
      ? { bounds: selectedPlace.bounds, key: `place:${placeKey}`, maxZoom: 13, padding }
      : searching
        ? fitPoints(`text:${points.map((p) => p.id).join(',')}`)
        : filtering
          ? (fitPoints(`filter:${points.map((p) => p.id).join(',')}`) ?? homeViewport)
          : mapMode.mode === 'all'
            ? (fitPoints(`all:${mapMode.n}`) ?? homeViewport)
            : homeViewport;

  const selectedSummary = selected ? shown.find((s) => s.trip.id === selected) : undefined;
  const open = (id: string) => router.push({ pathname: '/trips/[tripId]', params: { tripId: id } });
  const recent = filtered; // newest first (repository order)

  const tripsList = (
    <View style={styles.list}>
      {recent.map((s) => (
        <TripCard
          key={s.trip.id}
          summary={s}
          people={peopleOf(s.trip.id)}
          contributions={contributionsOf(s.trip.id)}
          byId={byId}
          onPress={() => open(s.trip.id)}
        />
      ))}
      {data && summaries.length === 0 ? (
        <Empty
          icon="map-outline"
          title="No trips yet"
          text="Create a trip, then import photos — they'll appear here on the map."
          action={<Button title="Create your first trip" icon="add" variant="primary" onPress={() => router.push('/trips/new')} />}
        />
      ) : null}
      {data && summaries.length > 0 && filtered.length === 0 ? (
        <Empty
          icon="filter-outline"
          title="No trips match these filters"
          action={<Button title="Clear filters" onPress={clearFilters} />}
        />
      ) : null}
    </View>
  );
  const stats = overview ? <StatsPanel overview={overview} summaries={summaries} byId={byId} onOpenTrip={open} /> : null;

  const whoAreYou =
    members.length > 0 && !meId ? (
      <View style={styles.who}>
        <Text style={styles.whoTitle}>Who is using this device?</Text>
        <View style={styles.whoRow}>
          {members.map((p) => (
            <MemberChip key={p.id} person={p} onPress={() => void getRepos().settingsRepo.setCurrentMemberId(p.id)} />
          ))}
        </View>
      </View>
    ) : members.length === 0 && data ? (
      <Pressable style={styles.who} onPress={() => router.push('/members')}>
        <Text style={styles.whoTitle}>Add members</Text>
        <Text style={styles.whoText}>Add the people you travel with to see who was where and who added what.</Text>
      </Pressable>
    ) : null;

  return (
    <View style={styles.root}>
      <Map style={StyleSheet.absoluteFill} points={points} cluster viewport={viewport} onPointPress={setSelected} />

      {/* Top: brand, search, members; then filters */}
      <View style={[styles.top, { paddingTop: insets.top + 8 }]} pointerEvents="box-none">
        <View style={styles.topRow} pointerEvents="box-none">
          {wide ? <Text style={styles.brand}>MemoryKeep</Text> : null}
          <View style={styles.search}>
            <Icon name="search" size={18} color={colors.muted} />
            <TextInput
              value={query}
              onChangeText={(t) => {
                setQuery(t);
                setPlaceId(null);
                if (t.trim() && snap === 'peek') setSnap('half');
              }}
              placeholder="Search places, notes, people…"
              placeholderTextColor="#9a9da3"
              style={styles.searchInput}
              returnKeyType="search"
              accessibilityLabel="Search"
            />
            {query ? (
              <Pressable onPress={() => setQuery('')} hitSlop={8} accessibilityLabel="Clear search">
                <Icon name="close-circle" size={18} color={colors.muted} />
              </Pressable>
            ) : null}
          </View>
          <IconButton icon="people-outline" label="Members" onPress={() => router.push('/members')} />
        </View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
          {filtering ? <Chip label="Clear filters" onPress={clearFilters} floating /> : null}
          {allYears.map((y) => (
            <Chip key={y} label={String(y)} active={years.includes(y)} onPress={() => toggleYear(y)} floating />
          ))}
          {members.length && allYears.length ? <View style={styles.sep} /> : null}
          {members.map((p) => (
            <Chip
              key={p.id}
              label={p.name}
              color={p.color ?? undefined}
              active={personIds.includes(p.id)}
              onPress={() => togglePerson(p.id)}
              floating
            />
          ))}
        </ScrollView>
      </View>

      {!searching ? (
        <View style={[styles.mapButtons, { top: insets.top + 110 }]}>
          <IconButton icon="home-outline" label={`Show ${HOME_NAME}`} onPress={() => setMapMode((m) => ({ mode: 'home', n: m.n + 1 }))} />
          <IconButton icon="earth-outline" label="Show all trips" onPress={() => setMapMode((m) => ({ mode: 'all', n: m.n + 1 }))} />
        </View>
      ) : null}

      {selectedSummary ? (
        <View style={[styles.popup, { bottom: height - sheetTop + 12 }]}>
          <TripCard
            summary={selectedSummary}
            people={peopleOf(selectedSummary.trip.id)}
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
            <View style={styles.sheetTitleRow}>
              <Text style={styles.sheetTitle}>
                {searching
                  ? `Results for “${q}”`
                  : filtering
                    ? `${filtered.length} of ${summaries.length} trips`
                    : summaries.length === 1
                      ? '1 trip'
                      : `${summaries.length} trips`}
              </Text>
              <Button title="New trip" icon="add" variant="primary" small onPress={() => router.push('/trips/new')} />
            </View>
            {!searching && !wide ? (
              <View style={styles.tabs}>
                <Chip label="Recent trips" active={tab === 'trips'} onPress={() => setTab('trips')} />
                <Chip label="Statistics" active={tab === 'stats'} onPress={() => setTab('stats')} />
              </View>
            ) : null}
          </View>
        }
      >
        <ScrollView contentContainerStyle={[styles.sheetBody, { paddingBottom: insets.bottom + 32 }]} keyboardShouldPersistTaps="handled">
          {searching ? (
            <SearchResults
              query={q}
              places={places}
              placesLoading={placesLoading}
              placesError={placesError}
              selectedPlace={selectedPlace}
              onSelectPlace={(p) => setPlaceId(p.id)}
              placeTrips={placeTrips}
              placeTripCount={placeTripCount}
              textMatches={textMatches}
              summaries={summaries}
              peopleOf={peopleOf}
              contributionsOf={contributionsOf}
              byId={byId}
              onOpenTrip={open}
            />
          ) : wide ? (
            <View style={styles.columns}>
              <View style={styles.colMain}>
                {whoAreYou}
                <SectionTitle>Recent trips</SectionTitle>
                {tripsList}
              </View>
              <View style={styles.colSide}>
                <SectionTitle>Statistics</SectionTitle>
                {stats}
              </View>
            </View>
          ) : (
            <View style={{ gap: 10 }}>
              {whoAreYou}
              {tab === 'trips' ? tripsList : stats}
            </View>
          )}
        </ScrollView>
      </BottomSheet>

      {!searching && summaries.length > 0 && points.length === 0 && filtered.length > 0 ? (
        <View style={[styles.hint, { top: insets.top + 110 }]} pointerEvents="none">
          <Icon name="information-circle-outline" size={16} color={colors.muted} />
          <Text style={styles.hintText}>Trips appear on the map once they have photos with GPS.</Text>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  top: { position: 'absolute', left: 0, right: 0, top: 0, gap: 8 },
  topRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12 },
  brand: {
    fontSize: 20,
    fontWeight: '800',
    color: colors.text,
    backgroundColor: 'rgba(255,255,255,0.92)',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 10,
    overflow: 'hidden',
  },
  search: {
    flex: 1,
    maxWidth: 560,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#fff',
    borderRadius: 22,
    paddingHorizontal: 14,
    height: 44,
    shadowColor: '#000',
    shadowOpacity: 0.15,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 1 },
    elevation: 4,
  },
  searchInput: { flex: 1, fontSize: 16, color: colors.text, height: 44 },
  chips: { gap: 6, paddingHorizontal: 12, alignItems: 'center' },
  sep: { width: 1, height: 20, backgroundColor: 'rgba(0,0,0,0.15)', marginHorizontal: 2 },
  mapButtons: { position: 'absolute', left: 12, gap: 8 },
  sheetHeader: { paddingHorizontal: 16, paddingBottom: 10, gap: 8 },
  sheetTitleRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  sheetTitle: { fontSize: 18, fontWeight: '700', color: colors.text, flexShrink: 1 },
  tabs: { flexDirection: 'row', gap: 6 },
  sheetBody: { paddingHorizontal: 12, gap: 10 },
  columns: { flexDirection: 'row', gap: 16, alignItems: 'flex-start' },
  colMain: { flex: 1.25, gap: 10 },
  colSide: { flex: 1, gap: 10, maxWidth: 520 },
  list: { gap: 8 },
  who: { backgroundColor: '#fff4e6', borderRadius: 10, padding: 12, gap: 8, borderWidth: 1, borderColor: '#ffd8a8' },
  whoTitle: { fontWeight: '700', color: colors.text },
  whoText: { color: colors.muted, fontSize: 13 },
  whoRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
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
