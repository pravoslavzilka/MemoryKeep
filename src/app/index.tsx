import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { BottomSheet, type SheetSnap } from '@/components/BottomSheet';
import { SplitView } from '@/components/SplitView';
import { SearchResults } from '@/components/home/SearchResults';
import { StatsPanel } from '@/components/home/StatsPanel';
import { clampPadding, Map, type MapPoint, type MapViewport } from '@/components/Map';
import { AccountButton } from '@/components/auth/AccountButton';
import { SyncBadge } from '@/components/auth/SyncBadge';
import { MemberChip } from '@/components/members/Avatar';
import { TripCard } from '@/components/trips/TripCard';
import { buildTripMap, dayOfPin } from '@/components/trips/tripMap';
import { Button, Chip, Empty, Icon, IconButton, SectionTitle } from '@/components/ui';
import { HOME_BOUNDS, HOME_NAME, HOME_POINT } from '@/config';
import { matchesFilter, tripYears } from '@/domain/filters';
import { plural } from '@/domain/format';
import { padBounds, searchTrips } from '@/domain/search';
import { computeOverview, type Contribution } from '@/domain/stats';
import { boundsOf, buildTimeline } from '@/domain/timeline';
import type { Person, UUID } from '@/domain/types';
import { useDebounced } from '@/hooks/useDebounced';
import { useMembers } from '@/hooks/useMembers';
import { usePlaces } from '@/hooks/usePlaces';
import { useRepoQuery } from '@/hooks/useRepoQuery';
import type { Place } from '@/lib/geocode';
import { getRepos } from '@/repos';
import { useUi } from '@/state/uiStore';
import { colors, fonts, radius, shadow } from '@/theme';

const TRIP_PIN = '#d9480f';
/** Side-by-side panel layout from this width. */
const WIDE = 900;
/** Recent trips listed before the "Trips gallery" button. */
const RECENT = 5;

type MapMode = 'home' | 'all';

export default function HomeMap() {
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const wide = width >= WIDE;
  const [snap, setSnap] = useState<SheetSnap>('half');
  const [selected, setSelected] = useState<string | null>(null);
  const [statsOpen, setStatsOpen] = useState(false);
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
    topics: ['trips', 'media', 'entries', 'people', 'songs'],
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

  // A tapped trip is shown up close: its days, photos and hikes instead of its single pin.
  const { data: closeUp } = useRepoQuery(
    async ({ mediaRepo, entriesRepo }) => {
      if (!selected) return null;
      const [media, entries] = await Promise.all([mediaRepo.listByTrip(selected), entriesRepo.listByTrip(selected)]);
      return buildTripMap(buildTimeline(media, entries));
    },
    [selected],
    { tripId: selected ?? undefined, topics: ['media', 'entries'] },
  );
  const closeUpPoints = selected && closeUp?.points.length ? closeUp.points : null;

  const points: MapPoint[] = useMemo(
    () =>
      shown.flatMap((s) =>
        closeUpPoints && s.trip.id === selected
          ? closeUpPoints
          : s.center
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
    [shown, closeUpPoints, selected],
  );

  const sheetTop = snap === 'full' ? height * 0.08 : snap === 'half' ? height * 0.48 : height - 150;
  const padding = wide
    ? { top: 70, left: 50, right: 50, bottom: 50 }
    : clampPadding({ top: insets.top + 130, left: 40, right: 40, bottom: Math.max(60, height - sheetTop + 30) }, width, height);
  const fitPoints = (key: string): MapViewport | undefined => {
    const b = boundsOf(points.map((p) => ({ lat: p.lat, lon: p.lon })));
    return b ? { bounds: padBounds(b, 20), key, maxZoom: 9, padding } : undefined;
  };
  const homeViewport: MapViewport = { bounds: HOME_BOUNDS, key: `home:${mapMode.n}`, maxZoom: 9, padding };
  const selectedSummary = selected ? shown.find((s) => s.trip.id === selected) : undefined;
  const closeUpViewport: MapViewport | undefined = selectedSummary?.bounds
    ? {
        bounds: selectedSummary.bounds,
        key: `trip:${selectedSummary.trip.id}`,
        maxZoom: 13,
        animation: 'fly',
        duration: 2200,
        // Leave room for the trip card shown under the close-up.
        padding: { ...padding, bottom: padding.bottom + (wide ? 150 : 140) },
      }
    : undefined;
  const viewport: MapViewport | undefined = closeUpViewport
    ? closeUpViewport
    : searching && selectedPlace
      ? { bounds: selectedPlace.bounds, key: `place:${placeKey}`, maxZoom: 13, padding }
      : searching
        ? fitPoints(`text:${points.map((p) => p.id).join(',')}`)
        : filtering
          ? (fitPoints(`filter:${points.map((p) => p.id).join(',')}`) ?? homeViewport)
          : mapMode.mode === 'all'
            ? (fitPoints(`all:${mapMode.n}`) ?? homeViewport)
            : homeViewport;

  const open = (id: string) => router.push({ pathname: '/trips/[tripId]', params: { tripId: id } });
  const recent = filtered.slice(0, RECENT); // newest first (repository order)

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
      {summaries.length > 0 ? (
        <Pressable
          style={styles.galleryBtn}
          onPress={() => router.push('/gallery')}
          accessibilityRole="button"
          accessibilityLabel="Galéria výletov"
        >
          <Icon name="albums-outline" size={22} color={colors.accent} />
          <View style={{ flex: 1 }}>
            <Text style={styles.galleryTitle}>Galéria výletov</Text>
            <Text style={styles.galleryText}>
              {filtered.length > RECENT ? `Všetkých ${filtered.length} výletov` : 'Všetky výlety'} podľa rokov — s fotkami, miestami a ľuďmi
            </Text>
          </View>
          <Icon name="chevron-forward" size={20} color={colors.accent} />
        </Pressable>
      ) : null}
      {data && summaries.length === 0 ? (
        <Empty
          icon="map-outline"
          title="Zatiaľ žiadne výlety"
          text="Vytvorte výlet a importujte fotky — objavia sa tu na mape."
          action={<Button title="Vytvoriť prvý výlet" icon="add" variant="primary" onPress={() => router.push('/trips/new')} />}
        />
      ) : null}
      {data && summaries.length > 0 && filtered.length === 0 ? (
        <Empty
          icon="filter-outline"
          title="Týmto filtrom nezodpovedá žiadny výlet"
          action={<Button title="Zrušiť filtre" onPress={clearFilters} />}
        />
      ) : null}
    </View>
  );
  // Stats stay folded into one line until opened.
  const stats =
    overview && summaries.length > 0 ? (
      <View style={styles.statsBox}>
        <Pressable
          onPress={() => setStatsOpen((o) => !o)}
          style={styles.statsHead}
          accessibilityRole="button"
          accessibilityState={{ expanded: statsOpen }}
          accessibilityLabel="Štatistiky"
        >
          <Icon name="stats-chart-outline" size={18} color={colors.accent} />
          <Text style={styles.statsTitle}>Štatistiky</Text>
          <Text style={styles.statsSummary} numberOfLines={1}>
            {[plural(overview.trips, 'trip'), plural(overview.days, 'day'), plural(overview.photos + overview.videos, 'photo')].join(' · ')}
          </Text>
          <Icon name={statsOpen ? 'chevron-up' : 'chevron-down'} size={18} color={colors.muted} />
        </Pressable>
        {statsOpen ? <StatsPanel overview={overview} summaries={summaries} byId={byId} onOpenTrip={open} /> : null}
      </View>
    ) : null;

  const whoAreYou =
    members.length > 0 && !meId ? (
      <View style={styles.who}>
        <Text style={styles.whoTitle}>Kto používa toto zariadenie?</Text>
        <View style={styles.whoRow}>
          {members.map((p) => (
            <MemberChip key={p.id} person={p} onPress={() => void getRepos().settingsRepo.setCurrentMemberId(p.id)} />
          ))}
        </View>
      </View>
    ) : members.length === 0 && data ? (
      <Pressable style={styles.who} onPress={() => router.push('/members')}>
        <Text style={styles.whoTitle}>Pridajte členov</Text>
        <Text style={styles.whoText}>Pridajte ľudí, s ktorými cestujete, a uvidíte, kto kde bol a kto čo pridal.</Text>
      </Pressable>
    ) : null;

  const searchBox = (
    <View style={[styles.search, wide ? styles.searchInPanel : styles.searchFloating]}>
      <Icon name="search" size={20} color={colors.muted} />
      <TextInput
        value={query}
        onChangeText={(t) => {
          setQuery(t);
          setPlaceId(null);
          if (t.trim() && snap === 'peek') setSnap('half');
        }}
        placeholder="Hľadať miesta, poznámky, piesne, ľudí…"
        placeholderTextColor="#a8998a"
        style={styles.searchInput}
        returnKeyType="search"
        accessibilityLabel="Hľadať"
      />
      {query ? (
        <Pressable onPress={() => setQuery('')} hitSlop={8} accessibilityLabel="Vymazať hľadanie">
          <Icon name="close-circle" size={20} color={colors.muted} />
        </Pressable>
      ) : null}
    </View>
  );

  const filterChips = (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={[styles.chips, wide && { paddingHorizontal: 0 }]}>
      {filtering ? <Chip label="Zrušiť filtre" onPress={clearFilters} floating={!wide} /> : null}
      {allYears.map((y) => (
        <Chip key={y} label={String(y)} active={years.includes(y)} onPress={() => toggleYear(y)} floating={!wide} />
      ))}
      {members.length && allYears.length ? <View style={styles.sep} /> : null}
      {members.map((p) => (
        <Chip
          key={p.id}
          label={p.name}
          color={p.color ?? undefined}
          active={personIds.includes(p.id)}
          onPress={() => togglePerson(p.id)}
          floating={!wide}
        />
      ))}
    </ScrollView>
  );

  const searchResults = (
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
  );

  const title = searching
    ? `Výsledky pre „${q}“`
    : filtering
      ? `${filtered.length} z ${summaries.length} výletov`
      : plural(summaries.length, 'trip');

  const mapLayer = (
    <View style={{ flex: 1 }}>
      <Map
        style={StyleSheet.absoluteFill}
        points={points}
        lines={closeUpPoints ? closeUp?.lines : undefined}
        cluster
        viewport={viewport}
        onPointPress={(id) => {
          if (shown.some((s) => s.trip.id === id)) return setSelected(id);
          if (!selected) return;
          // Inside the close-up: a day pin opens the day, a photo or note its trip.
          const day = dayOfPin(id);
          if (day) router.push({ pathname: '/trips/[tripId]/days/[day]', params: { tripId: selected, day } });
          else open(selected);
        }}
      />
      {!searching ? (
        <View style={[styles.mapButtons, { top: wide ? 16 : insets.top + 116 }]}>
          <IconButton
            icon="home-outline"
            label={`Zobraziť ${HOME_NAME}`}
            onPress={() => setMapMode((m) => ({ mode: 'home', n: m.n + 1 }))}
          />
          <IconButton
            icon="earth-outline"
            label="Zobraziť všetky výlety"
            onPress={() => setMapMode((m) => ({ mode: 'all', n: m.n + 1 }))}
          />
        </View>
      ) : null}
      {!searching && summaries.length > 0 && points.length === 0 && filtered.length > 0 ? (
        <View style={[styles.hint, { top: wide ? 16 : insets.top + 116 }]} pointerEvents="none">
          <Icon name="information-circle-outline" size={16} color={colors.muted} />
          <Text style={styles.hintText}>Výlety sa objavia na mape, keď budú mať fotky s GPS.</Text>
        </View>
      ) : null}
      {selectedSummary ? (
        <View style={[styles.popup, { bottom: wide ? 20 : height - sheetTop + 12 }]}>
          <TripCard
            summary={selectedSummary}
            people={peopleOf(selectedSummary.trip.id)}
            contributions={contributionsOf(selectedSummary.trip.id)}
            byId={byId}
            onPress={() => open(selectedSummary.trip.id)}
            compact
          />
          <View style={styles.popupClose}>
            <Chip label="Zavrieť" onPress={() => setSelected(null)} floating />
          </View>
        </View>
      ) : null}
    </View>
  );

  if (wide) {
    return (
      <View style={styles.root}>
        <SplitView
          name="home"
          initialShare={0.38}
          minWidth={400}
          minRest={360}
          panel={
            <View style={styles.panel}>
              <View style={[styles.panelHead, { paddingTop: insets.top + 14 }]}>
                <View style={styles.brandRow}>
                  <Text style={styles.brand}>MemoryKeep</Text>
                  <IconButton icon="people-outline" label="Členovia" onPress={() => router.push('/members')} background={colors.card} />
                  <SyncBadge background={colors.card} />
                  <AccountButton background={colors.card} />
                  <Button title="Nový výlet" icon="add" variant="primary" small onPress={() => router.push('/trips/new')} />
                </View>
                {searchBox}
                {filterChips}
              </View>
              <ScrollView
                contentContainerStyle={[styles.panelBody, { paddingBottom: insets.bottom + 40 }]}
                keyboardShouldPersistTaps="handled"
              >
                {searching ? (
                  <>
                    <Text style={styles.panelTitle}>{title}</Text>
                    {searchResults}
                  </>
                ) : (
                  <>
                    {whoAreYou}
                    <SectionTitle icon="time-outline" right={<Text style={styles.count}>{title}</Text>}>
                      Posledné výlety
                    </SectionTitle>
                    {tripsList}
                    {stats}
                  </>
                )}
              </ScrollView>
            </View>
          }
        >
          {mapLayer}
        </SplitView>
      </View>
    );
  }

  return (
    <View style={styles.root}>
      {mapLayer}

      {/* Top: search, members; then filters */}
      <View style={[styles.top, { paddingTop: insets.top + 8 }]} pointerEvents="box-none">
        <View style={styles.topRow} pointerEvents="box-none">
          {searchBox}
          <IconButton icon="people-outline" label="Členovia" onPress={() => router.push('/members')} />
          <SyncBadge />
          <AccountButton />
        </View>
        {filterChips}
      </View>

      <BottomSheet
        snap={snap}
        onSnapChange={setSnap}
        header={
          <View style={styles.sheetHeader}>
            <View style={styles.sheetTitleRow}>
              <Text style={styles.sheetTitle}>{title}</Text>
              <Button title="Nový výlet" icon="add" variant="primary" small onPress={() => router.push('/trips/new')} />
            </View>
          </View>
        }
      >
        <ScrollView contentContainerStyle={[styles.sheetBody, { paddingBottom: insets.bottom + 32 }]} keyboardShouldPersistTaps="handled">
          {searching ? (
            searchResults
          ) : (
            <View style={{ gap: 12 }}>
              {whoAreYou}
              {tripsList}
              {stats}
            </View>
          )}
        </ScrollView>
      </BottomSheet>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  top: { position: 'absolute', left: 0, right: 0, top: 0, gap: 8 },
  topRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12 },
  panel: { flex: 1, backgroundColor: colors.bg },
  panelHead: {
    paddingHorizontal: 20,
    paddingBottom: 12,
    gap: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
  },
  brandRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  brand: { flex: 1, fontSize: 30, fontWeight: '700', color: colors.text, fontFamily: fonts.serif },
  panelBody: { padding: 20, gap: 14 },
  panelTitle: { fontSize: 22, fontWeight: '700', color: colors.text, fontFamily: fonts.serif },
  count: { fontSize: 15, color: colors.muted },
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: colors.card,
    borderRadius: 24,
    paddingHorizontal: 16,
    height: 48,
    ...shadow,
  },
  searchFloating: { flex: 1, maxWidth: 560 },
  searchInPanel: { borderWidth: 1, borderColor: colors.border },
  searchInput: { flex: 1, fontSize: 17, color: colors.text, height: 48, outlineWidth: 0 },
  chips: { gap: 8, paddingHorizontal: 12, alignItems: 'center' },
  sep: { width: 1, height: 22, backgroundColor: 'rgba(60,40,20,0.18)', marginHorizontal: 2 },
  mapButtons: { position: 'absolute', left: 12, gap: 8 },
  sheetHeader: { paddingHorizontal: 16, paddingBottom: 10, gap: 10 },
  sheetTitleRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  sheetTitle: { fontSize: 24, fontWeight: '700', color: colors.text, flexShrink: 1, fontFamily: fonts.serif },
  statsBox: {
    backgroundColor: colors.card,
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    padding: 12,
    gap: 12,
  },
  statsHead: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  statsTitle: { fontSize: 16, fontWeight: '700', color: colors.text },
  statsSummary: { flex: 1, fontSize: 14, color: colors.muted },
  sheetBody: { paddingHorizontal: 14, gap: 12 },
  list: { gap: 12 },
  galleryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 16,
    borderRadius: radius.lg,
    backgroundColor: colors.accentSoft,
    borderWidth: 1,
    borderColor: '#f3c9ad',
  },
  galleryTitle: { fontSize: 19, fontWeight: '700', color: colors.text, fontFamily: fonts.serif },
  galleryText: { fontSize: 15, color: colors.muted },
  who: { backgroundColor: colors.accentSoft, borderRadius: radius.md, padding: 14, gap: 8, borderWidth: 1, borderColor: '#f3c9ad' },
  whoTitle: { fontWeight: '700', color: colors.text, fontSize: 17 },
  whoText: { color: colors.muted, fontSize: 15 },
  whoRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  popup: { position: 'absolute', left: 12, right: 12, maxWidth: 520, alignSelf: 'center' },
  popupClose: { position: 'absolute', right: 8, top: -40 },
  hint: {
    position: 'absolute',
    alignSelf: 'center',
    flexDirection: 'row',
    gap: 6,
    alignItems: 'center',
    backgroundColor: 'rgba(255,250,242,0.95)',
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 12,
  },
  hintText: { color: colors.muted, fontSize: 15 },
});
