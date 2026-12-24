import { Image } from 'expo-image';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { BottomSheet, type SheetSnap } from '@/components/BottomSheet';
import { clampPadding, Map } from '@/components/Map';
import { Markdown } from '@/components/Markdown';
import { SplitView } from '@/components/SplitView';
import { DayCard } from '@/components/trips/DayCard';
import { MapHoverCard } from '@/components/trips/MapHoverCard';
import { PlaceGroup } from '@/components/trips/PlaceGroup';
import { TripOverview } from '@/components/trips/TripOverview';
import { buildTripMap, dayOfPin } from '@/components/trips/tripMap';
import { Button, Chip, Empty, Icon, IconButton, SectionTitle } from '@/components/ui';
import { formatMoment } from '@/domain/format';
import { boundsOf, buildTimeline, filterTimeline } from '@/domain/timeline';
import type { Entry, ISODate, Media, UUID } from '@/domain/types';
import { useMediaUrl } from '@/hooks/useMediaUrl';
import { useMembers } from '@/hooks/useMembers';
import { useRepoQuery } from '@/hooks/useRepoQuery';
import { useUi } from '@/state/uiStore';
import { colors, dayColor, fonts, radius, shadow } from '@/theme';

/** Side panel + map from this width; below it a pull-up sheet over the map. */
const WIDE = 900;

export default function TripScreen() {
  const { tripId } = useLocalSearchParams<{ tripId: string }>();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const wide = width >= WIDE;
  const [snap, setSnap] = useState<SheetSnap>('half');
  const [selected, setSelected] = useState<string | null>(null);
  const [group, setGroup] = useState<string[] | null>(null);
  const [hover, setHover] = useState<{ id: string; x: number; y: number } | null>(null);
  const [mapWidth, setMapWidth] = useState(0);
  const [panelWidth, setPanelWidth] = useState(0);
  const { focusedDay, setFocusedDay } = useUi();
  const [byPerson, setByPerson] = useState<UUID | null>(null);
  const { members, byId } = useMembers();

  useEffect(() => setFocusedDay(null), [tripId, setFocusedDay]);

  const { data, loading } = useRepoQuery(
    async ({ tripsRepo, mediaRepo, entriesRepo, peopleRepo, statsRepo, songsRepo, daysRepo }) => {
      const [trip, media, entries, people, contributions, songs, days] = await Promise.all([
        tripsRepo.get(tripId),
        mediaRepo.listByTrip(tripId),
        entriesRepo.listByTrip(tripId),
        peopleRepo.listForTrip(tripId),
        statsRepo.contributions(tripId),
        songsRepo.listByTrip(tripId),
        daysRepo.listByTrip(tripId),
      ]);
      return { trip, media, entries, people, contributions, songs, days };
    },
    [tripId],
    { tripId },
  );

  const allDays = useMemo(() => (data ? buildTimeline(data.media, data.entries) : []), [data]);
  // "Photos by" filter: one member's photos and notes, keeping the trip's day numbers.
  const days = useMemo(
    () =>
      byPerson
        ? filterTimeline(allDays, (i) => (i.kind === 'media' ? i.media.addedById === byPerson : i.entry.authorId === byPerson))
        : allDays,
    [allDays, byPerson],
  );
  const filterMembers = useMemo(() => {
    const ids = new Set<UUID>([...(data?.people ?? []).map((p) => p.id), ...(data?.contributions ?? []).map((c) => c.personId)]);
    return members.filter((p) => ids.has(p.id));
  }, [data, members]);
  const coverOf = useMemo(() => {
    const m = new globalThis.Map<ISODate, UUID | null>();
    for (const d of data?.days ?? []) m.set(d.day, d.coverMediaId);
    return m;
  }, [data]);
  const songsOn = useMemo(() => {
    const m = new globalThis.Map<ISODate, number>();
    for (const s of data?.songs ?? []) if (s.day) m.set(s.day, (m.get(s.day) ?? 0) + 1);
    return m;
  }, [data]);
  const dayOf = useMemo(() => {
    const m = new globalThis.Map<string, number>();
    for (const d of days) for (const i of d.items) m.set(i.kind === 'media' ? i.media.id : i.entry.id, d.index);
    return m;
  }, [days]);

  // One pin per day at its centre, thin lines out to hikes, a dashed route between days.
  const { hubs, points, lines } = useMemo(() => buildTripMap(days, focusedDay), [days, focusedDay]);

  const sheetTop = snap === 'full' ? height * 0.08 : snap === 'half' ? height * 0.48 : height - 170;
  const focusPoints = focusedDay ? points.filter((p) => !p.dim) : points;
  const bounds = boundsOf(focusPoints.map((p) => ({ lat: p.lat, lon: p.lon })));
  const viewport = bounds
    ? {
        bounds,
        maxZoom: 15,
        key: `${focusedDay ?? 'all'}:${byPerson ?? 'everyone'}:${focusPoints.length > 0}:${wide ? 'wide' : snap}:${wide ? Math.round(panelWidth / 50) : 0}`,
        padding: wide
          ? { top: 60, left: 50, right: 50, bottom: 50 }
          : clampPadding({ top: insets.top + 70, left: 40, right: 40, bottom: Math.max(60, height - sheetTop + 30) }, width, height),
      }
    : undefined;

  const showOnMap = (day: ISODate | null) => {
    setFocusedDay(day === focusedDay ? null : day);
    setSelected(null);
    if (!wide && day && day !== focusedDay) setSnap('peek');
  };

  if (!data && loading) return <View style={styles.root} />;
  if (!data?.trip) {
    return (
      <View style={[styles.root, styles.center]}>
        <Empty
          icon="alert-circle-outline"
          title="Výlet sa nenašiel"
          action={<Chip label="Späť na mapu" onPress={() => router.replace('/')} />}
        />
      </View>
    );
  }
  const { trip } = data;
  const selectedMedia = selected ? data.media.find((m) => m.id === selected) : undefined;
  const selectedEntry = selected ? data.entries.find((e) => e.id === selected) : undefined;
  const datedDays = allDays.filter((d) => d.day !== null);
  const shownCount = days.reduce((n, d) => n + d.media.length, 0);
  const firstPhoto = data.media.find((m) => m.kind === 'photo' && m.status === 'ready' && !m.statusReason);
  const coverId = trip.coverMediaId ?? firstPhoto?.id ?? null;
  const back = () => (router.canGoBack() ? router.back() : router.replace('/'));
  const cardWidth = wide ? Math.max(300, panelWidth - 40) : width - 32;

  const content = (
    <View style={{ gap: 14 }}>
      <TripOverview
        trip={trip}
        coverId={coverId}
        dateRange={{ start: datedDays[0]?.day ?? null, end: datedDays.at(-1)?.day ?? null }}
        dayCount={datedDays.length}
        mediaCount={data.media.length}
        shownCount={shownCount}
        noteCount={data.entries.length}
        people={data.people}
        contributions={data.contributions}
        songs={data.songs}
        byId={byId}
        filterMembers={filterMembers}
        byPerson={byPerson}
        onByPerson={setByPerson}
      />
      {days.length ? (
        <SectionTitle
          icon="calendar"
          right={focusedDay ? <Chip label="Zobraziť celý výlet" onPress={() => showOnMap(null)} /> : undefined}
        >{`Dni (${days.filter((d) => d.day).length})`}</SectionTitle>
      ) : null}
      {days.map((d) => (
        <DayCard
          key={d.day ?? 'undated'}
          tripId={tripId}
          day={d}
          coverId={d.day ? (coverOf.get(d.day) ?? null) : null}
          songCount={d.day ? (songsOn.get(d.day) ?? 0) : 0}
          byId={byId}
          focused={d.day !== null && d.day === focusedDay}
          onShowOnMap={d.day && hubs.some((h) => h.day === d.day) ? () => showOnMap(d.day) : undefined}
          width={cardWidth}
        />
      ))}
      {days.length === 0 ? (
        byPerson ? (
          <Empty icon="person-outline" title="Od tohto člena tu nič nie je" text="Vyberte „Všetci“ a uvidíte celý výlet." />
        ) : (
          <Empty
            icon="images-outline"
            title="Zatiaľ tu nič nie je"
            text="Importujte fotky a videá alebo napíšte poznámku o výlete."
            action={
              <Button
                title="Importovať fotky"
                icon="cloud-upload-outline"
                variant="primary"
                onPress={() => router.push({ pathname: '/trips/[tripId]/import', params: { tripId } })}
              />
            }
          />
        )
      ) : null}
    </View>
  );

  const map = (
    <View style={styles.flex} onLayout={(e) => setMapWidth(e.nativeEvent.layout.width)}>
      <Map
        style={StyleSheet.absoluteFill}
        points={points}
        lines={lines}
        cluster
        viewport={viewport}
        onPointHover={setHover}
        onClusterPress={(ids) => {
          setSelected(null);
          setGroup(ids);
        }}
        onPointPress={(id) => {
          setGroup(null);
          const day = dayOfPin(id);
          if (!day) return setSelected(id);
          // First tap on a day pin zooms to the day; a second one opens it.
          if (day === focusedDay) router.push({ pathname: '/trips/[tripId]/days/[day]', params: { tripId, day } });
          else showOnMap(day);
        }}
      />
      {points.length === 0 && data.media.length > 0 ? (
        <View style={[styles.hint, { top: wide ? 16 : insets.top + 64 }]} pointerEvents="none">
          <Text style={styles.hintText}>Tieto fotky zatiaľ nemajú GPS — miesto môžete nastaviť pri prezeraní fotky.</Text>
        </View>
      ) : null}
      <MapHoverCard hover={hover} media={data.media} entries={data.entries} byId={byId} mapWidth={mapWidth} />
      {group ? (
        <View style={[styles.popup, { bottom: wide ? 16 : height - sheetTop + 12 }]}>
          <PlaceGroup tripId={tripId} ids={group} media={data.media} entries={data.entries} onClose={() => setGroup(null)} />
        </View>
      ) : null}
      {selectedMedia || selectedEntry ? (
        <View style={[styles.popup, { bottom: wide ? 16 : height - sheetTop + 12 }]}>
          {selectedMedia ? (
            <MediaPopup media={selectedMedia} dayIndex={dayOf.get(selectedMedia.id) ?? -1} onClose={() => setSelected(null)} />
          ) : null}
          {selectedEntry ? (
            <EntryPopup entry={selectedEntry} dayIndex={dayOf.get(selectedEntry.id) ?? -1} onClose={() => setSelected(null)} />
          ) : null}
        </View>
      ) : null}
    </View>
  );

  if (wide) {
    return (
      <View style={styles.root}>
        <SplitView
          name="trip"
          initialShare={0.42}
          minWidth={380}
          minRest={320}
          panel={
            <View style={styles.panel} onLayout={(e) => setPanelWidth(e.nativeEvent.layout.width)}>
              <View style={[styles.panelBar, { paddingTop: insets.top + 10 }]}>
                <IconButton icon="arrow-back" label="Späť" onPress={back} background={colors.card} />
                <Text style={styles.panelBarTitle} numberOfLines={1}>
                  {trip.icon ? `${trip.icon} ` : ''}
                  {trip.title}
                </Text>
              </View>
              <ScrollView contentContainerStyle={[styles.panelBody, { paddingBottom: insets.bottom + 40 }]}>{content}</ScrollView>
            </View>
          }
        >
          {map}
        </SplitView>
      </View>
    );
  }

  return (
    <View style={styles.root}>
      {map}
      <View style={[styles.topBar, { top: insets.top + 8 }]} pointerEvents="box-none">
        <IconButton icon="arrow-back" label="Späť" onPress={back} />
      </View>
      <BottomSheet
        snap={snap}
        onSnapChange={setSnap}
        peekHeight={170}
        header={
          <View style={styles.sheetHeader}>
            <Text style={styles.sheetTitle} numberOfLines={1}>
              {trip.icon ? `${trip.icon} ` : ''}
              {trip.title}
            </Text>
          </View>
        }
      >
        <ScrollView contentContainerStyle={[styles.sheetBody, { paddingBottom: insets.bottom + 40 }]}>{content}</ScrollView>
      </BottomSheet>
    </View>
  );
}

function MediaPopup({ media, dayIndex, onClose }: { media: Media; dayIndex: number; onClose: () => void }) {
  const url = useMediaUrl(media.id, ['thumb', 'poster', 'preview']);
  return (
    <Pressable
      style={styles.popupCard}
      onPress={() => router.push({ pathname: '/trips/[tripId]/media/[mediaId]', params: { tripId: media.tripId, mediaId: media.id } })}
    >
      <View style={styles.popupThumb}>
        {url ? (
          <Image source={{ uri: url }} style={StyleSheet.absoluteFill} contentFit="cover" />
        ) : (
          <Icon name="image-outline" size={24} color={colors.muted} />
        )}
      </View>
      <View style={{ flex: 1, gap: 2 }}>
        {dayIndex >= 0 ? <Text style={[styles.popupDay, { color: dayColor(dayIndex) }]}>Deň {dayIndex + 1}</Text> : null}
        <Text style={styles.popupText} numberOfLines={2}>
          {media.caption || (media.takenAt ? formatMoment(media.takenAt, media.tzOffsetMin) : media.originalFilename)}
        </Text>
        <Text style={styles.popupOpen}>{media.kind === 'video' ? 'Otvoriť video ›' : 'Otvoriť fotku ›'}</Text>
      </View>
      <Pressable onPress={onClose} hitSlop={10} accessibilityLabel="Zavrieť">
        <Icon name="close" size={20} color={colors.muted} />
      </Pressable>
    </Pressable>
  );
}

function EntryPopup({ entry, dayIndex, onClose }: { entry: Entry; dayIndex: number; onClose: () => void }) {
  return (
    <Pressable
      style={styles.popupCard}
      onPress={() => router.push({ pathname: '/trips/[tripId]/notes/[entryId]', params: { tripId: entry.tripId, entryId: entry.id } })}
    >
      <View style={[styles.popupThumb, { backgroundColor: colors.card }]}>
        <Icon name="create-outline" size={26} color={dayIndex >= 0 ? dayColor(dayIndex) : colors.muted} />
      </View>
      <View style={{ flex: 1, gap: 2 }}>
        {dayIndex >= 0 ? <Text style={[styles.popupDay, { color: dayColor(dayIndex) }]}>Deň {dayIndex + 1}</Text> : null}
        <Markdown text={entry.body || 'Prázdna poznámka'} numberOfLines={3} />
        <Text style={styles.popupOpen}>Otvoriť poznámku ›</Text>
      </View>
      <Pressable onPress={onClose} hitSlop={10} accessibilityLabel="Zavrieť">
        <Icon name="close" size={20} color={colors.muted} />
      </Pressable>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  flex: { flex: 1 },
  center: { alignItems: 'center', justifyContent: 'center' },
  panel: { flex: 1, backgroundColor: colors.bg },
  panelBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 16,
    paddingBottom: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
  },
  panelBarTitle: { flex: 1, fontSize: 19, fontWeight: '700', color: colors.text, fontFamily: fonts.serif },
  panelBody: { padding: 20, maxWidth: 820, width: '100%', alignSelf: 'center' },
  topBar: { position: 'absolute', left: 12, right: 12, flexDirection: 'row', gap: 8 },
  sheetHeader: { paddingHorizontal: 16, paddingBottom: 8 },
  sheetTitle: { fontSize: 22, fontWeight: '700', color: colors.text, fontFamily: fonts.serif },
  sheetBody: { paddingHorizontal: 16, paddingTop: 4 },
  popup: { position: 'absolute', left: 12, right: 12, maxWidth: 520, alignSelf: 'center' },
  popupCard: {
    flexDirection: 'row',
    gap: 12,
    alignItems: 'center',
    backgroundColor: colors.card,
    borderRadius: radius.md,
    padding: 10,
    ...shadow,
    shadowOpacity: 0.2,
    elevation: 6,
  },
  popupThumb: {
    width: 68,
    height: 68,
    borderRadius: radius.sm,
    overflow: 'hidden',
    backgroundColor: colors.paper,
    alignItems: 'center',
    justifyContent: 'center',
  },
  popupDay: { fontSize: 14, fontWeight: '800' },
  popupText: { fontSize: 16, color: colors.text },
  popupOpen: { fontSize: 15, color: colors.accent, fontWeight: '600' },
  hint: {
    position: 'absolute',
    alignSelf: 'center',
    backgroundColor: 'rgba(255,250,242,0.95)',
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 12,
  },
  hintText: { color: colors.muted, fontSize: 15 },
});
