import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { formatDateRange, plural } from '@/domain/format';
import type { Contribution } from '@/domain/stats';
import type { Person, Song, Trip, UUID } from '@/domain/types';
import { colors, fonts, radius, shadow } from '@/theme';

import { Markdown } from '../Markdown';
import { MediaTile } from '../MediaTile';
import { Avatar, MemberChip } from '../members/Avatar';
import { Button, Chip, Icon } from '../ui';
import { ImportBanner } from './ImportBanner';
import { SongList } from './SongList';

const MAX_FACES = 6;

/** The top of a trip: cover, title, dates, place, who was there, description, facts, soundtrack. */
export function TripOverview({
  trip,
  coverId,
  dateRange,
  dayCount,
  mediaCount,
  shownCount,
  noteCount,
  people,
  contributions,
  songs,
  byId,
  filterMembers,
  byPerson,
  onByPerson,
  showCover = true,
}: {
  trip: Trip;
  coverId: UUID | null;
  /** Dates to show when the trip has none set (from its photos). */
  dateRange: { start: string | null; end: string | null };
  dayCount: number;
  mediaCount: number;
  /** Photos/videos left after the member filter. */
  shownCount: number;
  noteCount: number;
  people: Person[];
  contributions: Contribution[];
  songs: Song[];
  byId: Map<UUID, Person>;
  filterMembers: Person[];
  byPerson: UUID | null;
  onByPerson: (id: UUID | null) => void;
  showCover?: boolean;
}) {
  const dates = formatDateRange(trip.startDate ?? dateRange.start, trip.endDate ?? dateRange.end);
  const contributors = contributions
    .filter((c) => byId.has(c.personId))
    .sort((a, b) => b.photos + b.videos + b.notes + b.places + b.songs - (a.photos + a.videos + a.notes + a.places + a.songs));
  const tripId = trip.id;
  const [open, setOpen] = useState<'people' | 'songs' | null>(null);
  // Everyone who was there, then anyone else who added something.
  const faces = [...people, ...contributors.flatMap((c) => (people.some((p) => p.id === c.personId) ? [] : [byId.get(c.personId)!]))];

  return (
    <View style={styles.root}>
      {showCover ? (
        <View style={styles.coverWrap}>
          {coverId ? (
            <MediaTile mediaId={coverId} big style={styles.cover} label="Titulná fotka výletu" />
          ) : (
            <View style={[styles.cover, styles.noCover]}>
              <Text style={styles.noCoverIcon}>{trip.icon ?? '🗺️'}</Text>
            </View>
          )}
          {trip.icon && coverId ? (
            <View style={styles.iconBadge}>
              <Text style={styles.iconText}>{trip.icon}</Text>
            </View>
          ) : null}
        </View>
      ) : null}

      <View style={{ gap: 6 }}>
        <Text style={styles.title} accessibilityRole="header">
          {trip.icon && !showCover ? `${trip.icon} ` : ''}
          {trip.title}
        </Text>
        {trip.place ? (
          <View style={styles.line}>
            <Icon name="location" size={17} color={colors.accent} />
            <Text style={styles.place}>{trip.place}</Text>
          </View>
        ) : null}
        <View style={styles.line}>
          <Icon name="calendar-outline" size={17} color={colors.muted} />
          <Text style={styles.meta}>
            {[
              dates || 'Zatiaľ bez dátumov',
              dayCount ? plural(dayCount, 'day') : null,
              byPerson ? `${shownCount} z ${mediaCount} fotiek a videí` : plural(mediaCount, 'media'),
              noteCount ? plural(noteCount, 'note') : null,
            ]
              .filter(Boolean)
              .join(' · ')}
          </Text>
        </View>
      </View>

      <View style={styles.actions}>
        <Button
          title="Importovať"
          icon="cloud-upload-outline"
          small
          variant="primary"
          onPress={() => router.push({ pathname: '/trips/[tripId]/import', params: { tripId } })}
        />
        <Button
          title="Poznámka"
          icon="create-outline"
          small
          onPress={() => router.push({ pathname: '/trips/[tripId]/entries/[entryId]', params: { tripId, entryId: 'new' } })}
        />
        <Button
          title="Upraviť výlet"
          icon="settings-outline"
          small
          onPress={() => router.push({ pathname: '/trips/[tripId]/edit', params: { tripId } })}
        />
      </View>

      <ImportBanner tripId={tripId} />

      {trip.description ? (
        <View style={styles.paper}>
          <Markdown text={trip.description} />
        </View>
      ) : null}

      {trip.facts.length ? (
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

      {/* Who and what music, folded: a row of faces and a song count; tap to see more. */}
      {faces.length || songs.length ? (
        <View style={styles.pills}>
          {faces.length ? (
            <Pressable
              onPress={() => setOpen(open === 'people' ? null : 'people')}
              style={[styles.pill, open === 'people' && styles.pillOpen]}
              accessibilityRole="button"
              accessibilityState={{ expanded: open === 'people' }}
              accessibilityLabel={`Kto tam bol a kto čo pridal: ${faces.map((p) => p.name).join(', ')}`}
            >
              <View style={styles.faces}>
                {faces.slice(0, MAX_FACES).map((p, i) => (
                  <View key={p.id} style={[styles.face, i > 0 && { marginLeft: -10 }, { zIndex: MAX_FACES - i }]}>
                    <Avatar person={p} size={32} />
                  </View>
                ))}
                {faces.length > MAX_FACES ? (
                  <View style={[styles.face, styles.more, { marginLeft: -10 }]}>
                    <Text style={styles.moreText}>+{faces.length - MAX_FACES}</Text>
                  </View>
                ) : null}
              </View>
              <Icon name={open === 'people' ? 'chevron-up' : 'chevron-down'} size={16} color={colors.muted} />
            </Pressable>
          ) : null}
          {songs.length ? (
            <Pressable
              onPress={() => setOpen(open === 'songs' ? null : 'songs')}
              style={[styles.pill, styles.songPill, open === 'songs' && styles.pillOpen]}
              accessibilityRole="button"
              accessibilityState={{ expanded: open === 'songs' }}
              accessibilityLabel={`Čo sme počúvali: ${plural(songs.length, 'song')}`}
            >
              <Icon name="musical-notes" size={17} color={colors.accent} />
              <Text style={styles.pillText}>{plural(songs.length, 'song')}</Text>
              <Icon name={open === 'songs' ? 'chevron-up' : 'chevron-down'} size={16} color={colors.muted} />
            </Pressable>
          ) : null}
        </View>
      ) : null}

      {open === 'people' && faces.length ? (
        <View style={styles.paper}>
          {people.length ? (
            <View style={{ gap: 8 }}>
              <Text style={styles.boxTitle}>Kto tam bol</Text>
              <View style={styles.wrap}>
                {people.map((p) => (
                  <View key={p.id} style={styles.person}>
                    <Avatar person={p} size={28} />
                    <Text style={styles.personName}>{p.name}</Text>
                  </View>
                ))}
              </View>
            </View>
          ) : null}
          {contributors.length ? (
            <View style={{ gap: 8 }}>
              <Text style={styles.boxTitle}>Kto čo pridal</Text>
              {contributors.map((c) => (
                <View key={c.personId} style={styles.line}>
                  <Avatar person={byId.get(c.personId)} size={24} />
                  <Text style={styles.contribution}>
                    <Text style={styles.personName}>{byId.get(c.personId)!.name}</Text>
                    {'  '}
                    {[
                      c.photos ? plural(c.photos, 'photo') : null,
                      c.videos ? plural(c.videos, 'video') : null,
                      c.places ? plural(c.places, 'place') : null,
                      c.notes ? plural(c.notes, 'note') : null,
                      c.songs ? plural(c.songs, 'song') : null,
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </Text>
                </View>
              ))}
            </View>
          ) : null}
        </View>
      ) : null}

      {open === 'songs' && songs.length ? (
        <View style={styles.paper}>
          <Text style={styles.boxTitle}>Čo sme počúvali</Text>
          <SongList songs={songs} byId={byId} showDay />
        </View>
      ) : null}

      {!trip.description && !trip.facts.length && !people.length && !trip.place ? (
        <Chip
          label="+ Pridať miesto, popis, ľudí a údaje"
          onPress={() => router.push({ pathname: '/trips/[tripId]/edit', params: { tripId } })}
        />
      ) : null}

      {filterMembers.length > 0 ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filters}>
          <Text style={styles.filterLabel}>Fotky od</Text>
          <Chip label="Všetci" active={byPerson === null} onPress={() => onByPerson(null)} />
          {filterMembers.map((p) => (
            <MemberChip key={p.id} person={p} active={byPerson === p.id} onPress={() => onByPerson(byPerson === p.id ? null : p.id)} />
          ))}
        </ScrollView>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { gap: 16 },
  coverWrap: { borderRadius: radius.lg, overflow: 'hidden', ...shadow },
  cover: { height: 220, borderRadius: radius.lg },
  noCover: { backgroundColor: colors.paper, alignItems: 'center', justifyContent: 'center' },
  noCoverIcon: { fontSize: 64 },
  iconBadge: {
    position: 'absolute',
    left: 12,
    bottom: 12,
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: colors.card,
    alignItems: 'center',
    justifyContent: 'center',
    ...shadow,
  },
  iconText: { fontSize: 28 },
  title: { fontSize: 32, fontWeight: '700', color: colors.text, fontFamily: fonts.serif, lineHeight: 38 },
  line: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  place: { fontSize: 18, color: colors.accent, fontWeight: '600', flexShrink: 1 },
  meta: { fontSize: 16, color: colors.muted, flexShrink: 1 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  paper: {
    backgroundColor: colors.card,
    borderRadius: radius.lg,
    padding: 16,
    gap: 14,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    ...shadow,
  },
  facts: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  fact: {
    backgroundColor: colors.card,
    borderRadius: radius.md,
    paddingHorizontal: 14,
    paddingVertical: 10,
    minWidth: 120,
    maxWidth: 240,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    ...shadow,
  },
  factValue: { fontSize: 22, fontWeight: '700', color: colors.text, fontFamily: fonts.serif },
  factLabel: { fontSize: 14, color: colors.muted },
  boxTitle: { fontSize: 17, fontWeight: '700', color: colors.text, fontFamily: fonts.serif },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  person: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  personName: { fontWeight: '700', color: colors.text, fontSize: 16 },
  contribution: { fontSize: 15, color: colors.muted, flex: 1 },
  filters: { gap: 8, alignItems: 'center' },
  pills: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 10 },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingLeft: 4,
    paddingRight: 10,
    paddingVertical: 4,
    borderRadius: 22,
    backgroundColor: colors.card,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
  },
  pillOpen: { borderColor: colors.accent, backgroundColor: colors.accentSoft },
  songPill: { paddingLeft: 12, paddingVertical: 9 },
  pillText: { fontSize: 15, fontWeight: '700', color: colors.text },
  faces: { flexDirection: 'row', alignItems: 'center' },
  face: { borderRadius: 18, borderWidth: 2, borderColor: colors.card },
  more: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.chip },
  moreText: { fontSize: 13, fontWeight: '700', color: colors.text },
  filterLabel: { fontSize: 15, fontWeight: '700', color: colors.muted, marginRight: 2 },
});
