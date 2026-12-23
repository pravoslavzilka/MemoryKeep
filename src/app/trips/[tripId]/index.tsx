import { Image } from 'expo-image';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { BottomSheet, type SheetSnap } from '@/components/BottomSheet';
import { clampPadding, Map, type MapLabel, type MapLine, type MapPoint } from '@/components/Map';
import { Markdown } from '@/components/Markdown';
import { TripTimeline, type TripTimelineHandle } from '@/components/trips/TripTimeline';
import { Chip, Empty, Icon, IconButton } from '@/components/ui';
import { formatDateRange, formatDayShort, formatMoment, plural } from '@/domain/format';
import { boundsOf, buildDayTracks, buildTimeline } from '@/domain/timeline';
import type { Entry, Media } from '@/domain/types';
import { useMediaUrl } from '@/hooks/useMediaUrl';
import { useRepoQuery } from '@/hooks/useRepoQuery';
import { useUi } from '@/state/uiStore';
import { colors, dayColor, radius } from '@/theme';

export default function TripScreen() {
  const { tripId } = useLocalSearchParams<{ tripId: string }>();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const [snap, setSnap] = useState<SheetSnap>('half');
  const [selected, setSelected] = useState<string | null>(null);
  const timeline = useRef<TripTimelineHandle>(null);
  const { focusedDay, setFocusedDay } = useUi();

  useEffect(() => setFocusedDay(null), [tripId, setFocusedDay]);

  const { data, loading } = useRepoQuery(
    async ({ tripsRepo, mediaRepo, entriesRepo, peopleRepo }) => {
      const [trip, media, entries, people] = await Promise.all([
        tripsRepo.get(tripId),
        mediaRepo.listByTrip(tripId),
        entriesRepo.listByTrip(tripId),
        peopleRepo.listForTrip(tripId),
      ]);
      return { trip, media, entries, people };
    },
    [tripId],
    { tripId },
  );

  const days = useMemo(() => (data ? buildTimeline(data.media, data.entries) : []), [data]);
  const tracks = useMemo(() => buildDayTracks(days), [days]);
  const dayOf = useMemo(() => {
    const m = new globalThis.Map<string, { index: number; day: string | null }>();
    for (const d of days) for (const i of d.items) m.set(i.kind === 'media' ? i.media.id : i.entry.id, { index: d.index, day: d.day });
    return m;
  }, [days]);

  const { points, lines, labels } = useMemo(() => {
    const points: MapPoint[] = [];
    const lines: MapLine[] = [];
    const labels: MapLabel[] = [];
    for (const t of tracks) {
      const color = dayColor(t.index);
      const dim = focusedDay !== null && focusedDay !== t.day;
      for (const p of t.points) points.push({ id: p.id, lat: p.location.lat, lon: p.location.lon, kind: p.kind, color, dim });
      lines.push({ id: `line:${t.day}`, color, coords: t.points.map((p) => p.location), dim });
      const first = t.points[0]!;
      labels.push({ id: `label:${t.day}`, lat: first.location.lat, lon: first.location.lon, text: `Day ${t.index + 1}`, color, dim });
    }
    // Geotagged but undated items still belong on the map.
    const undated = days.find((d) => d.day === null);
    for (const i of undated?.items ?? []) {
      const loc = i.kind === 'media' ? i.media.location : i.entry.location;
      if (loc)
        points.push({
          id: i.kind === 'media' ? i.media.id : i.entry.id,
          lat: loc.lat,
          lon: loc.lon,
          kind: i.kind,
          color: '#868e96',
          dim: focusedDay !== null,
        });
    }
    return { points, lines, labels };
  }, [tracks, days, focusedDay]);

  const sheetTop = snap === 'full' ? height * 0.08 : snap === 'half' ? height * 0.48 : height - 190;
  const focusPoints = focusedDay ? points.filter((p) => !p.dim) : points;
  const bounds = boundsOf(focusPoints.map((p) => ({ lat: p.lat, lon: p.lon })));
  const viewport = bounds
    ? {
        bounds,
        maxZoom: 15,
        key: `${focusedDay ?? 'all'}:${focusPoints.length > 0}:${snap}`,
        padding: clampPadding({ top: insets.top + 70, left: 40, right: 40, bottom: Math.max(60, height - sheetTop + 30) }, width, height),
      }
    : undefined;

  const focus = (day: string | null) => {
    setFocusedDay(day);
    setSelected(null);
    timeline.current?.scrollToDay(day);
  };

  if (!data && loading) return <View style={styles.root} />;
  if (!data?.trip) {
    return (
      <View style={[styles.root, styles.center]}>
        <Empty
          icon="alert-circle-outline"
          title="Trip not found"
          action={<Chip label="Back to map" onPress={() => router.replace('/')} />}
        />
      </View>
    );
  }
  const { trip } = data;
  const selectedMedia = selected ? data.media.find((m) => m.id === selected) : undefined;
  const selectedEntry = selected ? data.entries.find((e) => e.id === selected) : undefined;
  const datedDays = days.filter((d) => d.day !== null);

  return (
    <View style={styles.root}>
      <Map
        style={StyleSheet.absoluteFill}
        points={points}
        lines={lines}
        labels={labels}
        cluster
        viewport={viewport}
        onPointPress={setSelected}
      />

      <View style={[styles.topBar, { top: insets.top + 8 }]} pointerEvents="box-none">
        <IconButton icon="arrow-back" label="Back" onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))} />
        <View style={{ flex: 1 }} />
        <IconButton
          icon="cloud-upload-outline"
          label="Import photos and videos"
          onPress={() => router.push({ pathname: '/trips/[tripId]/import', params: { tripId } })}
        />
        <IconButton
          icon="create-outline"
          label="New note"
          onPress={() =>
            router.push({
              pathname: '/trips/[tripId]/entries/[entryId]',
              params: { tripId, entryId: 'new', ...(focusedDay ? { day: focusedDay } : {}) },
            })
          }
        />
        <IconButton
          icon="settings-outline"
          label="Edit trip"
          onPress={() => router.push({ pathname: '/trips/[tripId]/edit', params: { tripId } })}
        />
      </View>

      {points.length === 0 && data.media.length > 0 ? (
        <View style={[styles.hint, { top: insets.top + 64 }]} pointerEvents="none">
          <Text style={styles.hintText}>No GPS in these photos yet — set a location in the viewer.</Text>
        </View>
      ) : null}

      {selectedMedia || selectedEntry ? (
        <View style={[styles.popup, { bottom: height - sheetTop + 12 }]}>
          {selectedMedia ? (
            <MediaPopup media={selectedMedia} dayIndex={dayOf.get(selectedMedia.id)?.index ?? -1} onClose={() => setSelected(null)} />
          ) : null}
          {selectedEntry ? (
            <EntryPopup entry={selectedEntry} dayIndex={dayOf.get(selectedEntry.id)?.index ?? -1} onClose={() => setSelected(null)} />
          ) : null}
        </View>
      ) : null}

      <BottomSheet
        snap={snap}
        onSnapChange={setSnap}
        peekHeight={190}
        header={
          <View style={styles.sheetHeader}>
            <Text style={styles.title} numberOfLines={1}>
              {trip.title}
            </Text>
            <Text style={styles.subtitle}>
              {[
                formatDateRange(trip.startDate, trip.endDate),
                datedDays.length ? `${datedDays.length} days` : null,
                `${data.media.length} photos & videos`,
                data.entries.length ? plural(data.entries.length, 'note') : null,
              ]
                .filter(Boolean)
                .join(' · ')}
            </Text>
            {datedDays.length > 1 ? (
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.dayChips}>
                <Chip label="All days" active={focusedDay === null} onPress={() => focus(null)} />
                {datedDays.map((d) => (
                  <Chip
                    key={d.day}
                    label={`Day ${d.index + 1} · ${formatDayShort(d.day!)}`}
                    color={dayColor(d.index)}
                    active={focusedDay === d.day}
                    onPress={() => focus(focusedDay === d.day ? null : d.day)}
                  />
                ))}
              </ScrollView>
            ) : null}
          </View>
        }
      >
        <TripTimeline
          ref={timeline}
          trip={trip}
          days={days}
          people={data.people}
          focusedDay={focusedDay}
          onFocusDay={focus}
          bottomInset={insets.bottom}
        />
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
        {dayIndex >= 0 ? <Text style={[styles.popupDay, { color: dayColor(dayIndex) }]}>Day {dayIndex + 1}</Text> : null}
        <Text style={styles.popupText} numberOfLines={2}>
          {media.caption || (media.takenAt ? formatMoment(media.takenAt, media.tzOffsetMin) : media.originalFilename)}
        </Text>
        <Text style={styles.popupOpen}>Open {media.kind} ›</Text>
      </View>
      <Pressable onPress={onClose} hitSlop={10} accessibilityLabel="Close">
        <Icon name="close" size={20} color={colors.muted} />
      </Pressable>
    </Pressable>
  );
}

function EntryPopup({ entry, dayIndex, onClose }: { entry: Entry; dayIndex: number; onClose: () => void }) {
  return (
    <Pressable
      style={styles.popupCard}
      onPress={() => router.push({ pathname: '/trips/[tripId]/entries/[entryId]', params: { tripId: entry.tripId, entryId: entry.id } })}
    >
      <View style={[styles.popupThumb, { backgroundColor: '#fff' }]}>
        <Icon name="create-outline" size={26} color={dayIndex >= 0 ? dayColor(dayIndex) : colors.muted} />
      </View>
      <View style={{ flex: 1, gap: 2 }}>
        {dayIndex >= 0 ? <Text style={[styles.popupDay, { color: dayColor(dayIndex) }]}>Day {dayIndex + 1}</Text> : null}
        <Markdown text={entry.body || 'Empty note'} numberOfLines={3} />
        <Text style={styles.popupOpen}>Open note ›</Text>
      </View>
      <Pressable onPress={onClose} hitSlop={10} accessibilityLabel="Close">
        <Icon name="close" size={20} color={colors.muted} />
      </Pressable>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  center: { alignItems: 'center', justifyContent: 'center' },
  topBar: { position: 'absolute', left: 12, right: 12, flexDirection: 'row', gap: 8 },
  sheetHeader: { paddingHorizontal: 16, paddingBottom: 10, gap: 4 },
  title: { fontSize: 22, fontWeight: '800', color: colors.text },
  subtitle: { fontSize: 13, color: colors.muted },
  dayChips: { gap: 6, paddingTop: 6 },
  popup: { position: 'absolute', left: 12, right: 12, maxWidth: 520, alignSelf: 'center' },
  popupCard: {
    flexDirection: 'row',
    gap: 12,
    alignItems: 'center',
    backgroundColor: colors.card,
    borderRadius: radius.md,
    padding: 10,
    shadowColor: '#000',
    shadowOpacity: 0.2,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 2 },
    elevation: 6,
  },
  popupThumb: {
    width: 64,
    height: 64,
    borderRadius: radius.sm,
    overflow: 'hidden',
    backgroundColor: '#e6e3dd',
    alignItems: 'center',
    justifyContent: 'center',
  },
  popupDay: { fontSize: 12, fontWeight: '800' },
  popupText: { fontSize: 14, color: colors.text },
  popupOpen: { fontSize: 13, color: colors.accent, fontWeight: '600' },
  hint: {
    position: 'absolute',
    alignSelf: 'center',
    backgroundColor: 'rgba(255,255,255,0.92)',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 12,
  },
  hintText: { color: colors.muted, fontSize: 13 },
});
