import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { Modal, Platform, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Map } from '@/components/Map';
import { Markdown } from '@/components/Markdown';
import { MediaThumb } from '@/components/MediaThumb';
import { MediaTile } from '@/components/MediaTile';
import { Avatar, MemberChip } from '@/components/members/Avatar';
import { SongList } from '@/components/trips/SongList';
import { MapHoverCard } from '@/components/trips/MapHoverCard';
import { PlaceGroup } from '@/components/trips/PlaceGroup';
import { buildTripMap, dayOfPin } from '@/components/trips/tripMap';
import { Button, Chip, Empty, Icon, IconButton, Input, SectionTitle } from '@/components/ui';
import { formatDayLong, plural } from '@/domain/format';
import { localTime } from '@/domain/time';
import { boundsOf, buildTimeline, filterTimeline } from '@/domain/timeline';
import type { Entry, Media, Person, UUID } from '@/domain/types';
import { useMembers } from '@/hooks/useMembers';
import { useOwnership } from '@/hooks/useOwnership';
import { useRepoQuery } from '@/hooks/useRepoQuery';
import { getRepos } from '@/repos';
import { colors, dayColor, fonts, radius, shadow } from '@/theme';

const WIDE = 900;
const SIDE = 380;
const GAP = 8;
const MAX_PAGE = 1320;

/** One day of a trip: a cover photo, then mostly its photos; notes, songs and a small map beside. */
export default function DayScreen() {
  const { tripId, day } = useLocalSearchParams<{ tripId: string; day: string }>();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const wide = width >= WIDE;
  const [byPerson, setByPerson] = useState<UUID | null>(null);
  const [mapBig, setMapBig] = useState(false);
  const [group, setGroup] = useState<string[] | null>(null);
  const [hover, setHover] = useState<{ id: string; x: number; y: number } | null>(null);
  const [mapWidth, setMapWidth] = useState(0);
  useEffect(() => {
    if (Platform.OS !== 'web' || !mapBig) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setMapBig(false);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [mapBig]);
  const [choosingCover, setChoosingCover] = useState(false);
  const { members, meId, byId } = useMembers();
  const own = useOwnership();

  const { data } = useRepoQuery(
    async ({ tripsRepo, mediaRepo, entriesRepo, songsRepo, daysRepo }) => {
      const [trip, media, entries, songs, tripDay] = await Promise.all([
        tripsRepo.get(tripId),
        mediaRepo.listByTrip(tripId),
        entriesRepo.listByTrip(tripId),
        songsRepo.listByTrip(tripId),
        daysRepo.get(tripId, day),
      ]);
      return { trip, media, entries, songs: songs.filter((s) => s.day === day), tripDay };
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
    if (!fullDay || !byPerson) return fullDay;
    return filterTimeline([fullDay], (i) => (i.kind === 'media' ? i.media.addedById === byPerson : i.entry.authorId === byPerson))[0];
  }, [fullDay, byPerson]);

  const color = dayColor(fullDay?.index ?? 0);
  // The day's centre with its photos and thin lines out to hikes (as on the trip map).
  const { points, lines } = useMemo(() => buildTripMap(thisDay ? [thisDay] : []), [thisDay]);
  const bounds = boundsOf(points.map((p) => ({ lat: p.lat, lon: p.lon })));

  // Who took the day's photos, most first.
  const contributors = useMemo(() => {
    const n = new globalThis.Map<UUID, number>();
    for (const m of fullDay?.media ?? []) if (m.addedById) n.set(m.addedById, (n.get(m.addedById) ?? 0) + 1);
    return [...n].flatMap(([id, count]) => (byId.has(id) ? [{ person: byId.get(id)!, count }] : [])).sort((a, b) => b.count - a.count);
  }, [fullDay, byId]);
  const dayMembers = useMemo(() => {
    const ids = new Set<UUID>(contributors.map((c) => c.person.id));
    for (const e of fullDay?.entries ?? []) if (e.authorId) ids.add(e.authorId);
    return members.filter((p) => ids.has(p.id));
  }, [contributors, fullDay, members]);

  if (!data) return <View style={styles.root} />;
  if (!data.trip) {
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
  const trip = data.trip;
  const go = (d: string) => router.replace({ pathname: '/trips/[tripId]/days/[day]', params: { tripId, day: d } });
  const openMedia = (id: string) => router.push({ pathname: '/trips/[tripId]/media/[mediaId]', params: { tripId, mediaId: id } });
  const back = () => (router.canGoBack() ? router.back() : router.replace({ pathname: '/trips/[tripId]', params: { tripId } }));

  const photos = (fullDay?.media ?? []).filter((m) => m.kind === 'photo' && m.status === 'ready' && !m.statusReason);
  const coverId = data.tripDay?.coverMediaId ?? photos[0]?.id ?? null;
  const pageWidth = Math.min(width, MAX_PAGE);
  const galleryWidth = wide ? pageWidth - SIDE - 24 * 2 - 24 : pageWidth - 32;
  const cols = Math.max(2, Math.floor(galleryWidth / (wide ? 220 : 150)));
  const tile = Math.floor((galleryWidth - GAP * (cols - 1)) / cols);
  const media = thisDay?.media ?? [];
  const entries = thisDay?.entries ?? [];
  const coverHeight = wide ? 300 : 210;

  const map = (
    <View style={StyleSheet.absoluteFill} onLayout={(e) => setMapWidth(e.nativeEvent.layout.width)}>
      <Map
        style={StyleSheet.absoluteFill}
        points={points}
        lines={lines}
        cluster
        onClusterPress={setGroup}
        onPointHover={setHover}
        viewport={
          bounds
            ? { bounds, key: `${day}:${byPerson ?? ''}:${mapBig}`, maxZoom: 15, padding: { top: 24, bottom: 24, left: 24, right: 24 } }
            : undefined
        }
        onPointPress={(id) => {
          if (dayOfPin(id)) return;
          if (data.media.some((m) => m.id === id)) openMedia(id);
          else router.push({ pathname: '/trips/[tripId]/notes/[entryId]', params: { tripId, entryId: id } });
        }}
      />
      {/* Only on the big map: the small one is covered by its "enlarge" button. */}
      {mapBig || wide ? <MapHoverCard hover={hover} media={data.media} entries={data.entries} byId={byId} mapWidth={mapWidth} /> : null}
      {group ? (
        <View style={styles.group}>
          <PlaceGroup tripId={tripId} ids={group} media={data.media} entries={data.entries} onClose={() => setGroup(null)} />
        </View>
      ) : null}
    </View>
  );

  const header = (
    <View>
      {/* Cover, Notion-style */}
      <View style={[styles.cover, { height: coverHeight }]}>
        {coverId ? (
          <MediaTile mediaId={coverId} big style={[StyleSheet.absoluteFill, { borderRadius: 0 }]} label="Titulná fotka dňa" />
        ) : (
          <View style={[StyleSheet.absoluteFill, { backgroundColor: color, opacity: 0.25 }]} />
        )}
        <View style={styles.coverShade} pointerEvents="none" />
        <View style={[styles.coverTop, { top: insets.top + 12 }]}>
          <IconButton icon="arrow-back" label="Späť na výlet" onPress={back} />
          <View style={{ flex: 1 }} />
          <IconButton
            icon="chevron-back"
            label="Predchádzajúci deň"
            onPress={() => prev && go(prev.day!)}
            color={prev ? colors.text : '#c9bba8'}
          />
          <IconButton
            icon="chevron-forward"
            label="Nasledujúci deň"
            onPress={() => next && go(next.day!)}
            color={next ? colors.text : '#c9bba8'}
          />
        </View>
        {photos.length ? (
          <Pressable
            style={styles.coverBtn}
            onPress={() => setChoosingCover(true)}
            accessibilityRole="button"
            accessibilityLabel="Zmeniť titulnú fotku"
          >
            <Icon name="image-outline" size={16} color={colors.text} />
            <Text style={styles.coverBtnText}>Zmeniť titulnú fotku</Text>
          </Pressable>
        ) : null}
      </View>

      <View style={[styles.titleArea, { maxWidth: MAX_PAGE }]} pointerEvents="box-none">
        <View style={[styles.badge, { backgroundColor: color }]}>
          <Text style={styles.badgeText}>{fullDay ? fullDay.index + 1 : '?'}</Text>
        </View>
        <Text style={styles.title} accessibilityRole="header">
          Deň {fullDay ? fullDay.index + 1 : '?'} · {formatDayLong(day)}
        </Text>
        <Pressable onPress={back} accessibilityRole="link">
          <Text style={styles.tripLink}>
            {trip.icon ? `${trip.icon} ` : ''}
            {trip.title}
            {trip.place ? <Text style={styles.muted}>{`  ·  ${trip.place}`}</Text> : null}
          </Text>
        </Pressable>
        {fullDay ? (
          <Text style={styles.meta}>
            {[
              plural(fullDay.media.length, 'photo'),
              fullDay.entries.length ? plural(fullDay.entries.length, 'note') : null,
              data.songs.length ? plural(data.songs.length, 'song') : null,
            ]
              .filter(Boolean)
              .join(' · ')}
          </Text>
        ) : null}
        {contributors.length ? (
          <View style={styles.people}>
            <Icon name="camera-outline" size={17} color={colors.muted} />
            {contributors.map((c) => (
              <View key={c.person.id} style={styles.person}>
                <Avatar person={c.person} size={24} />
                <Text style={styles.personText}>
                  {c.person.name} <Text style={styles.muted}>{c.count}</Text>
                </Text>
              </View>
            ))}
          </View>
        ) : null}
        {dayMembers.length > 1 ? (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filters}>
            <Text style={styles.filterLabel}>Fotky od</Text>
            <Chip label="Všetci" active={byPerson === null} onPress={() => setByPerson(null)} />
            {dayMembers.map((p) => (
              <MemberChip key={p.id} person={p} active={byPerson === p.id} onPress={() => setByPerson(byPerson === p.id ? null : p.id)} />
            ))}
          </ScrollView>
        ) : null}
      </View>
    </View>
  );

  const gallery =
    media.length === 0 ? (
      <Empty
        icon="images-outline"
        title={byPerson ? 'Od tohto člena z tohto dňa nie sú žiadne fotky' : 'Z tohto dňa nie sú žiadne fotky'}
      />
    ) : (
      <View style={[styles.grid, { gap: GAP }]}>
        {media.map((m) => (
          <MediaThumb
            key={m.id}
            media={m}
            size={tile}
            onPress={() => openMedia(m.id)}
            by={m.addedById ? byId.get(m.addedById) : undefined}
          />
        ))}
      </View>
    );

  const notes = (
    <View style={{ gap: 12 }}>
      <SectionTitle
        icon="create-outline"
        right={
          <Chip
            label="+ Poznámka"
            onPress={() => router.push({ pathname: '/trips/[tripId]/entries/[entryId]', params: { tripId, entryId: 'new', day } })}
          />
        }
      >{`Poznámky (${entries.length})`}</SectionTitle>
      {entries.length === 0 ? <Text style={styles.muted}>K tomuto dňu zatiaľ nie sú poznámky.</Text> : null}
      {entries.map((e) => (
        <NoteCard key={e.id} entry={e} color={color} author={e.authorId ? byId.get(e.authorId) : undefined} media={data.media} />
      ))}
    </View>
  );

  const songs = (
    <View style={{ gap: 12 }}>
      <SectionTitle icon="musical-notes">{`Piesne (${data.songs.length})`}</SectionTitle>
      <View style={styles.songsCard}>
        {data.songs.length ? (
          <SongList
            songs={data.songs}
            byId={byId}
            onRemove={(s) => void getRepos().songsRepo.softDelete(s.id)}
            canRemove={(s) => own.canChange(s.addedById)}
          />
        ) : (
          <Text style={styles.muted}>Čo ste v tento deň počúvali?</Text>
        )}
        <AddSong tripId={tripId} day={day} meId={meId} />
      </View>
    </View>
  );

  return (
    <View style={styles.root}>
      <ScrollView contentContainerStyle={{ paddingBottom: insets.bottom + (wide ? 40 : 190) }} keyboardShouldPersistTaps="handled">
        {header}
        {!fullDay ? (
          <Empty icon="calendar-outline" title="V tento deň tu nič nie je" text="Tento výlet nemá z toho dňa žiadne fotky ani poznámky." />
        ) : wide ? (
          <View style={[styles.columns, { maxWidth: MAX_PAGE }]}>
            <View style={{ flex: 1 }}>{gallery}</View>
            <View style={{ width: SIDE, gap: 24 }}>
              {bounds ? (
                <View style={styles.mapCard}>
                  {mapBig ? null : (
                    <>
                      {map}
                      <Pressable
                        style={StyleSheet.absoluteFill}
                        onPress={() => setMapBig(true)}
                        accessibilityRole="button"
                        accessibilityLabel="Zväčšiť mapu"
                      />
                      <View style={styles.expandHint} pointerEvents="none">
                        <Icon name="expand-outline" size={16} color={colors.text} />
                        <Text style={styles.expandText}>Zväčšiť</Text>
                      </View>
                    </>
                  )}
                </View>
              ) : null}
              {notes}
              {songs}
            </View>
          </View>
        ) : (
          <View style={styles.narrow}>
            {gallery}
            {notes}
            {songs}
          </View>
        )}
      </ScrollView>

      {!wide && bounds ? (
        <View
          style={[
            styles.mini,
            mapBig ? { left: 12, right: 12, height: height * 0.55 } : { width: 150, height: 150 },
            { bottom: insets.bottom + 16 },
          ]}
        >
          {map}
          {!mapBig ? (
            <>
              <Pressable
                style={StyleSheet.absoluteFill}
                onPress={() => setMapBig(true)}
                accessibilityRole="button"
                accessibilityLabel="Zväčšiť mapu"
              />
              <View style={[styles.expandHint, styles.expandHintSmall]} pointerEvents="none">
                <Icon name="expand-outline" size={15} color={colors.text} />
              </View>
            </>
          ) : (
            <View style={styles.miniClose}>
              <IconButton icon="contract-outline" label="Zmenšiť mapu" onPress={() => setMapBig(false)} />
            </View>
          )}
        </View>
      ) : null}

      {wide && bounds && mapBig ? (
        <View style={styles.bigBack}>
          <Pressable style={StyleSheet.absoluteFill} onPress={() => setMapBig(false)} accessibilityLabel="Zmenšiť mapu" />
          <View style={[styles.bigMap, { top: insets.top + 32, bottom: insets.bottom + 32, maxWidth: MAX_PAGE }]}>
            {map}
            <View style={styles.miniClose}>
              <IconButton icon="contract-outline" label="Zmenšiť mapu" onPress={() => setMapBig(false)} />
            </View>
          </View>
        </View>
      ) : null}

      <CoverPicker
        visible={choosingCover}
        photos={photos}
        current={coverId}
        onClose={() => setChoosingCover(false)}
        onPick={(id) => {
          setChoosingCover(false);
          void getRepos().daysRepo.setCover(tripId, day, id);
        }}
      />
    </View>
  );
}

function NoteCard({ entry, color, author, media }: { entry: Entry; color: string; author: Person | undefined; media: Media[] }) {
  const attached = entry.mediaIds.filter((id) => media.some((m) => m.id === id));
  return (
    <Pressable
      onPress={() => router.push({ pathname: '/trips/[tripId]/notes/[entryId]', params: { tripId: entry.tripId, entryId: entry.id } })}
      style={({ pressed }) => [styles.note, { borderLeftColor: color }, pressed && { opacity: 0.85 }]}
      accessibilityRole="button"
      accessibilityLabel={`Poznámka${author ? ` od ${author.name}` : ''}`}
    >
      <View style={styles.noteHead}>
        {author ? <Avatar person={author} size={22} /> : <Icon name="create-outline" size={16} color={colors.muted} />}
        <Text style={styles.noteMeta}>
          {author ? `${author.name} · ` : ''}
          {entry.happenedAt ? localTime(entry.happenedAt, entry.tzOffsetMin) : 'Poznámka'}
        </Text>
        {entry.location ? <Icon name="location-outline" size={15} color={colors.muted} /> : null}
      </View>
      {entry.body ? <Markdown text={entry.body} numberOfLines={4} /> : <Text style={styles.muted}>Prázdna poznámka</Text>}
      {attached.length ? (
        <View style={styles.noteThumbs}>
          {attached.slice(0, 4).map((id) => (
            <MediaTile key={id} mediaId={id} style={styles.noteThumb} />
          ))}
          {attached.length > 4 ? <Text style={styles.muted}>+{attached.length - 4}</Text> : null}
        </View>
      ) : null}
    </Pressable>
  );
}

function AddSong({ tripId, day, meId }: { tripId: UUID; day: string; meId: UUID | null }) {
  const [title, setTitle] = useState('');
  const [artist, setArtist] = useState('');
  const [url, setUrl] = useState('');
  const [error, setError] = useState<string | null>(null);
  const add = async () => {
    if (!title.trim()) return;
    setError(null);
    try {
      await getRepos().songsRepo.create({ tripId, day, title, artist, url: url || null, addedById: meId });
      setTitle('');
      setArtist('');
      setUrl('');
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };
  return (
    <View style={{ gap: 8 }}>
      <View style={styles.songRow}>
        <View style={{ flex: 1.3 }}>
          <Input
            value={title}
            onChangeText={setTitle}
            placeholder="Názov piesne"
            accessibilityLabel="Názov piesne"
            onSubmitEditing={() => void add()}
          />
        </View>
        <View style={{ flex: 1 }}>
          <Input
            value={artist}
            onChangeText={setArtist}
            placeholder="Interpret"
            accessibilityLabel="Interpret"
            onSubmitEditing={() => void add()}
          />
        </View>
      </View>
      <View style={styles.songRow}>
        <View style={{ flex: 1 }}>
          <Input
            value={url}
            onChangeText={setUrl}
            placeholder="Odkaz (nepovinné)"
            autoCapitalize="none"
            accessibilityLabel="Odkaz na pieseň"
          />
        </View>
        <Button title="Pridať pieseň" icon="add" onPress={() => void add()} disabled={!title.trim()} />
      </View>
      {error ? <Text style={{ color: colors.danger }}>{error}</Text> : null}
    </View>
  );
}

function CoverPicker({
  visible,
  photos,
  current,
  onClose,
  onPick,
}: {
  visible: boolean;
  photos: Media[];
  current: UUID | null;
  onClose: () => void;
  onPick: (id: UUID | null) => void;
}) {
  const { width, height } = useWindowDimensions();
  const boxWidth = Math.min(720, width - 24);
  const cols = boxWidth > 520 ? 5 : 3;
  const tile = Math.floor((boxWidth - 32 - 8 * (cols - 1)) / cols);
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.modalBack}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel="Zavrieť" />
        <View style={[styles.modal, { width: boxWidth, maxHeight: height - 60 }]}>
          <View style={styles.modalHead}>
            <Text style={styles.modalTitle}>Vyberte titulnú fotku dňa</Text>
            <IconButton icon="close" label="Zavrieť" onPress={onClose} background={colors.chip} />
          </View>
          <ScrollView contentContainerStyle={[styles.grid, { gap: 8, padding: 16 }]}>
            {photos.map((m) => (
              <MediaThumb key={m.id} media={m} size={tile} selected={m.id === current} onPress={() => onPick(m.id)} />
            ))}
          </ScrollView>
          <View style={{ padding: 16, paddingTop: 0 }}>
            <Button title="Použiť prvú fotku" onPress={() => onPick(null)} />
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  center: { alignItems: 'center', justifyContent: 'center' },
  cover: { width: '100%', backgroundColor: colors.paper, overflow: 'hidden' },
  coverShade: { position: 'absolute', left: 0, right: 0, top: 0, height: 90, backgroundColor: 'rgba(30,20,12,0.18)' },
  coverTop: { position: 'absolute', left: 16, right: 16, flexDirection: 'row', gap: 8 },
  coverBtn: {
    position: 'absolute',
    right: 16,
    bottom: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(255,250,242,0.92)',
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 16,
  },
  coverBtnText: { fontSize: 15, fontWeight: '600', color: colors.text },
  titleArea: { width: '100%', alignSelf: 'center', paddingHorizontal: 24, gap: 6, marginTop: -32, marginBottom: 20 },
  badge: {
    width: 64,
    height: 64,
    borderRadius: 32,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 4,
    borderColor: colors.bg,
    marginBottom: 6,
  },
  badgeText: { color: '#fff', fontWeight: '800', fontSize: 26 },
  title: { fontSize: 32, fontWeight: '700', color: colors.text, fontFamily: fonts.serif, lineHeight: 38 },
  tripLink: { fontSize: 17, fontWeight: '700', color: colors.accent },
  meta: { fontSize: 16, color: colors.muted },
  people: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 12, marginTop: 4 },
  person: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  personText: { fontSize: 16, fontWeight: '600', color: colors.text },
  filters: { gap: 8, alignItems: 'center', paddingTop: 6 },
  filterLabel: { fontSize: 15, fontWeight: '700', color: colors.muted },
  columns: { width: '100%', alignSelf: 'center', flexDirection: 'row', gap: 24, paddingHorizontal: 24, alignItems: 'flex-start' },
  narrow: { paddingHorizontal: 16, gap: 26 },
  grid: { flexDirection: 'row', flexWrap: 'wrap' },
  mapCard: { height: 230, borderRadius: radius.lg, overflow: 'hidden', backgroundColor: colors.paper, ...shadow },
  mini: {
    position: 'absolute',
    right: 12,
    borderRadius: radius.lg,
    overflow: 'hidden',
    borderWidth: 3,
    borderColor: colors.card,
    backgroundColor: colors.paper,
    ...shadow,
    shadowOpacity: 0.25,
    elevation: 10,
  },
  miniClose: { position: 'absolute', right: 8, top: 8 },
  group: { position: 'absolute', left: 10, right: 10, bottom: 10, maxWidth: 520, alignSelf: 'center' },
  expandHint: {
    position: 'absolute',
    right: 10,
    top: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: 'rgba(255,250,242,0.94)',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 14,
  },
  expandHintSmall: { right: 6, top: 6, paddingHorizontal: 6 },
  expandText: { fontSize: 14, fontWeight: '600', color: colors.text },
  bigBack: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: colors.overlay, alignItems: 'center' },
  bigMap: {
    position: 'absolute',
    left: 32,
    right: 32,
    marginHorizontal: 'auto',
    borderRadius: radius.lg,
    overflow: 'hidden',
    borderWidth: 3,
    borderColor: colors.card,
    backgroundColor: colors.paper,
    ...shadow,
  },
  muted: { color: colors.muted, fontSize: 15 },
  songsCard: {
    backgroundColor: colors.card,
    borderRadius: radius.lg,
    padding: 14,
    gap: 14,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    ...shadow,
  },
  songRow: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  note: {
    backgroundColor: colors.card,
    borderRadius: radius.md,
    padding: 14,
    gap: 8,
    borderLeftWidth: 4,
    ...shadow,
  },
  noteHead: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  noteMeta: { fontSize: 15, color: colors.muted, fontWeight: '600' },
  noteThumbs: { flexDirection: 'row', gap: 6, alignItems: 'center' },
  noteThumb: { width: 54, height: 54, borderRadius: 8 },
  modalBack: { flex: 1, backgroundColor: colors.overlay, alignItems: 'center', justifyContent: 'center' },
  modal: { backgroundColor: colors.card, borderRadius: radius.lg, overflow: 'hidden' },
  modalHead: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 16,
    paddingBottom: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
  },
  modalTitle: { flex: 1, fontSize: 21, fontWeight: '700', color: colors.text, fontFamily: fonts.serif },
});
