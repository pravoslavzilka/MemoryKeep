import { router, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Map, type MapLine, type MapPoint } from '@/components/Map';
import { Markdown } from '@/components/Markdown';
import { MediaThumb } from '@/components/MediaThumb';
import { Avatar, MemberChip } from '@/components/members/Avatar';
import { DayBoard } from '@/components/trips/DayBoard';
import { Chip, Empty, Icon, IconButton, SectionTitle } from '@/components/ui';
import { formatDayLong, formatDayShort, plural } from '@/domain/format';
import { localTime } from '@/domain/time';
import { boundsOf, buildDayTracks, buildTimeline, filterTimeline } from '@/domain/timeline';
import type { Entry, UUID } from '@/domain/types';
import { useMembers } from '@/hooks/useMembers';
import { useRepoQuery } from '@/hooks/useRepoQuery';
import { colors, dayColor, radius } from '@/theme';

const WIDE = 900;
const SIDE = 380;
const GAP = 6;

/** One day of a trip: mostly its photos, plus the day board, notes and a small map. */
export default function DayScreen() {
  const { tripId, day } = useLocalSearchParams<{ tripId: string; day: string }>();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const wide = width >= WIDE;
  const [byPerson, setByPerson] = useState<UUID | null>(null);
  const [mapBig, setMapBig] = useState(false);
  const { members, meId, byId } = useMembers();

  const { data } = useRepoQuery(
    async ({ tripsRepo, mediaRepo, entriesRepo, boardRepo }) => {
      const [trip, media, entries, posts] = await Promise.all([
        tripsRepo.get(tripId),
        mediaRepo.listByTrip(tripId),
        entriesRepo.listByTrip(tripId),
        boardRepo.listByDay(tripId, day),
      ]);
      return { trip, media, entries, posts };
    },
    [tripId, day],
    { tripId },
  );

  const allDays = useMemo(() => (data ? buildTimeline(data.media, data.entries).filter((d) => d.day !== null) : []), [data]);
  const pos = allDays.findIndex((d) => d.day === day);
  const fullDay = allDays[pos];
  const prev = pos > 0 ? allDays[pos - 1] : undefined;
  const next = pos >= 0 && pos < allDays.length - 1 ? allDays[pos + 1] : undefined;
  const thisDay = useMemo(() => {
    if (!fullDay) return undefined;
    if (!byPerson) return fullDay;
    return filterTimeline([fullDay], (i) => (i.kind === 'media' ? i.media.addedById === byPerson : i.entry.authorId === byPerson))[0];
  }, [fullDay, byPerson]);

  const color = dayColor(fullDay?.index ?? 0);
  const { points, lines } = useMemo(() => {
    const points: MapPoint[] = [];
    const lines: MapLine[] = [];
    for (const t of buildDayTracks(thisDay ? [thisDay] : [])) {
      for (const p of t.points) points.push({ id: p.id, lat: p.location.lat, lon: p.location.lon, kind: p.kind, color });
      lines.push({ id: `line:${t.day}`, color, coords: t.points.map((p) => p.location) });
    }
    return { points, lines };
  }, [thisDay, color]);
  const bounds = boundsOf(points.map((p) => ({ lat: p.lat, lon: p.lon })));

  const dayMembers = useMemo(() => {
    const ids = new Set<UUID>();
    for (const m of fullDay?.media ?? []) if (m.addedById) ids.add(m.addedById);
    for (const e of fullDay?.entries ?? []) if (e.authorId) ids.add(e.authorId);
    return members.filter((p) => ids.has(p.id));
  }, [fullDay, members]);

  if (!data) return <View style={styles.root} />;
  if (!data.trip) {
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
  const trip = data.trip;
  const go = (d: string) => router.replace({ pathname: '/trips/[tripId]/days/[day]', params: { tripId, day: d } });
  const openMedia = (id: string) => router.push({ pathname: '/trips/[tripId]/media/[mediaId]', params: { tripId, mediaId: id } });

  const galleryWidth = wide ? width - SIDE - 48 : width - 24;
  const cols = Math.max(2, Math.floor(galleryWidth / (wide ? 230 : 160)));
  const tile = Math.floor((galleryWidth - GAP * (cols - 1)) / cols);
  const media = thisDay?.media ?? [];
  const entries = thisDay?.entries ?? [];

  const map = (
    <Map
      style={StyleSheet.absoluteFill}
      points={points}
      lines={lines}
      viewport={
        bounds
          ? { bounds, key: `${day}:${byPerson ?? ''}:${mapBig}`, maxZoom: 15, padding: { top: 24, bottom: 24, left: 24, right: 24 } }
          : undefined
      }
      onPointPress={(id) => {
        if (data.media.some((m) => m.id === id)) openMedia(id);
        else router.push({ pathname: '/trips/[tripId]/entries/[entryId]', params: { tripId, entryId: id } });
      }}
    />
  );

  const gallery = (
    <View style={{ gap: 10 }}>
      {media.length === 0 ? (
        <Empty icon="images-outline" title={byPerson ? 'No photos from this member on this day' : 'No photos on this day'} />
      ) : (
        <View style={[styles.grid, { gap: GAP }]}>
          {media.map((m) => (
            <MediaThumb key={m.id} media={m} size={tile} onPress={() => openMedia(m.id)} />
          ))}
        </View>
      )}
    </View>
  );

  const notesAndBoard = (
    <View style={{ gap: 14 }}>
      <SectionTitle
        right={
          <Chip
            label="+ Note"
            onPress={() => router.push({ pathname: '/trips/[tripId]/entries/[entryId]', params: { tripId, entryId: 'new', day } })}
          />
        }
      >
        {`Notes (${entries.length})`}
      </SectionTitle>
      {entries.length === 0 ? <Text style={styles.muted}>No notes for this day.</Text> : null}
      {entries.map((e) => (
        <NoteCard key={e.id} entry={e} color={color} author={e.authorId ? byId.get(e.authorId) : undefined} />
      ))}
      <SectionTitle>{`Day board (${data.posts.length})`}</SectionTitle>
      <View style={styles.boardBox}>
        {data.posts.length === 0 ? <Text style={styles.muted}>Nothing written yet — leave a memory of the day.</Text> : null}
        <DayBoard tripId={tripId} day={day} posts={data.posts} members={members} meId={meId} byId={byId} />
      </View>
    </View>
  );

  return (
    <View style={styles.root}>
      {/* Header */}
      <View style={[styles.header, { paddingTop: insets.top + 8 }]}>
        <IconButton
          icon="arrow-back"
          label="Back to trip"
          onPress={() => (router.canGoBack() ? router.back() : router.replace({ pathname: '/trips/[tripId]', params: { tripId } }))}
        />
        <View style={[styles.dayBadge, { backgroundColor: color }]}>
          <Text style={styles.dayBadgeText}>{fullDay ? fullDay.index + 1 : '?'}</Text>
        </View>
        <View style={{ flex: 1 }}>
          <Text style={styles.title} numberOfLines={1}>
            Day {fullDay ? fullDay.index + 1 : '?'} · {wide ? formatDayLong(day) : formatDayShort(day)}
          </Text>
          <Text style={styles.subtitle} numberOfLines={1}>
            {trip.icon ? `${trip.icon} ` : ''}
            {trip.title}
            {fullDay
              ? ` · ${plural(fullDay.media.length, 'photo')}${fullDay.entries.length ? ` · ${plural(fullDay.entries.length, 'note')}` : ''}`
              : ''}
          </Text>
        </View>
        <IconButton icon="chevron-back" label="Previous day" onPress={() => prev && go(prev.day!)} color={prev ? colors.text : '#ccc'} />
        <IconButton icon="chevron-forward" label="Next day" onPress={() => next && go(next.day!)} color={next ? colors.text : '#ccc'} />
      </View>

      {dayMembers.length > 0 ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.filterBar} contentContainerStyle={styles.filters}>
          <Text style={styles.filterLabel}>Photos by</Text>
          <Chip label="Everyone" active={byPerson === null} onPress={() => setByPerson(null)} />
          {dayMembers.map((p) => (
            <MemberChip key={p.id} person={p} active={byPerson === p.id} onPress={() => setByPerson(byPerson === p.id ? null : p.id)} />
          ))}
        </ScrollView>
      ) : null}

      {!fullDay ? (
        <Empty icon="calendar-outline" title="Nothing on this day" text="This trip has no photos or notes on that date." />
      ) : wide ? (
        <View style={styles.columns}>
          <ScrollView style={{ flex: 1 }} contentContainerStyle={[styles.pad, { paddingBottom: insets.bottom + 32 }]}>
            {gallery}
          </ScrollView>
          <ScrollView
            style={{ width: SIDE, flexGrow: 0 }}
            contentContainerStyle={[styles.side, { paddingBottom: insets.bottom + 32 }]}
            keyboardShouldPersistTaps="handled"
          >
            <View style={styles.mapCard}>{bounds ? map : <Text style={[styles.muted, styles.noMap]}>No places on this day</Text>}</View>
            {notesAndBoard}
          </ScrollView>
        </View>
      ) : (
        <>
          <ScrollView
            contentContainerStyle={[styles.pad, { gap: 18, paddingBottom: insets.bottom + 170 }]}
            keyboardShouldPersistTaps="handled"
          >
            {gallery}
            {notesAndBoard}
          </ScrollView>
          {bounds ? (
            <View
              style={[
                styles.mini,
                mapBig ? { left: 12, right: 12, height: height * 0.55 } : { width: 140, height: 140 },
                { bottom: insets.bottom + 16 },
              ]}
            >
              {map}
              {!mapBig ? (
                <Pressable
                  style={StyleSheet.absoluteFill}
                  onPress={() => setMapBig(true)}
                  accessibilityRole="button"
                  accessibilityLabel="Enlarge map"
                />
              ) : (
                <View style={styles.miniClose}>
                  <IconButton icon="contract-outline" label="Shrink map" onPress={() => setMapBig(false)} />
                </View>
              )}
            </View>
          ) : null}
        </>
      )}
    </View>
  );
}

function NoteCard({ entry, color, author }: { entry: Entry; color: string; author: { name: string; color: string | null } | undefined }) {
  return (
    <Pressable
      onPress={() => router.push({ pathname: '/trips/[tripId]/entries/[entryId]', params: { tripId: entry.tripId, entryId: entry.id } })}
      style={[styles.note, { borderLeftColor: color }]}
    >
      <View style={styles.noteHead}>
        {author ? <Avatar person={author} size={18} /> : <Icon name="create-outline" size={14} color={colors.muted} />}
        <Text style={styles.noteMeta}>
          {author ? `${author.name} · ` : ''}
          {entry.happenedAt ? localTime(entry.happenedAt, entry.tzOffsetMin) : 'Note'}
        </Text>
        {entry.location ? <Icon name="location-outline" size={13} color={colors.muted} /> : null}
      </View>
      {entry.body ? <Markdown text={entry.body} /> : <Text style={styles.muted}>Empty note</Text>}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  center: { alignItems: 'center', justifyContent: 'center' },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 12,
    paddingBottom: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
  },
  dayBadge: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center' },
  dayBadgeText: { color: '#fff', fontWeight: '800', fontSize: 15 },
  title: { fontSize: 19, fontWeight: '800', color: colors.text },
  subtitle: { fontSize: 13, color: colors.muted },
  filterBar: { flexGrow: 0, flexShrink: 0, minHeight: 52 },
  filters: { gap: 6, paddingHorizontal: 12, paddingVertical: 8, alignItems: 'center' },
  filterLabel: { fontSize: 12, fontWeight: '700', color: colors.muted },
  columns: { flex: 1, flexDirection: 'row' },
  pad: { padding: 12 },
  side: { padding: 12, gap: 14 },
  grid: { flexDirection: 'row', flexWrap: 'wrap' },
  mapCard: { height: 240, borderRadius: radius.lg, overflow: 'hidden', backgroundColor: '#e6e3dd', justifyContent: 'center' },
  noMap: { textAlign: 'center' },
  mini: {
    position: 'absolute',
    right: 12,
    borderRadius: radius.lg,
    overflow: 'hidden',
    borderWidth: 3,
    borderColor: '#fff',
    backgroundColor: '#e6e3dd',
    shadowColor: '#000',
    shadowOpacity: 0.25,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 2 },
    elevation: 10,
  },
  miniClose: { position: 'absolute', right: 8, top: 8 },
  muted: { color: colors.muted, fontSize: 13 },
  boardBox: { gap: 8 },
  note: { backgroundColor: colors.card, borderRadius: radius.md, padding: 12, gap: 6, borderLeftWidth: 4 },
  noteHead: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  noteMeta: { fontSize: 12, color: colors.muted, fontWeight: '600' },
});
