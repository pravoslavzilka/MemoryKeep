import { Stack } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { Avatar } from '@/components/members/Avatar';
import { Button, Chip, Icon, IconButton, Input, SectionTitle, ui } from '@/components/ui';
import { plural } from '@/domain/format';
import { MEMBER_COLORS } from '@/domain/members';
import type { Person } from '@/domain/types';
import { useMembers } from '@/hooks/useMembers';
import { useOwnership } from '@/hooks/useOwnership';
import { useRepoQuery } from '@/hooks/useRepoQuery';
import { confirm, notify } from '@/lib/confirm';
import { getRepos } from '@/repos';
import { colors, radius } from '@/theme';

interface Totals {
  trips: number;
  photos: number;
  notes: number;
  places: number;
  songs: number;
}

export default function MembersScreen() {
  const { members, meId } = useMembers();
  const own = useOwnership();
  const [name, setName] = useState('');
  const [error, setError] = useState<string | null>(null);

  const { data } = useRepoQuery(async ({ statsRepo }) => {
    const [contributions, links] = await Promise.all([statsRepo.contributions(), statsRepo.tripMembers()]);
    return { contributions, links };
  }, []);
  const totals = useMemo(() => {
    const t = new Map<string, Totals>();
    const get = (id: string) => {
      let x = t.get(id);
      if (!x) t.set(id, (x = { trips: 0, photos: 0, notes: 0, places: 0, songs: 0 }));
      return x;
    };
    for (const l of data?.links ?? []) get(l.personId).trips++;
    for (const c of data?.contributions ?? []) {
      const x = get(c.personId);
      x.photos += c.photos + c.videos;
      x.notes += c.notes;
      x.places += c.places;
      x.songs += c.songs;
    }
    return t;
  }, [data]);

  const add = async () => {
    setError(null);
    try {
      const { peopleRepo, settingsRepo } = getRepos();
      const existing = await peopleRepo.findByName(name);
      if (existing) return setError(`${existing.name} už je členom.`);
      const p = await peopleRepo.create(name);
      // The first member added is most likely the person holding the device.
      if (!meId && members.length === 0 && !own.signedIn) await settingsRepo.setCurrentMemberId(p.id);
      setName('');
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };

  return (
    <ScrollView contentContainerStyle={ui.page} keyboardShouldPersistTaps="handled">
      <Stack.Screen options={{ title: 'Členovia' }} />
      <Text style={ui.muted}>
        {own.signedIn
          ? 'Všetci, s ktorými cestujete. Členov s účtom zakladá správca; pri fotkách, poznámkach, miestach a piesňach uvidíte, kto ich pridal.'
          : 'Všetci, s ktorými cestujete. Členov môžete pridať k výletom a pri fotkách, poznámkach, miestach a piesňach uvidíte, kto ich pridal.'}
      </Text>

      {own.isAdmin ? (
        <View style={ui.row}>
          <View style={{ flex: 1 }}>
            <Input value={name} onChangeText={setName} placeholder="Meno, napr. Anna" onSubmitEditing={add} returnKeyType="done" />
          </View>
          <Button title="Pridať člena" icon="person-add-outline" variant="primary" onPress={add} disabled={!name.trim()} />
        </View>
      ) : null}
      {error ? <Text style={{ color: colors.danger }}>{error}</Text> : null}

      <SectionTitle>{plural(members.length, 'member')}</SectionTitle>
      {members.length > 0 && !meId ? (
        <View style={[ui.card, styles.who]}>
          <Text style={styles.whoText}>
            Kto používa toto zariadenie? Ťuknite na „To som ja“ — nové fotky a poznámky sa pridajú pod vaším menom.
          </Text>
        </View>
      ) : null}
      {members.map((p) => (
        <MemberRow key={p.id} person={p} isMe={p.id === meId} totals={totals.get(p.id)} />
      ))}
    </ScrollView>
  );
}

function MemberRow({ person, isMe, totals }: { person: Person; isMe: boolean; totals: Totals | undefined }) {
  const own = useOwnership();
  const account = own.isAccount(person.id);
  // Signed in: account names come from the server; only the admin edits names typed in before sign-in.
  const mayEdit = !own.signedIn || (own.isAdmin && !account);
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(person.name);
  const { peopleRepo, settingsRepo } = getRepos();

  const save = async () => {
    try {
      if (name.trim() !== person.name) await peopleRepo.rename(person.id, name);
      setEditing(false);
    } catch (e) {
      notify('Premenovanie sa nepodarilo', e instanceof Error ? e.message : String(e));
    }
  };
  const remove = async () => {
    if (
      await confirm(
        `Odstrániť člena ${person.name}?`,
        'Odstráni sa zo všetkých výletov. Fotky a poznámky, ktoré pridal(a), zostanú.',
        'Odstrániť',
        true,
      )
    ) {
      await peopleRepo.softDelete(person.id);
    }
  };

  const t = totals;
  const summary = t
    ? [
        plural(t.trips, 'trip'),
        t.photos ? plural(t.photos, 'photo') : null,
        t.places ? plural(t.places, 'place') : null,
        t.notes ? plural(t.notes, 'note') : null,
        t.songs ? plural(t.songs, 'song') : null,
      ]
        .filter(Boolean)
        .join(' · ')
    : 'Zatiaľ žiadne výlety';

  return (
    <View style={[ui.card, styles.row]}>
      <View style={styles.main}>
        <Avatar person={person} size={40} />
        <View style={{ flex: 1, gap: 2 }}>
          {editing ? (
            <Input value={name} onChangeText={setName} onSubmitEditing={save} autoFocus />
          ) : (
            <Text style={styles.name}>
              {person.name}
              {isMe ? <Text style={styles.me}>{own.signedIn ? ' · vy' : ' · vy na tomto zariadení'}</Text> : null}
            </Text>
          )}
          <Text style={ui.small}>{summary}</Text>
        </View>
        {editing ? (
          <Button title="Uložiť" small variant="primary" onPress={save} />
        ) : mayEdit ? (
          <IconButton icon="pencil-outline" label={`Upraviť: ${person.name}`} onPress={() => setEditing(true)} size={18} />
        ) : account ? (
          <Icon name="shield-checkmark-outline" size={18} color={colors.muted} />
        ) : null}
      </View>
      {editing ? (
        <View style={styles.colors}>
          {MEMBER_COLORS.map((c) => (
            <Pressable
              key={c}
              onPress={() => void peopleRepo.setColor(person.id, c)}
              accessibilityRole="button"
              accessibilityLabel={`Farba ${c}`}
              style={[styles.swatch, { backgroundColor: c }, person.color === c && styles.swatchOn]}
            />
          ))}
        </View>
      ) : null}
      <View style={ui.row}>
        {own.signedIn ? null : (
          <Chip
            label={isMe ? '✓ To som ja' : 'To som ja'}
            active={isMe}
            onPress={() => void settingsRepo.setCurrentMemberId(isMe ? null : person.id)}
          />
        )}
        <View style={{ flex: 1 }} />
        {editing ? <Button title="Odstrániť člena" icon="trash-outline" small variant="danger" onPress={remove} /> : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  who: { backgroundColor: colors.accentSoft, borderColor: '#f3c9ad' },
  whoText: { color: colors.text },
  row: { gap: 10 },
  main: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  name: { fontSize: 19, fontWeight: '700', color: colors.text },
  me: { fontSize: 15, fontWeight: '600', color: colors.accent },
  colors: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  swatch: { width: 28, height: 28, borderRadius: radius.lg, borderWidth: 3, borderColor: 'transparent' },
  swatchOn: { borderColor: colors.text },
});
