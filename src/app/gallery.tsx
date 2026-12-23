import { router } from 'expo-router';
import { useMemo } from 'react';
import { ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';

import { GalleryCard } from '@/components/trips/GalleryCard';
import { Button, Empty } from '@/components/ui';
import { plural } from '@/domain/format';
import type { Contribution } from '@/domain/stats';
import type { Person, UUID } from '@/domain/types';
import { useMembers } from '@/hooks/useMembers';
import { useRepoQuery } from '@/hooks/useRepoQuery';
import type { TripSummary } from '@/repos';
import { colors, fonts } from '@/theme';

const PAD = 20;
const GAP = 18;
const MAX = 1400;

/** Every trip as a card with photos, grouped by year (newest first). */
export default function TripsGallery() {
  const { width } = useWindowDimensions();
  const { byId } = useMembers();
  const { data } = useRepoQuery(async ({ tripsRepo, statsRepo }) => {
    const [summaries, contributions] = await Promise.all([tripsRepo.listSummaries(), statsRepo.contributions()]);
    return { summaries, contributions };
  }, []);

  const years = useMemo(() => {
    const groups = new Map<string, TripSummary[]>();
    for (const s of data?.summaries ?? []) {
      const start = s.trip.startDate ?? s.firstTakenAt?.slice(0, 10) ?? null;
      const key = start ? start.slice(0, 4) : 'Bez dátumu';
      groups.set(key, [...(groups.get(key) ?? []), s]);
    }
    return [...groups].sort(([a], [b]) => (a === 'Bez dátumu' ? 1 : b === 'Bez dátumu' ? -1 : b.localeCompare(a)));
  }, [data]);

  const contributionsBy = useMemo(() => {
    const m = new Map<UUID, Contribution[]>();
    for (const c of data?.contributions ?? []) m.set(c.tripId, [...(m.get(c.tripId) ?? []), c]);
    return m;
  }, [data]);

  const inner = Math.min(width, MAX) - PAD * 2;
  const cols = Math.max(1, Math.floor((inner + GAP) / (340 + GAP)));
  const cardWidth = Math.floor((inner - GAP * (cols - 1)) / cols);
  const peopleOf = (s: TripSummary): Person[] => s.personIds.flatMap((id) => byId.get(id) ?? []);

  if (!data) return <View style={styles.root} />;
  return (
    <ScrollView style={styles.root} contentContainerStyle={styles.page}>
      {years.length === 0 ? (
        <Empty
          icon="albums-outline"
          title="Zatiaľ žiadne výlety"
          action={<Button title="Vytvoriť výlet" icon="add" variant="primary" onPress={() => router.push('/trips/new')} />}
        />
      ) : null}
      {years.map(([year, trips]) => (
        <View key={year} style={styles.year}>
          <View style={styles.yearHead}>
            <Text style={styles.yearTitle} accessibilityRole="header">
              {year}
            </Text>
            <Text style={styles.yearCount}>{plural(trips.length, 'trip')}</Text>
            <View style={styles.rule} />
          </View>
          <View style={styles.grid}>
            {trips.map((s) => (
              <GalleryCard
                key={s.trip.id}
                summary={s}
                people={peopleOf(s)}
                contributions={contributionsBy.get(s.trip.id) ?? []}
                byId={byId}
                width={cardWidth}
                onPress={() => router.push({ pathname: '/trips/[tripId]', params: { tripId: s.trip.id } })}
              />
            ))}
          </View>
        </View>
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  page: { padding: PAD, gap: 32, paddingBottom: 60, maxWidth: MAX, width: '100%', alignSelf: 'center' },
  year: { gap: 16 },
  yearHead: { flexDirection: 'row', alignItems: 'baseline', gap: 12 },
  yearTitle: { fontSize: 40, fontWeight: '700', color: colors.text, fontFamily: fonts.serif },
  yearCount: { fontSize: 17, color: colors.muted },
  rule: { flex: 1, height: 1, backgroundColor: colors.border, alignSelf: 'center' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: GAP },
});
