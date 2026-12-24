import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';

import { LocationPicker } from '@/components/LocationPicker';
import { Markdown } from '@/components/Markdown';
import { MemberChip, MemberPicker } from '@/components/members/Avatar';
import { MediaThumb } from '@/components/MediaThumb';
import { DateField, OffsetField, TimeField } from '@/components/DateField';
import { Button, Chip, Field, Icon, IconButton, Input, SectionTitle, ui } from '@/components/ui';
import { formatCoord, formatDayShort } from '@/domain/format';
import { centroid } from '@/domain/geo';
import { formatOffset, localDay, localTime } from '@/domain/time';
import type { Entry, GeoPoint, Media, Song } from '@/domain/types';
import { useMembers } from '@/hooks/useMembers';
import { useOwnership } from '@/hooks/useOwnership';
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
  const own = useOwnership();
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
  if (!isNew && !data.entry) return <Text style={{ padding: 24 }}>Táto poznámka už neexistuje.</Text>;
  if (data.entry && !own.canChange(data.entry.authorId)) {
    return <Text style={{ padding: 24 }}>Túto poznámku môže upraviť len ten, kto ju napísal.</Text>;
  }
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
  const { members, meId, byId } = useMembers();
  const { signedIn } = useOwnership();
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
    if (date.trim() && off === null) return setError('Časové pásmo musí vyzerať ako +02:00');
    const happenedAt = date.trim() ? toInstant(date, time, off ?? 0) : null;
    if (date.trim() && !happenedAt) return setError('Dátum musí byť RRRR-MM-DD a čas HH:MM');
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
    if (await confirm('Vymazať poznámku?', 'Poznámka sa z výletu odstráni.', 'Vymazať', true)) {
      await getRepos().entriesRepo.softDelete(entryId);
      router.back();
    }
  };

  const toggleMedia = (id: string) => setMediaIds((ids) => (ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id]));

  return (
    <ScrollView contentContainerStyle={ui.page} keyboardShouldPersistTaps="handled">
      <Stack.Screen options={{ title: isNew ? 'Nová poznámka' : 'Upraviť poznámku' }} />

      <SectionTitle right={<Chip label={preview ? 'Upraviť' : 'Náhľad'} onPress={() => setPreview((p) => !p)} />}>Poznámka</SectionTitle>
      {preview ? (
        <View style={[ui.card, { minHeight: 120 }]}>
          {body ? <Markdown text={body} /> : <Text style={ui.muted}>Zatiaľ nič nie je napísané.</Text>}
        </View>
      ) : (
        <Input
          value={body}
          onChangeText={setBody}
          multiline
          placeholder={'Na vrchol sme dorazili napoludnie…\n\nFunguje **Markdown**: *kurzíva*, # nadpis, - zoznam'}
          autoFocus={isNew}
        />
      )}

      {signedIn ? (
        // Signed in: the note is yours, and stays yours.
        <Field label="Napísal(a)">
          <MemberChip person={(entry?.authorId ? byId.get(entry.authorId) : meId ? byId.get(meId) : null) ?? null} />
        </Field>
      ) : members.length ? (
        <Field label="Napísal(a)">
          <MemberPicker members={members} value={authorId} onChange={setAuthor} allowNone />
        </Field>
      ) : null}

      <View style={[ui.row, { flexWrap: 'wrap', alignItems: 'flex-start' }]}>
        <View style={{ flex: 1.4, minWidth: 200 }}>
          <Field label="Dátum">
            <DateField label="Dátum" value={date} onChange={setDate} clearable />
          </Field>
        </View>
        <View style={{ flex: 1, minWidth: 120 }}>
          <Field label="Čas">
            <TimeField label="Čas" value={time} onChange={setTime} />
          </Field>
        </View>
        <View style={{ flex: 1, minWidth: 130 }}>
          <Field label="Časové pásmo">
            <OffsetField label="Časové pásmo" value={offset} onChange={setOffset} />
          </Field>
        </View>
      </View>
      <Text style={ui.small}>Miestny čas, kde sa to stalo. Ak nechcete poznámku datovať, nechajte dátum prázdny.</Text>

      <Field label="Miesto">
        <View style={ui.row}>
          <Text style={[{ flex: 1 }, location ? null : ui.muted]}>{location ? formatCoord(location.lat, location.lon) : 'Bez miesta'}</Text>
          <Button title={location ? 'Zmeniť' : 'Vybrať na mape'} icon="location-outline" small onPress={() => setPicking(true)} />
        </View>
      </Field>

      <SectionTitle
        right={
          date ? <Chip label={onlyDay ? `Len ${formatDayShort(date)}` : 'Celý výlet'} onPress={() => setOnlyDay((v) => !v)} /> : undefined
        }
      >
        {`Priložené fotky (${mediaIds.length})`}
      </SectionTitle>
      {shownMedia.length === 0 ? (
        <Text style={ui.muted}>
          {media.length ? 'Z tohto dňa nie sú žiadne fotky.' : 'Najprv importujte fotky, potom ich môžete priložiť.'}
        </Text>
      ) : (
        <View style={styles.grid}>
          {shownMedia.map((m) => (
            <MediaThumb key={m.id} media={m} size={76} selected={mediaIds.includes(m.id)} onPress={() => toggleMedia(m.id)} />
          ))}
        </View>
      )}

      <SectionTitle icon="musical-notes">{`Piesne (${songs.length})`}</SectionTitle>
      <Text style={ui.small}>Čo ste počúvali — v aute, na chate, pri ohni.</Text>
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
                label={`Odstrániť ${x.title}`}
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
            placeholder="Názov piesne"
            accessibilityLabel="Názov piesne"
          />
        </View>
        <View style={{ flex: 1.5, minWidth: 140 }}>
          <Input
            value={song.artist}
            onChangeText={(artist) => setSong((x) => ({ ...x, artist }))}
            placeholder="Interpret"
            accessibilityLabel="Interpret"
          />
        </View>
        <View style={{ flex: 2, minWidth: 160 }}>
          <Input
            value={song.url}
            onChangeText={(url) => setSong((x) => ({ ...x, url }))}
            placeholder="Odkaz (nepovinné)"
            autoCapitalize="none"
            accessibilityLabel="Odkaz na pieseň"
          />
        </View>
        <Button
          title="Pridať pieseň"
          icon="add"
          disabled={!song.title.trim()}
          onPress={() => {
            setSongs((l) => [...l, { title: song.title.trim(), artist: song.artist.trim(), url: song.url.trim() || null }]);
            setSong({ title: '', artist: '', url: '' });
          }}
        />
      </View>

      {error ? <Text style={{ color: colors.danger }}>{error}</Text> : null}
      <Button title="Uložiť poznámku" icon="checkmark" variant="primary" onPress={save} busy={busy} />
      {!isNew ? <Button title="Vymazať poznámku" icon="trash-outline" variant="danger" onPress={remove} /> : null}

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
