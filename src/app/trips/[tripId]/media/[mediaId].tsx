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
        <Text style={styles.white}>This item is no longer available.</Text>
        <Button title="Back" onPress={() => router.back()} />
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
        <IconButton icon="close" label="Close" onPress={() => router.back()} />
        <Text style={styles.counter}>
          {index + 1} / {items.length}
        </Text>
        <IconButton
          icon={showInfo ? 'information-circle' : 'information-circle-outline'}
          label="Toggle details"
          onPress={() => setShowInfo((v) => !v)}
        />
      </View>

      {Platform.OS === 'web' && items.length > 1 ? (
        <>
          {index > 0 ? (
            <View style={[styles.arrow, { left: 12 }]}>
              <IconButton icon="chevron-back" label="Previous" onPress={() => go(-1)} />
            </View>
          ) : null}
          {index < items.length - 1 ? (
            <View style={[styles.arrow, { right: 12 }]}>
              <IconButton icon="chevron-forward" label="Next" onPress={() => go(1)} />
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
        <Text style={styles.white}>This HEIC photo could not be converted for display.</Text>
        <Text style={styles.dim}>The original is stored safely and shows on iPhone, Android and in Safari.</Text>
      </View>
    );
  }
  if (media.status === 'failed') {
    return (
      <View style={[styles.center, { width, height, gap: 8 }]}>
        <Icon name="alert-circle-outline" size={40} color="#f66" />
        <Text style={styles.white}>Import of {media.originalFilename} failed.</Text>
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
    setNotice('Set as the cover of this day');
  };
  const by = media.addedById ? (byId.get(media.addedById) ?? null) : null;
  const placeBy = media.locationSetById ? byId.get(media.locationSetById) : undefined;

  const saveCaption = () => {
    if (caption !== media.caption) void mediaRepo.setCaption(media.id, caption);
  };
  const remove = async () => {
    if (await confirm('Remove from trip?', `${media.originalFilename} will be hidden from this trip.`, 'Remove', true)) {
      await mediaRepo.softDelete(media.id);
    }
  };

  return (
    <View style={[styles.info, { paddingBottom: bottomInset + 12 }]}>
      <View style={styles.infoRow}>
        <Icon name="time-outline" size={16} color="#ddd" />
        <Text style={styles.infoText}>
          {media.takenAt ? formatMoment(media.takenAt, media.tzOffsetMin) : 'Unknown date'}
          {media.takenAtSource === 'file' ? '  · estimated from file date' : ''}
        </Text>
      </View>
      <Pressable style={styles.infoRow} onPress={() => setPicking(true)} accessibilityRole="button">
        <Icon name="location-outline" size={16} color="#ddd" />
        <Text style={styles.infoText}>
          {media.location ? formatCoord(media.location.lat, media.location.lon) : 'No location'}
          {placeBy ? `  · set by ${placeBy.name}` : ''}
        </Text>
        <Text style={styles.link}>{media.location ? 'Change' : 'Set location'}</Text>
      </Pressable>
      <View style={styles.infoRow}>
        <Icon name="camera-outline" size={16} color="#ddd" />
        <Text style={styles.infoText}>Photo by</Text>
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
          <MemberChip person={by} onPress={members.length ? () => setChoosingBy(true) : undefined} />
        )}
      </View>
      <TextInput
        value={caption}
        onChangeText={setCaption}
        onBlur={saveCaption}
        onSubmitEditing={saveCaption}
        placeholder="Add a caption…"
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
          <Button title="Download" icon="download-outline" small variant="ghost" onPress={() => void download('original')} tint="#ffe3c2" />
        ) : null}
        {isHeic(media) && viewable ? (
          <Button
            title="Download JPEG"
            icon="download-outline"
            small
            variant="ghost"
            onPress={() => void download('jpeg')}
            tint="#ffe3c2"
          />
        ) : null}
        {!isCover && viewable ? (
          <Button
            title="Trip cover"
            icon="star-outline"
            small
            variant="ghost"
            onPress={() => void tripsRepo.update(media.tripId, { coverMediaId: media.id })}
            tint="#ffe3c2"
          />
        ) : null}
        {isCover ? <Text style={styles.dim}>★ Trip cover</Text> : null}
        {viewable && day ? (
          <Button title="Day cover" icon="image-outline" small variant="ghost" onPress={() => void setDayCover()} tint="#ffe3c2" />
        ) : null}
        <View style={{ flex: 1 }} />
        <IconButton
          icon="trash-outline"
          label="Remove from trip"
          onPress={remove}
          color="#ffb4b4"
          background="rgba(255,255,255,0.12)"
          size={18}
        />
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
