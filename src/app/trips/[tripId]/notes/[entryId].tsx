import { router, useLocalSearchParams } from 'expo-router';
import { useMemo } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Map } from '@/components/Map';
import { Markdown } from '@/components/Markdown';
import { MediaTile } from '@/components/MediaTile';
import { Avatar } from '@/components/members/Avatar';
import { SongList } from '@/components/trips/SongList';
import { Button, Icon, IconButton } from '@/components/ui';
import { formatCoord, formatMoment, plural } from '@/domain/format';
import { localDay } from '@/domain/time';
import { buildTimeline } from '@/domain/timeline';
import { useMembers } from '@/hooks/useMembers';
import { useOwnership } from '@/hooks/useOwnership';
import { useRepoQuery } from '@/hooks/useRepoQuery';
import { colors, dayColor, fonts, radius, shadow } from '@/theme';

/** A note as a card over the current screen: text, place, attached photos and songs. */
export default function NoteView() {
  const { tripId, entryId } = useLocalSearchParams<{ tripId: string; entryId: string }>();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const { byId } = useMembers();

  const { data } = useRepoQuery(
    async ({ entriesRepo, mediaRepo, songsRepo, tripsRepo }) => {
      const entry = await entriesRepo.get(entryId);
      const [media, songs, trip, all] = await Promise.all([
        entry ? mediaRepo.listByIds(entry.mediaIds) : Promise.resolve([]),
        songsRepo.listByEntry(entryId),
        tripsRepo.get(tripId),
        // For "Day N": the trip's days are numbered over its photos and notes.
        Promise.all([mediaRepo.listByTrip(tripId), entriesRepo.listByTrip(tripId)]),
      ]);
      return { entry, media, songs, trip, all };
    },
    [tripId, entryId],
    { tripId, topics: ['entries', 'media', 'songs', 'trips'] },
  );

  const day = data?.entry?.happenedAt ? localDay(data.entry.happenedAt, data.entry.tzOffsetMin) : null;
  const dayIndex = useMemo(() => {
    if (!data || !day) return -1;
    return buildTimeline(data.all[0], data.all[1]).find((d) => d.day === day)?.index ?? -1;
  }, [data, day]);

  const close = () => (router.canGoBack() ? router.back() : router.replace({ pathname: '/trips/[tripId]', params: { tripId } }));
  const cardWidth = Math.min(680, width - 24);
  const cols = cardWidth > 500 ? 4 : 3;
  const tile = Math.floor((cardWidth - 40 - 8 * (cols - 1)) / cols);

  const own = useOwnership();
  if (!data) return <View style={styles.backdrop} />;
  const { entry } = data;
  const author = entry?.authorId ? byId.get(entry.authorId) : undefined;
  const color = dayIndex >= 0 ? dayColor(dayIndex) : colors.accent;
  // Keep the attached photos in the order they were attached.
  const media = entry ? entry.mediaIds.flatMap((id) => data.media.find((m) => m.id === id) ?? []) : [];

  return (
    <View style={styles.backdrop}>
      <Pressable style={StyleSheet.absoluteFill} onPress={close} accessibilityLabel="Zavrieť poznámku" />
      <View style={[styles.card, { width: cardWidth, maxHeight: height - insets.top - insets.bottom - 32, borderTopColor: color }]}>
        {!entry ? (
          <View style={styles.pad}>
            <Text style={styles.body}>Táto poznámka už neexistuje.</Text>
            <Button title="Zavrieť" onPress={close} />
          </View>
        ) : (
          <>
            <View style={styles.head}>
              {author ? <Avatar person={author} size={40} /> : <Icon name="create-outline" size={28} color={color} />}
              <View style={{ flex: 1 }}>
                <Text style={styles.author}>{author ? author.name : 'Poznámka'}</Text>
                <Text style={styles.when}>{entry.happenedAt ? formatMoment(entry.happenedAt, entry.tzOffsetMin) : 'Bez dátumu'}</Text>
              </View>
              <IconButton icon="close" label="Zavrieť" onPress={close} background={colors.chip} />
            </View>
            <ScrollView contentContainerStyle={styles.pad}>
              {data.trip ? (
                <Text style={styles.trip}>
                  {data.trip.icon ? `${data.trip.icon} ` : ''}
                  {data.trip.title}
                  {dayIndex >= 0 ? <Text style={{ color }}>{`  ·  Deň ${dayIndex + 1}`}</Text> : null}
                </Text>
              ) : null}

              {entry.body ? <Markdown text={entry.body} /> : <Text style={styles.muted}>Nič tu nie je napísané.</Text>}

              {media.length ? (
                <View style={{ gap: 8 }}>
                  <Text style={styles.section}>{plural(media.length, 'photo')}</Text>
                  <View style={styles.grid}>
                    {media.map((m) => (
                      <MediaTile
                        key={m.id}
                        mediaId={m.id}
                        style={{ width: tile, height: tile }}
                        label={m.caption || m.originalFilename}
                        onPress={() => router.push({ pathname: '/trips/[tripId]/media/[mediaId]', params: { tripId, mediaId: m.id } })}
                      />
                    ))}
                  </View>
                </View>
              ) : null}

              {data.songs.length ? (
                <View style={{ gap: 8 }}>
                  <Text style={styles.section}>Piesne</Text>
                  <SongList songs={data.songs} byId={byId} />
                </View>
              ) : null}

              {entry.location ? (
                <View style={{ gap: 8 }}>
                  <View style={styles.row}>
                    <Icon name="location" size={17} color={colors.accent} />
                    <Text style={styles.muted}>{formatCoord(entry.location.lat, entry.location.lon)}</Text>
                  </View>
                  <View style={styles.map}>
                    <Map
                      style={StyleSheet.absoluteFill}
                      points={[{ id: entry.id, lat: entry.location.lat, lon: entry.location.lon, kind: 'entry', color }]}
                      viewport={{
                        bounds: boundsAround(entry.location),
                        key: entry.id,
                        maxZoom: 13,
                        padding: { top: 20, bottom: 20, left: 20, right: 20 },
                      }}
                    />
                  </View>
                </View>
              ) : null}

              <View style={styles.actions}>
                {own.canChange(entry?.authorId ?? null) ? (
                  <Button
                    title="Upraviť poznámku"
                    icon="create-outline"
                    variant="primary"
                    onPress={() => router.push({ pathname: '/trips/[tripId]/entries/[entryId]', params: { tripId, entryId } })}
                  />
                ) : null}
                {day ? (
                  <Button
                    title="Otvoriť deň"
                    icon="calendar-outline"
                    onPress={() => router.push({ pathname: '/trips/[tripId]/days/[day]', params: { tripId, day } })}
                  />
                ) : null}
              </View>
            </ScrollView>
          </>
        )}
      </View>
    </View>
  );
}

function boundsAround(p: { lat: number; lon: number }): [number, number, number, number] {
  const d = 0.02;
  return [p.lon - d, p.lat - d, p.lon + d, p.lat + d];
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: colors.overlay, alignItems: 'center', justifyContent: 'center' },
  card: {
    backgroundColor: colors.card,
    borderRadius: radius.lg,
    overflow: 'hidden',
    borderTopWidth: 6,
    ...shadow,
    shadowOpacity: 0.3,
    elevation: 12,
  },
  head: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 16,
    paddingBottom: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
  },
  author: { fontSize: 20, fontWeight: '700', color: colors.text, fontFamily: fonts.serif },
  when: { fontSize: 15, color: colors.muted },
  pad: { padding: 20, gap: 18 },
  trip: { fontSize: 15, fontWeight: '700', color: colors.muted },
  body: { fontSize: 17, color: colors.text },
  muted: { fontSize: 15, color: colors.muted },
  section: { fontSize: 17, fontWeight: '700', color: colors.text, fontFamily: fonts.serif },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  map: { height: 170, borderRadius: radius.md, overflow: 'hidden', backgroundColor: colors.paper },
  actions: { flexDirection: 'row', gap: 10, flexWrap: 'wrap' },
});
