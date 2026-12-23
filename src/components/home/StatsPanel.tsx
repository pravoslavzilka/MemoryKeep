import { router } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { HOME_NAME_FROM } from '@/config';
import { formatDayLong, plural, pluralForm } from '@/domain/format';
import type { MemberStat, Overview } from '@/domain/stats';
import type { Person, UUID } from '@/domain/types';
import type { TripSummary } from '@/repos';
import { colors, fonts, radius, shadow } from '@/theme';

import { Avatar } from '../members/Avatar';
import { Icon, SectionTitle, type IconName } from '../ui';

const fmtInt = (n: number) => Math.round(n).toLocaleString('en-US').replace(/,/g, ' ');

/** Totals, member leaderboard and highlights across all trips. */
export function StatsPanel({
  overview,
  summaries,
  byId,
  onOpenTrip,
}: {
  overview: Overview;
  summaries: TripSummary[];
  byId: Map<UUID, Person>;
  onOpenTrip: (id: UUID) => void;
}) {
  const o = overview;
  const tripOf = (id: UUID) => summaries.find((s) => s.trip.id === id)?.trip;
  const title = (id: UUID) => {
    const t = tripOf(id);
    return t ? `${t.icon ? `${t.icon} ` : ''}${t.title}` : '';
  };
  const ranked = o.members.filter((m) => byId.has(m.personId) && m.score > 0);
  const top = ranked[0];
  const maxScore = top?.score ?? 1;

  return (
    <View style={styles.root}>
      <View style={styles.grid}>
        <Big icon="map-outline" value={fmtInt(o.trips)} label={pluralForm(o.trips, ['výlet', 'výlety', 'výletov'])} />
        <Big
          icon="calendar-outline"
          value={fmtInt(o.days)}
          label={pluralForm(o.days, ['deň na cestách', 'dni na cestách', 'dní na cestách'])}
        />
        <Big
          icon="images-outline"
          value={fmtInt(o.photos + o.videos)}
          label={pluralForm(o.photos + o.videos, ['fotka a video', 'fotky a videá', 'fotiek a videí'])}
        />
        <Big icon="trail-sign-outline" value={fmtInt(o.km)} label="km medzi miestami" />
        <Big icon="create-outline" value={fmtInt(o.notes)} label={pluralForm(o.notes, ['poznámka', 'poznámky', 'poznámok'])} />
        <Big icon="musical-notes-outline" value={fmtInt(o.songs)} label={pluralForm(o.songs, ['pieseň', 'piesne', 'piesní'])} />
      </View>

      {top ? (
        <View style={styles.star}>
          <Avatar person={byId.get(top.personId)} size={46} />
          <View style={{ flex: 1 }}>
            <Text style={styles.starLabel}>NAJAKTÍVNEJŠÍ ČLEN</Text>
            <Text style={styles.starName}>{byId.get(top.personId)!.name}</Text>
            <Text style={styles.small}>{memberLine(top)}</Text>
          </View>
          <Text style={styles.trophy}>🏆</Text>
        </View>
      ) : null}

      {ranked.length > 1 ? (
        <View style={styles.card}>
          <SectionTitle>Členovia</SectionTitle>
          {ranked.map((m, i) => (
            <View key={m.personId} style={styles.member}>
              <Text style={styles.rank}>{i + 1}</Text>
              <Avatar person={byId.get(m.personId)} size={26} />
              <View style={{ flex: 1, gap: 3 }}>
                <Text style={styles.memberName}>{byId.get(m.personId)!.name}</Text>
                <View style={styles.barTrack}>
                  <View
                    style={[
                      styles.bar,
                      { width: `${(m.score / maxScore) * 100}%`, backgroundColor: byId.get(m.personId)!.color ?? colors.accent },
                    ]}
                  />
                </View>
                <Text style={styles.small}>{memberLine(m)}</Text>
              </View>
            </View>
          ))}
        </View>
      ) : null}

      <View style={styles.card}>
        <SectionTitle>Zaujímavosti</SectionTitle>
        {o.mostTravelled && byId.has(o.mostTravelled.personId) ? (
          <Highlight
            icon="airplane-outline"
            label="Najviac výletov"
            value={`${byId.get(o.mostTravelled.personId)!.name} · ${plural(o.mostTravelled.trips, 'trip')}`}
            onPress={() => router.push('/members')}
          />
        ) : null}
        {o.longestTrip ? (
          <Highlight
            icon="hourglass-outline"
            label="Najdlhší výlet"
            value={`${title(o.longestTrip.tripId)} · ${plural(o.longestTrip.days, 'day')}`}
            onPress={() => onOpenTrip(o.longestTrip!.tripId)}
          />
        ) : null}
        {o.biggestTrip ? (
          <Highlight
            icon="camera-outline"
            label="Najviac fotiek"
            value={`${title(o.biggestTrip.tripId)} · ${fmtInt(o.biggestTrip.items)}`}
            onPress={() => onOpenTrip(o.biggestTrip!.tripId)}
          />
        ) : null}
        {o.busiestDay ? (
          <Highlight
            icon="flash-outline"
            label="Najrušnejší deň"
            value={`${formatDayLong(o.busiestDay.day)} · ${plural(o.busiestDay.count, 'photo')} · ${title(o.busiestDay.tripId)}`}
            onPress={() =>
              router.push({ pathname: '/trips/[tripId]/days/[day]', params: { tripId: o.busiestDay!.tripId, day: o.busiestDay!.day } })
            }
          />
        ) : null}
        {o.farthestTrip ? (
          <Highlight
            icon="compass-outline"
            label={`Najďalej od ${HOME_NAME_FROM}`}
            value={`${title(o.farthestTrip.tripId)} · ${fmtInt(o.farthestTrip.km)} km`}
            onPress={() => onOpenTrip(o.farthestTrip!.tripId)}
          />
        ) : null}
        {o.topYear ? (
          <Highlight icon="trophy-outline" label="Najrušnejší rok" value={`${o.topYear.year} · ${plural(o.topYear.trips, 'trip')}`} />
        ) : null}
        {o.trips === 0 ? <Text style={styles.small}>Štatistiky sa zobrazia, keď pribudnú výlety.</Text> : null}
      </View>
    </View>
  );
}

function memberLine(m: MemberStat): string {
  return [
    plural(m.trips, 'trip'),
    m.photos + m.videos ? plural(m.photos + m.videos, 'photo') : null,
    m.places ? plural(m.places, 'place') : null,
    m.notes ? plural(m.notes, 'note') : null,
    m.songs ? plural(m.songs, 'song') : null,
  ]
    .filter(Boolean)
    .join(' · ');
}

function Big({ icon, value, label }: { icon: IconName; value: string; label: string }) {
  return (
    <View style={styles.big}>
      <Icon name={icon} size={18} color={colors.accent} />
      <Text style={styles.bigValue}>{value}</Text>
      <Text style={styles.bigLabel}>{label}</Text>
    </View>
  );
}

function Highlight({ icon, label, value, onPress }: { icon: IconName; label: string; value: string; onPress?: () => void }) {
  return (
    <Pressable onPress={onPress} disabled={!onPress} style={styles.highlight} accessibilityRole={onPress ? 'button' : undefined}>
      <Icon name={icon} size={18} color={colors.muted} />
      <View style={{ flex: 1 }}>
        <Text style={styles.hlLabel}>{label}</Text>
        <Text style={styles.hlValue} numberOfLines={2}>
          {value}
        </Text>
      </View>
      {onPress ? <Icon name="chevron-forward" size={16} color={colors.muted} /> : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  root: { gap: 12 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  big: {
    flexGrow: 1,
    flexBasis: 110,
    backgroundColor: colors.card,
    borderRadius: radius.md,
    padding: 12,
    gap: 2,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    ...shadow,
  },
  bigValue: { fontSize: 28, fontWeight: '700', color: colors.text, fontFamily: fonts.serif },
  bigLabel: { fontSize: 14, color: colors.muted },
  star: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 12,
    borderRadius: radius.md,
    backgroundColor: colors.accentSoft,
    borderWidth: 1,
    borderColor: '#f3c9ad',
  },
  starLabel: { fontSize: 13, fontWeight: '800', color: colors.accent, letterSpacing: 0.6 },
  starName: { fontSize: 24, fontWeight: '700', color: colors.text, fontFamily: fonts.serif },
  trophy: { fontSize: 32 },
  card: {
    backgroundColor: colors.card,
    borderRadius: radius.lg,
    padding: 16,
    gap: 12,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    ...shadow,
  },
  member: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  rank: { width: 16, fontWeight: '800', color: colors.muted, textAlign: 'center' },
  memberName: { fontWeight: '700', color: colors.text },
  barTrack: { height: 6, borderRadius: 3, backgroundColor: colors.paper, overflow: 'hidden' },
  bar: { height: 6, borderRadius: 3 },
  small: { fontSize: 14, color: colors.muted },
  highlight: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  hlLabel: { fontSize: 14, color: colors.muted },
  hlValue: { fontSize: 16, fontWeight: '600', color: colors.text },
});
