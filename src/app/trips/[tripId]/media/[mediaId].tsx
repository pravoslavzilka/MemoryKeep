import { Image } from 'expo-image';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { FlatList, Platform, Pressable, StyleSheet, Text, TextInput, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { LocationPicker } from '@/components/LocationPicker';
import { MemberChip, MemberPicker } from '@/components/members/Avatar';
import { Button, Icon, IconButton } from '@/components/ui';
import { VideoPlayer } from '@/components/VideoPlayer';
import { ZoomableImage } from '@/components/ZoomableImage';
import { formatCoord, formatMoment } from '@/domain/format';
import { centroid } from '@/domain/geo';
import type { Media, Person } from '@/domain/types';
import { useMembers } from '@/hooks/useMembers';
import { useOwnership } from '@/hooks/useOwnership';
import { useMediaUrl } from '@/hooks/useMediaUrl';
import { useRepoQuery } from '@/hooks/useRepoQuery';
import { confirm } from '@/lib/confirm';
import { downloadMedia, isHeic, type DownloadKind } from '@/lib/download';
import { localDay } from '@/domain/time';
import { getRepos } from '@/repos';

export default function Viewer() {
  const { tripId, mediaId } = useLocalSearchParams<{ tripId: string; mediaId: string }>();
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const list = useRef<FlatList<Media>>(null);
  const [current, setCurrent] = useState<string>(mediaId);
  const [zoomed, setZoomed] = useState(false);
  const [showInfo, setShowInfo] = useState(true);
  const { members, meId, byId } = useMembers();

  const { data } = useRepoQuery(
    async ({ mediaRepo, tripsRepo }) => ({ media: await mediaRepo.listByTrip(tripId), trip: await tripsRepo.get(tripId) }),
    [tripId],
    { tripId, topics: ['media', 'trips'] },
  );
  const items = useMemo(() => (data?.media ?? []).filter((m) => m.status !== 'importing'), [data]);
  const initialIndex = Math.max(
    0,
    items.findIndex((m) => m.id === mediaId),
  );
  const index = Math.max(
    0,
    items.findIndex((m) => m.id === current),
  );
  const item = items[index];

  const go = useCallback(
    (delta: number) => {
      const next = Math.min(items.length - 1, Math.max(0, index + delta));
      if (next !== index) list.current?.scrollToIndex({ index: next, animated: true });
    },
    [index, items.length],
  );

  useEffect(() => {
    if (Platform.OS !== 'web') return;
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement | null)?.tagName === 'TEXTAREA' || (e.target as HTMLElement | null)?.tagName === 'INPUT') return;
      if (e.key === 'ArrowRight') go(1);
      if (e.key === 'ArrowLeft') go(-1);
      if (e.key === 'Escape') router.back();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [go]);

  const onViewable = useCallback(({ viewableItems }: { viewableItems: { item: Media }[] }) => {
    const first = viewableItems[0]?.item;
    if (first) setCurrent(first.id);
  }, []);

  if (!data) return <View style={styles.root} />;
  if (!item) {
    return (
      <View style={[styles.root, styles.center]}>
        <Text style={styles.white}>Táto položka už nie je dostupná.</Text>
        <Button title="Späť" onPress={() => router.back()} />
      </View>
    );
  }

  const tripCenter = centroid(items.flatMap((m) => (m.location ? [m.location] : [])));

  return (
    <View style={styles.root}>
      <Stack.Screen options={{ headerShown: false, animation: 'fade' }} />
      <FlatList
        ref={list}
        data={items}
        horizontal
        pagingEnabled
        scrollEnabled={!zoomed}
        showsHorizontalScrollIndicator={false}
        keyExtractor={(m) => m.id}
        initialScrollIndex={initialIndex}
        getItemLayout={(_, i) => ({ length: width, offset: width * i, index: i })}
        onViewableItemsChanged={onViewable}
        viewabilityConfig={{ itemVisiblePercentThreshold: 60 }}
        windowSize={3}
        initialNumToRender={1}
        maxToRenderPerBatch={2}
        renderItem={({ item: m }) => (
          <Page
            media={m}
            active={m.id === item.id}
            width={width}
            height={height}
            onZoomChange={setZoomed}
            onTap={() => setShowInfo((v) => !v)}
          />
        )}
      />

      <View style={[styles.top, { paddingTop: insets.top + 8 }]} pointerEvents="box-none">
        <IconButton icon="close" label="Zavrieť" onPress={() => router.back()} />
        <Text style={styles.counter}>
          {index + 1} / {items.length}
        </Text>
        <IconButton
          icon={showInfo ? 'information-circle' : 'information-circle-outline'}
          label="Zobraziť alebo skryť podrobnosti"
          onPress={() => setShowInfo((v) => !v)}
        />
      </View>

      {Platform.OS === 'web' && items.length > 1 ? (
        <>
          {index > 0 ? (
            <View style={[styles.arrow, { left: 12 }]}>
              <IconButton icon="chevron-back" label="Predchádzajúca" onPress={() => go(-1)} />
            </View>
          ) : null}
          {index < items.length - 1 ? (
            <View style={[styles.arrow, { right: 12 }]}>
              <IconButton icon="chevron-forward" label="Nasledujúca" onPress={() => go(1)} />
            </View>
          ) : null}
        </>
      ) : null}

      {showInfo ? (
        <Info
          key={item.id}
          media={item}
          isCover={data.trip?.coverMediaId === item.id}
          around={tripCenter}
          bottomInset={insets.bottom}
          members={members}
          meId={meId}
          byId={byId}
        />
      ) : null}
    </View>
  );
}

function Page({
  media,
  active,
  width,
  height,
  onZoomChange,
  onTap,
}: {
  media: Media;
  active: boolean;
  width: number;
  height: number;
  onZoomChange: (z: boolean) => void;
  onTap: () => void;
}) {
  const display = useMediaUrl(media.id, media.kind === 'video' ? ['original'] : ['preview', 'original']);
  const poster = useMediaUrl(media.id, ['poster', 'thumb']);

  if (media.statusReason === 'heic_unsupported_web') {
    return (
      <View style={[styles.center, { width, height, gap: 8, padding: 32 }]}>
        <Icon name="eye-off-outline" size={40} color="#aaa" />
        <Text style={styles.white}>Túto HEIC fotku sa nepodarilo previesť na zobrazenie.</Text>
        <Text style={styles.dim}>Originál je bezpečne uložený a zobrazí sa na iPhone, Androide a v Safari.</Text>
      </View>
    );
  }
  if (media.status === 'failed') {
    return (
      <View style={[styles.center, { width, height, gap: 8 }]}>
        <Icon name="alert-circle-outline" size={40} color="#f66" />
        <Text style={styles.white}>Import súboru {media.originalFilename} zlyhal.</Text>
      </View>
    );
  }
  if (media.kind === 'video') {
    return (
      <View style={[styles.center, { width, height }]}>
        {active && display ? (
          <VideoPlayer uri={display} width={width} height={height * 0.8} />
        ) : poster ? (
          <Image source={{ uri: poster }} style={{ width, height }} contentFit="contain" />
        ) : (
          <Icon name="videocam-outline" size={40} color="#aaa" />
        )}
      </View>
    );
  }
  return (
    <Pressable onPress={onTap} style={[styles.center, { width, height }]}>
      {display ? (
        <ZoomableImage uri={display} width={width} height={height} onZoomChange={onZoomChange} />
      ) : (
        <Icon name="image-outline" size={40} color="#aaa" />
      )}
    </Pressable>
  );
}

function Info({
  media,
  isCover,
  around,
  bottomInset,
  members,
  meId,
  byId,
}: {
  media: Media;
  isCover: boolean;
  around: { lat: number; lon: number } | null;
  bottomInset: number;
  members: Person[];
  meId: string | null;
  byId: Map<string, Person>;
}) {
  const { mediaRepo, tripsRepo } = getRepos();
  const [caption, setCaption] = useState(media.caption);
  const [picking, setPicking] = useState(false);
  const [choosingBy, setChoosingBy] = useState(false);
  const own = useOwnership();
  const mayRemove = own.canChange(media.addedById);
  // Signed in: the uploader is fixed; only the admin can label photos from before sign-in.
  const mayRelabel = own.signedIn ? own.isAdmin && !own.isAccount(media.addedById ?? '') : members.length > 0;
  const [notice, setNotice] = useState<string | null>(null);
  const day = media.takenAt ? localDay(media.takenAt, media.tzOffsetMin) : null;
  const viewable = media.kind === 'photo' && media.status === 'ready' && !media.statusReason;

  const download = async (kind: DownloadKind) => {
    setNotice(null);
    try {
      setNotice(await downloadMedia(media, kind));
    } catch (e) {
      setNotice(e instanceof Error ? e.message : String(e));
    }
  };
  const setDayCover = async () => {
    if (!day) return;
    await getRepos().daysRepo.setCover(media.tripId, day, media.id);
    setNotice('Nastavené ako titulná fotka dňa');
  };
  const by = media.addedById ? (byId.get(media.addedById) ?? null) : null;
  const placeBy = media.locationSetById ? byId.get(media.locationSetById) : undefined;

  const saveCaption = () => {
    if (caption !== media.caption) void mediaRepo.setCaption(media.id, caption);
  };
  const remove = async () => {
    if (await confirm('Odstrániť z výletu?', `${media.originalFilename} sa v tomto výlete skryje.`, 'Odstrániť', true)) {
      await mediaRepo.softDelete(media.id);
    }
  };

  return (
    <View style={[styles.info, { paddingBottom: bottomInset + 12 }]}>
      <View style={styles.infoRow}>
        <Icon name="time-outline" size={16} color="#ddd" />
        <Text style={styles.infoText}>
          {media.takenAt ? formatMoment(media.takenAt, media.tzOffsetMin) : 'Neznámy dátum'}
          {media.takenAtSource === 'file' ? '  · odhadnuté z dátumu súboru' : ''}
        </Text>
      </View>
      <Pressable
        style={styles.infoRow}
        onPress={mayRemove ? () => setPicking(true) : undefined}
        disabled={!mayRemove}
        accessibilityRole="button"
      >
        <Icon name="location-outline" size={16} color="#ddd" />
        <Text style={styles.infoText}>
          {media.location ? formatCoord(media.location.lat, media.location.lon) : 'Bez miesta'}
          {placeBy ? `  · miesto určil(a) ${placeBy.name}` : ''}
        </Text>
        {mayRemove ? <Text style={styles.link}>{media.location ? 'Zmeniť' : 'Nastaviť miesto'}</Text> : null}
      </Pressable>
      <View style={styles.infoRow}>
        <Icon name="camera-outline" size={16} color="#ddd" />
        <Text style={styles.infoText}>{media.kind === 'video' ? 'Video od' : 'Fotka od'}</Text>
        {choosingBy ? (
          <View style={{ flex: 1 }}>
            <MemberPicker
              members={members}
              value={media.addedById}
              allowNone
              onChange={(id) => {
                setChoosingBy(false);
                void mediaRepo.setAddedBy(media.id, id);
              }}
            />
          </View>
        ) : (
          <MemberChip person={by} onPress={mayRelabel ? () => setChoosingBy(true) : undefined} />
        )}
      </View>
      <TextInput
        value={caption}
        onChangeText={setCaption}
        editable={mayRemove}
        onBlur={saveCaption}
        onSubmitEditing={saveCaption}
        placeholder={mayRemove ? 'Pridať popis…' : ''}
        placeholderTextColor="#999"
        style={styles.caption}
        multiline
        blurOnSubmit
      />
      <View style={styles.infoRow}>
        <Text style={styles.dim} numberOfLines={1}>
          {media.originalFilename}
          {media.width && media.height ? ` · ${media.width}×${media.height}` : ''}
        </Text>
        <View style={{ flex: 1 }} />
      </View>
      <View style={[styles.infoRow, { flexWrap: 'wrap' }]}>
        {media.status !== 'failed' ? (
          <Button title="Stiahnuť" icon="download-outline" small variant="ghost" onPress={() => void download('original')} tint="#ffe3c2" />
        ) : null}
        {isHeic(media) && viewable ? (
          <Button
            title="Stiahnuť JPEG"
            icon="download-outline"
            small
            variant="ghost"
            onPress={() => void download('jpeg')}
            tint="#ffe3c2"
          />
        ) : null}
        {!isCover && viewable ? (
          <Button
            title="Titulná fotka výletu"
            icon="star-outline"
            small
            variant="ghost"
            onPress={() => void tripsRepo.update(media.tripId, { coverMediaId: media.id })}
            tint="#ffe3c2"
          />
        ) : null}
        {isCover ? <Text style={styles.dim}>★ Titulná fotka výletu</Text> : null}
        {viewable && day ? (
          <Button title="Titulná fotka dňa" icon="image-outline" small variant="ghost" onPress={() => void setDayCover()} tint="#ffe3c2" />
        ) : null}
        <View style={{ flex: 1 }} />
        {mayRemove ? (
          <IconButton
            icon="trash-outline"
            label="Odstrániť z výletu"
            onPress={remove}
            color="#ffb4b4"
            background="rgba(255,255,255,0.12)"
            size={18}
          />
        ) : (
          <Text style={styles.dim}>Odstrániť to môže len {by && own.isAccount(by.id) ? by.name : 'správca'}</Text>
        )}
      </View>
      {notice ? <Text style={styles.notice}>{notice}</Text> : null}
      <LocationPicker
        visible={picking}
        initial={media.location}
        around={around}
        onCancel={() => setPicking(false)}
        onPick={(p) => {
          setPicking(false);
          void mediaRepo.setLocation(media.id, p, meId);
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#000' },
  center: { alignItems: 'center', justifyContent: 'center' },
  white: { color: '#fff', fontSize: 17, textAlign: 'center' },
  dim: { color: '#aaa', fontSize: 14 },
  top: { position: 'absolute', top: 0, left: 12, right: 12, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  counter: {
    color: '#fff',
    fontWeight: '600',
    backgroundColor: 'rgba(0,0,0,0.4)',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 10,
    overflow: 'hidden',
  },
  arrow: { position: 'absolute', top: '45%' },
  info: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(0,0,0,0.62)',
    paddingHorizontal: 16,
    paddingTop: 12,
    gap: 8,
  },
  infoRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  infoText: { color: '#eee', fontSize: 16, flexShrink: 1 },
  link: { color: '#ffa94d', fontWeight: '600', fontSize: 16 },
  notice: { color: '#ffe3c2', fontSize: 15 },
  caption: { color: '#fff', fontSize: 17, borderBottomWidth: 1, borderColor: 'rgba(255,255,255,0.3)', paddingVertical: 6, maxHeight: 90 },
});
