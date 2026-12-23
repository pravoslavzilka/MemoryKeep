import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';

import { LocationPicker } from '@/components/LocationPicker';
import { Markdown } from '@/components/Markdown';
import { MemberPicker } from '@/components/members/Avatar';
import { MediaThumb } from '@/components/MediaThumb';
import { Button, Chip, Field, Input, SectionTitle, ui } from '@/components/ui';
import { formatCoord, formatDayShort } from '@/domain/format';
import { centroid } from '@/domain/geo';
import { formatOffset, localDay, localTime } from '@/domain/time';
import type { Entry, GeoPoint, Media } from '@/domain/types';
import { useMembers } from '@/hooks/useMembers';
import { useRepoQuery } from '@/hooks/useRepoQuery';
import { confirm } from '@/lib/confirm';
import { getRepos } from '@/repos';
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
    async ({ entriesRepo, mediaRepo }) => ({
      entry: isNew ? null : await entriesRepo.get(entryId),
      media: (await mediaRepo.listByTrip(tripId)).filter((m) => m.status !== 'failed'),
    }),
    [tripId, entryId],
    { tripId, topics: ['media'] },
  );

  if (!data) return null;
  if (!isNew && !data.entry) return <Text style={{ padding: 24 }}>This note no longer exists.</Text>;
  return <EntryForm tripId={tripId} entry={data.entry} media={data.media} day={day ?? null} />;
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

function EntryForm({ tripId, entry, media, day }: { tripId: string; entry: Entry | null; media: Media[]; day: string | null }) {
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
    setBusy(true);
    try {
      const { entriesRepo } = getRepos();
      const fields = { body, happenedAt, tzOffsetMin: happenedAt ? off : null, location, mediaIds, authorId };
      if (isNew) await entriesRepo.create({ tripId, ...fields });
      else await entriesRepo.update(entryId, fields);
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

      <View style={ui.row}>
        <View style={{ flex: 1.4 }}>
          <Field label="Date">
            <Input value={date} onChangeText={setDate} placeholder="2026-07-14" autoCapitalize="none" />
          </Field>
        </View>
        <View style={{ flex: 1 }}>
          <Field label="Time">
            <Input value={time} onChangeText={setTime} placeholder="12:00" autoCapitalize="none" />
          </Field>
        </View>
        <View style={{ flex: 1 }}>
          <Field label="UTC offset">
            <Input value={offset} onChangeText={setOffset} placeholder="+02:00" autoCapitalize="none" />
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
