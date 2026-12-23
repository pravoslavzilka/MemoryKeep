import { FlashList, type FlashListRef } from '@shopify/flash-list';
import { router } from 'expo-router';
import { forwardRef, useImperativeHandle, useMemo, useRef } from 'react';
import { Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';

import { formatDayLong, formatMoment, plural } from '@/domain/format';
import { localTime } from '@/domain/time';
import type { TimelineDay } from '@/domain/timeline';
import type { Entry, ISODate, Media, Person, Trip } from '@/domain/types';
import { colors, dayColor, radius } from '@/theme';

import { Markdown } from '../Markdown';
import { MediaThumb } from '../MediaThumb';
import { Button, Chip, Empty, Icon, SectionTitle } from '../ui';
import { ImportBanner } from './ImportBanner';

type Row =
  | { type: 'about'; key: string }
  | { type: 'day'; key: string; day: TimelineDay }
  | { type: 'entry'; key: string; entry: Entry; color: string }
  | { type: 'media'; key: string; media: Media[] }
  | { type: 'empty'; key: string };

export interface TripTimelineHandle {
  scrollToDay(day: ISODate | null): void;
}

interface Props {
  trip: Trip;
  days: TimelineDay[];
  people: Person[];
  focusedDay: ISODate | null;
  onFocusDay: (day: ISODate | null) => void;
  bottomInset: number;
}

const GAP = 4;
const PAD = 12;

export const TripTimeline = forwardRef<TripTimelineHandle, Props>(function TripTimeline(
  { trip, days, people, focusedDay, onFocusDay, bottomInset },
  ref,
) {
  const { width } = useWindowDimensions();
  const listWidth = width;
  const cols = Math.max(3, Math.floor((listWidth - PAD * 2) / 130));
  const tile = Math.floor((listWidth - PAD * 2 - GAP * (cols - 1)) / cols);
  const list = useRef<FlashListRef<Row>>(null);

  const rows = useMemo(() => {
    const out: Row[] = [{ type: 'about', key: 'about' }];
    for (const d of days) {
      const dayKey = d.day ?? 'undated';
      out.push({ type: 'day', key: `day:${dayKey}`, day: d });
      let run: Media[] = [];
      const flush = () => {
        for (let i = 0; i < run.length; i += cols) out.push({ type: 'media', key: `m:${run[i]!.id}`, media: run.slice(i, i + cols) });
        run = [];
      };
      for (const item of d.items) {
        if (item.kind === 'media') run.push(item.media);
        else {
          flush();
          out.push({ type: 'entry', key: `e:${item.entry.id}`, entry: item.entry, color: d.index >= 0 ? dayColor(d.index) : colors.muted });
        }
      }
      flush();
    }
    if (days.length === 0) out.push({ type: 'empty', key: 'empty' });
    return out;
  }, [days, cols]);

  useImperativeHandle(ref, () => ({
    scrollToDay(day) {
      const index = day ? rows.findIndex((r) => r.type === 'day' && r.day.day === day) : 0;
      if (index >= 0) void list.current?.scrollToIndex({ index, animated: true });
    },
  }));

  const openMedia = (m: Media) => router.push({ pathname: '/trips/[tripId]/media/[mediaId]', params: { tripId: trip.id, mediaId: m.id } });
  const newNote = (day?: ISODate | null) =>
    router.push({ pathname: '/trips/[tripId]/entries/[entryId]', params: { tripId: trip.id, entryId: 'new', ...(day ? { day } : {}) } });

  return (
    <FlashList
      ref={list}
      data={rows}
      keyExtractor={(r) => r.key}
      getItemType={(r) => r.type}
      contentContainerStyle={{ paddingHorizontal: PAD, paddingBottom: bottomInset + 32 }}
      renderItem={({ item }) => {
        switch (item.type) {
          case 'about':
            return <About trip={trip} people={people} />;
          case 'empty':
            return (
              <Empty
                icon="images-outline"
                title="Nothing here yet"
                text="Import photos and videos, or write a note about the trip."
                action={
                  <View style={styles.row}>
                    <Button
                      title="Import"
                      icon="cloud-upload-outline"
                      variant="primary"
                      onPress={() => router.push({ pathname: '/trips/[tripId]/import', params: { tripId: trip.id } })}
                    />
                    <Button title="Note" icon="create-outline" onPress={() => newNote()} />
                  </View>
                }
              />
            );
          case 'day': {
            const d = item.day;
            const color = d.index >= 0 ? dayColor(d.index) : colors.muted;
            const focused = d.day !== null && d.day === focusedDay;
            return (
              <Pressable
                onPress={() => d.day && onFocusDay(focused ? null : d.day)}
                style={[styles.dayHeader, focused && { backgroundColor: '#fff' }]}
                accessibilityRole="button"
                accessibilityLabel={d.day ? `Show day ${d.index + 1} on the map` : 'Undated'}
              >
                <View style={[styles.dayBadge, { backgroundColor: color }]}>
                  <Text style={styles.dayBadgeText}>{d.index >= 0 ? d.index + 1 : '?'}</Text>
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.dayTitle}>{d.day ? formatDayLong(d.day) : 'Undated'}</Text>
                  <Text style={styles.dayMeta}>
                    {[d.media.length ? plural(d.media.length, 'item') : null, d.entries.length ? plural(d.entries.length, 'note') : null]
                      .filter(Boolean)
                      .join(' · ')}
                    {focused ? ' · shown on map' : ''}
                  </Text>
                </View>
                {d.day ? (
                  <Pressable onPress={() => newNote(d.day)} hitSlop={8} accessibilityLabel="Add a note to this day" style={styles.addNote}>
                    <Icon name="create-outline" size={18} color={colors.muted} />
                  </Pressable>
                ) : null}
              </Pressable>
            );
          }
          case 'entry':
            return <EntryCard entry={item.entry} color={item.color} tripId={trip.id} />;
          case 'media':
            return (
              <View style={[styles.mediaRow, { gap: GAP }]}>
                {item.media.map((m) => (
                  <MediaThumb key={m.id} media={m} size={tile} onPress={() => openMedia(m)} />
                ))}
              </View>
            );
        }
      }}
    />
  );
});

function About({ trip, people }: { trip: Trip; people: Person[] }) {
  const hasFacts = trip.facts.length > 0;
  return (
    <View style={styles.about}>
      <ImportBanner tripId={trip.id} />
      {trip.description ? <Markdown text={trip.description} /> : null}
      {hasFacts ? (
        <View style={styles.facts}>
          {trip.facts.map((f, i) => (
            <View key={i} style={styles.fact}>
              <Text style={styles.factValue} numberOfLines={2}>
                {f.value}
              </Text>
              <Text style={styles.factLabel} numberOfLines={2}>
                {f.label}
              </Text>
            </View>
          ))}
        </View>
      ) : null}
      {people.length ? (
        <View style={styles.row}>
          <Icon name="people-outline" size={16} color={colors.muted} />
          <View style={[styles.row, { flexWrap: 'wrap', flex: 1 }]}>
            {people.map((p) => (
              <Chip key={p.id} label={p.name} />
            ))}
          </View>
        </View>
      ) : null}
      {!trip.description && !hasFacts && !people.length ? (
        <Pressable onPress={() => router.push({ pathname: '/trips/[tripId]/edit', params: { tripId: trip.id } })}>
          <Text style={styles.addInfo}>+ Add a description, people and interesting facts</Text>
        </Pressable>
      ) : null}
      <SectionTitle>Timeline</SectionTitle>
    </View>
  );
}

function EntryCard({ entry, color, tripId }: { entry: Entry; color: string; tripId: string }) {
  return (
    <Pressable
      onPress={() => router.push({ pathname: '/trips/[tripId]/entries/[entryId]', params: { tripId, entryId: entry.id } })}
      style={[styles.entry, { borderLeftColor: color }]}
    >
      <View style={styles.entryMeta}>
        <Icon name="create-outline" size={14} color={colors.muted} />
        <Text style={styles.entryTime}>{entry.happenedAt ? localTime(entry.happenedAt, entry.tzOffsetMin) : 'Note'}</Text>
        {entry.location ? <Icon name="location-outline" size={14} color={colors.muted} /> : null}
        {entry.mediaIds.length ? <Text style={styles.entryTime}>· {plural(entry.mediaIds.length, 'photo')}</Text> : null}
      </View>
      {entry.body ? <Markdown text={entry.body} /> : <Text style={styles.entryTime}>Empty note</Text>}
      {entry.happenedAt ? <Text style={styles.entryFoot}>{formatMoment(entry.happenedAt, entry.tzOffsetMin)}</Text> : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  about: { gap: 12, paddingBottom: 4 },
  facts: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  fact: {
    backgroundColor: colors.card,
    borderRadius: radius.md,
    paddingHorizontal: 12,
    paddingVertical: 8,
    minWidth: 110,
    maxWidth: 220,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
  },
  factValue: { fontSize: 17, fontWeight: '700', color: colors.text },
  factLabel: { fontSize: 12, color: colors.muted },
  addInfo: { color: colors.accent, fontWeight: '600' },
  dayHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 10,
    paddingHorizontal: 6,
    marginTop: 10,
    marginBottom: 6,
    borderRadius: radius.md,
  },
  dayBadge: { width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  dayBadgeText: { color: '#fff', fontWeight: '800', fontSize: 13 },
  dayTitle: { fontSize: 16, fontWeight: '700', color: colors.text },
  dayMeta: { fontSize: 12, color: colors.muted },
  addNote: { padding: 6 },
  mediaRow: { flexDirection: 'row', marginBottom: GAP },
  entry: { backgroundColor: colors.card, borderRadius: radius.md, padding: 12, gap: 6, marginBottom: 8, borderLeftWidth: 4 },
  entryMeta: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  entryTime: { fontSize: 12, color: colors.muted, fontWeight: '600' },
  entryFoot: { fontSize: 11, color: colors.muted },
});
