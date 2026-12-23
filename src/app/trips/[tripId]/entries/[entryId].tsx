import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';

import { LocationPicker } from '@/components/LocationPicker';
import { Markdown } from '@/components/Markdown';
import { MemberPicker } from '@/components/members/Avatar';
import { MediaThumb } from '@/components/MediaThumb';
import { DateField, OffsetField, TimeField } from '@/components/DateField';
import { Button, Chip, Field, Icon, IconButton, Input, SectionTitle, ui } from '@/components/ui';
import { formatCoord, formatDayShort } from '@/domain/format';
import { centroid } from '@/domain/geo';
import { formatOffset, localDay, localTime } from '@/domain/time';
import type { Entry, GeoPoint, Media, Song } from '@/domain/types';
import { useMembers } from '@/hooks/useMembers';
import { useRepoQuery } from '@/hooks/useRepoQuery';
import { confirm } from '@/lib/confirm';
import { getRepos, type SongDraft } from '@/repos';
import { colors } from '@/theme';

/** Local date + time + offset (minutes) → UTC ISO instant. */
function toInstant(date: string, time: string, offsetMin: number): string | null {
  const d = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date.trim());
  const t = /^(\d{1,2}):(\d{2})$/.exec(time.trim() || '12:00');
  if (!d || !t) return null;
  const ms = Date.UTC(Number(d[1]), Number(d[2]) - 1, Number(d[3]), Number(t[1]), Number(t[2])) - offsetMin * 60000;
  return Number.isNaN(ms) ? null : new Date(ms).toISOString();
}

function parseOffset(text: string): number | null {
  const m = /^(?:UTC)?\s*([+-])(\d{1,2}):?(\d{2})?$/i.exec(text.trim());
  if (!m) return null;
  const v = Number(m[2]) * 60 + Number(m[3] ?? 0);
  return m[1] === '-' ? -v : v;
}

export default function EntryEditor() {
  const { tripId, entryId, day } = useLocalSearchParams<{ tripId: string; entryId: string; day?: string }>();
  const isNew = entryId === 'new';
  const { data } = useRepoQuery(
    async ({ entriesRepo, mediaRepo, songsRepo }) => ({
      entry: isNew ? null : await entriesRepo.get(entryId),
      media: (await mediaRepo.listByTrip(tripId)).filter((m) => m.status !== 'failed'),
      songs: isNew ? [] : await songsRepo.listByEntry(entryId),
    }),
    [tripId, entryId],
    // Loaded once: later changes must not reset what is being typed.
    { tripId, topics: [] },
  );

  if (!data) return null;
  if (!isNew && !data.entry) return <Text style={{ padding: 24 }}>This note no longer exists.</Text>;
  return <EntryForm tripId={tripId} entry={data.entry} media={data.media} songs={data.songs} day={day ?? null} />;
}

/** Initial form values: from the entry, or for a new note from the chosen day / now. */
function initialValues(entry: Entry | null, media: Media[], day: string | null) {
  if (entry) {
    return {
      body: entry.body,
      date: entry.happenedAt ? localDay(entry.happenedAt, entry.tzOffsetMin) : '',
      time: entry.happenedAt ? localTime(entry.happenedAt, entry.tzOffsetMin) : '',
      offset: formatOffset(entry.tzOffsetMin ?? -new Date().getTimezoneOffset()),
    };
  }
  // Use the time zone the photos of that day were taken in, if known.
  const sameDay = media.find((m) => m.takenAt && m.tzOffsetMin !== null && (!day || localDay(m.takenAt, m.tzOffsetMin) === day));
  const off = sameDay?.tzOffsetMin ?? -new Date().getTimezoneOffset();
  const now = new Date().toISOString();
  return { body: '', date: day ?? localDay(now, off), time: day ? '12:00' : localTime(now, off), offset: formatOffset(off) };
}

function EntryForm({
  tripId,
  entry,
  media,
  songs: initialSongs,
  day,
}: {
  tripId: string;
  entry: Entry | null;
  media: Media[];
  songs: Song[];
  day: string | null;
}) {
  const isNew = entry === null;
  const entryId = entry?.id ?? 'new';
  const [init] = useState(() => initialValues(entry, media, day));
  const [body, setBody] = useState(init.body);
  const [date, setDate] = useState(init.date);
  const [time, setTime] = useState(init.time);
  const [offset, setOffset] = useState(init.offset);
  const [location, setLocation] = useState<GeoPoint | null>(entry?.location ?? null);
  const [mediaIds, setMediaIds] = useState<string[]>(entry?.mediaIds ?? []);
  const [picking, setPicking] = useState(false);
  const [preview, setPreview] = useState(false);
  const [onlyDay, setOnlyDay] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [songs, setSongs] = useState<SongDraft[]>(() =>
    initialSongs.map((x) => ({ id: x.id, title: x.title, artist: x.artist, url: x.url })),
  );
  const [song, setSong] = useState({ title: '', artist: '', url: '' });
  const { members, meId } = useMembers();
  // New notes are written by "me" unless someone else is chosen.
  const [author, setAuthor] = useState<string | null | undefined>(entry ? entry.authorId : undefined);
  const authorId = author === undefined ? meId : author;

  const tripCenter = useMemo(() => centroid(media.flatMap((m) => (m.location ? [m.location] : []))), [media]);
  const shownMedia = useMemo(
    () => media.filter((m) => !onlyDay || !date || mediaIds.includes(m.id) || (m.takenAt && localDay(m.takenAt, m.tzOffsetMin) === date)),
    [media, onlyDay, date, mediaIds],
  );

  const save = async () => {
    setError(null);
    const off = parseOffset(offset);
    if (date.trim() && off === null) return setError('Time zone must look like +02:00');
    const happenedAt = date.trim() ? toInstant(date, time, off ?? 0) : null;
    if (date.trim() && !happenedAt) return setError('Date must be YYYY-MM-DD and time HH:MM');
    // A song typed but not yet added counts too.
    const allSongs = song.title.trim() ? [...songs, { title: song.title, artist: song.artist, url: song.url || null }] : songs;
    setBusy(true);
    try {
      const { entriesRepo, songsRepo } = getRepos();
      const fields = { body, happenedAt, tzOffsetMin: happenedAt ? off : null, location, mediaIds, authorId };
      const saved = isNew ? await entriesRepo.create({ tripId, ...fields }) : await entriesRepo.update(entryId, fields);
      await songsRepo.replaceForEntry(tripId, saved.id, happenedAt ? date : null, allSongs, authorId);
      router.back();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setBusy(false);
    }
  };

  const remove = async () => {
    if (await confirm('Delete note?', 'This note will be removed from the trip.', 'Delete', true)) {
      await getRepos().entriesRepo.softDelete(entryId);
      router.back();
    }
  };

  const toggleMedia = (id: string) => setMediaIds((ids) => (ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id]));

  return (
    <ScrollView contentContainerStyle={ui.page} keyboardShouldPersistTaps="handled">
      <Stack.Screen options={{ title: isNew ? 'New note' : 'Edit note' }} />

      <SectionTitle right={<Chip label={preview ? 'Edit' : 'Preview'} onPress={() => setPreview((p) => !p)} />}>Note</SectionTitle>
      {preview ? (
        <View style={[ui.card, { minHeight: 120 }]}>
          {body ? <Markdown text={body} /> : <Text style={ui.muted}>Nothing written yet.</Text>}
        </View>
      ) : (
        <Input
          value={body}
          onChangeText={setBody}
          multiline
          placeholder={'Reached the summit at noon…\n\n**Markdown** works: *italic*, # heading, - list'}
          autoFocus={isNew}
        />
      )}

      {members.length ? (
        <Field label="Written by">
          <MemberPicker members={members} value={authorId} onChange={setAuthor} allowNone />
        </Field>
      ) : null}

      <View style={[ui.row, { flexWrap: 'wrap', alignItems: 'flex-start' }]}>
        <View style={{ flex: 1.4, minWidth: 200 }}>
          <Field label="Date">
            <DateField label="Date" value={date} onChange={setDate} clearable />
          </Field>
        </View>
        <View style={{ flex: 1, minWidth: 120 }}>
          <Field label="Time">
            <TimeField label="Time" value={time} onChange={setTime} />
          </Field>
        </View>
        <View style={{ flex: 1, minWidth: 130 }}>
          <Field label="Time zone">
            <OffsetField label="Time zone" value={offset} onChange={setOffset} />
          </Field>
        </View>
      </View>
      <Text style={ui.small}>Local time where it happened. Leave the date empty for an undated note.</Text>

      <Field label="Place">
        <View style={ui.row}>
          <Text style={[{ flex: 1 }, location ? null : ui.muted]}>
            {location ? formatCoord(location.lat, location.lon) : 'No location'}
          </Text>
          <Button title={location ? 'Change' : 'Pick on map'} icon="location-outline" small onPress={() => setPicking(true)} />
        </View>
      </Field>

      <SectionTitle
        right={
          date ? <Chip label={onlyDay ? `Only ${formatDayShort(date)}` : 'Whole trip'} onPress={() => setOnlyDay((v) => !v)} /> : undefined
        }
      >
        {`Attached photos (${mediaIds.length})`}
      </SectionTitle>
      {shownMedia.length === 0 ? (
        <Text style={ui.muted}>{media.length ? 'No photos from this day.' : 'Import photos to attach them.'}</Text>
      ) : (
        <View style={styles.grid}>
          {shownMedia.map((m) => (
            <MediaThumb key={m.id} media={m} size={76} selected={mediaIds.includes(m.id)} onPress={() => toggleMedia(m.id)} />
          ))}
        </View>
      )}

      <SectionTitle icon="musical-notes">{`Songs (${songs.length})`}</SectionTitle>
      <Text style={ui.small}>What you listened to — in the car, at the hut, around the fire.</Text>
      {songs.length ? (
        <View style={[ui.card, { gap: 10 }]}>
          {songs.map((x, i) => (
            <View key={x.id ?? `new-${i}`} style={ui.row}>
              <Icon name="musical-note" size={18} color={colors.accent} />
              <Text style={{ flex: 1, fontSize: 17, color: colors.text }} numberOfLines={1}>
                <Text style={{ fontWeight: '700' }}>{x.title}</Text>
                {x.artist ? <Text style={{ color: colors.muted }}> — {x.artist}</Text> : null}
              </Text>
              {x.url ? <Icon name="link-outline" size={16} color={colors.muted} /> : null}
              <IconButton
                icon="close"
                label={`Remove ${x.title}`}
                onPress={() => setSongs((l) => l.filter((_, j) => j !== i))}
                background={colors.chip}
                size={18}
              />
            </View>
          ))}
        </View>
      ) : null}
      <View style={[ui.row, { flexWrap: 'wrap' }]}>
        <View style={{ flex: 2, minWidth: 160 }}>
          <Input
            value={song.title}
            onChangeText={(title) => setSong((x) => ({ ...x, title }))}
            placeholder="Song title"
            accessibilityLabel="Song title"
          />
        </View>
        <View style={{ flex: 1.5, minWidth: 140 }}>
          <Input
            value={song.artist}
            onChangeText={(artist) => setSong((x) => ({ ...x, artist }))}
            placeholder="Artist"
            accessibilityLabel="Artist"
          />
        </View>
        <View style={{ flex: 2, minWidth: 160 }}>
          <Input
            value={song.url}
            onChangeText={(url) => setSong((x) => ({ ...x, url }))}
            placeholder="Link (optional)"
            autoCapitalize="none"
            accessibilityLabel="Song link"
          />
        </View>
        <Button
          title="Add song"
          icon="add"
          disabled={!song.title.trim()}
          onPress={() => {
            setSongs((l) => [...l, { title: song.title.trim(), artist: song.artist.trim(), url: song.url.trim() || null }]);
            setSong({ title: '', artist: '', url: '' });
          }}
        />
      </View>

      {error ? <Text style={{ color: colors.danger }}>{error}</Text> : null}
      <Button title="Save note" icon="checkmark" variant="primary" onPress={save} busy={busy} />
      {!isNew ? <Button title="Delete note" icon="trash-outline" variant="danger" onPress={remove} /> : null}

      <LocationPicker
        visible={picking}
        initial={location}
        around={tripCenter}
        onCancel={() => setPicking(false)}
        onPick={(p) => {
          setLocation(p);
          setPicking(false);
        }}
      />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 4 },
});
