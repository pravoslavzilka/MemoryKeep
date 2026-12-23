import { Stack } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { Avatar } from '@/components/members/Avatar';
import { Button, Chip, IconButton, Input, SectionTitle, ui } from '@/components/ui';
import { plural } from '@/domain/format';
import { MEMBER_COLORS } from '@/domain/members';
import type { Person } from '@/domain/types';
import { useMembers } from '@/hooks/useMembers';
import { useRepoQuery } from '@/hooks/useRepoQuery';
import { confirm, notify } from '@/lib/confirm';
import { getRepos } from '@/repos';
import { colors, radius } from '@/theme';

interface Totals {
  trips: number;
  photos: number;
  notes: number;
  places: number;
  posts: number;
}

export default function MembersScreen() {
  const { members, meId } = useMembers();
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
      if (!x) t.set(id, (x = { trips: 0, photos: 0, notes: 0, places: 0, posts: 0 }));
      return x;
    };
    for (const l of data?.links ?? []) get(l.personId).trips++;
    for (const c of data?.contributions ?? []) {
      const x = get(c.personId);
      x.photos += c.photos + c.videos;
      x.notes += c.notes;
      x.places += c.places;
      x.posts += c.posts;
    }
    return t;
  }, [data]);

  const add = async () => {
    setError(null);
    try {
      const { peopleRepo, settingsRepo } = getRepos();
      const existing = await peopleRepo.findByName(name);
      if (existing) return setError(`${existing.name} is already a member.`);
      const p = await peopleRepo.create(name);
      // The first member added is most likely the person holding the device.
      if (!meId && members.length === 0) await settingsRepo.setCurrentMemberId(p.id);
      setName('');
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };

  return (
    <ScrollView contentContainerStyle={ui.page} keyboardShouldPersistTaps="handled">
      <Stack.Screen options={{ title: 'Members' }} />
      <Text style={ui.muted}>
        Everyone who travels with you. Members can be added to trips, and photos, notes, places and board posts show who added them.
      </Text>

      <View style={ui.row}>
        <View style={{ flex: 1 }}>
          <Input value={name} onChangeText={setName} placeholder="Name, e.g. Anna" onSubmitEditing={add} returnKeyType="done" />
        </View>
        <Button title="Add member" icon="person-add-outline" variant="primary" onPress={add} disabled={!name.trim()} />
      </View>
      {error ? <Text style={{ color: colors.danger }}>{error}</Text> : null}

      <SectionTitle>{plural(members.length, 'member')}</SectionTitle>
      {members.length > 0 && !meId ? (
        <View style={[ui.card, styles.who]}>
          <Text style={styles.whoText}>Who is using this device? Tap “This is me” — new photos and notes will be added as you.</Text>
        </View>
      ) : null}
      {members.map((p) => (
        <MemberRow key={p.id} person={p} isMe={p.id === meId} totals={totals.get(p.id)} />
      ))}
    </ScrollView>
  );
}

function MemberRow({ person, isMe, totals }: { person: Person; isMe: boolean; totals: Totals | undefined }) {
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(person.name);
  const { peopleRepo, settingsRepo } = getRepos();

  const save = async () => {
    try {
      if (name.trim() !== person.name) await peopleRepo.rename(person.id, name);
      setEditing(false);
    } catch (e) {
      notify('Could not rename', e instanceof Error ? e.message : String(e));
    }
  };
  const remove = async () => {
    if (await confirm(`Remove ${person.name}?`, 'They are removed from all trips. Photos and notes they added stay.', 'Remove', true)) {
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
        t.posts ? plural(t.posts, 'board post') : null,
      ]
        .filter(Boolean)
        .join(' · ')
    : 'No trips yet';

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
              {isMe ? <Text style={styles.me}> · you on this device</Text> : null}
            </Text>
          )}
          <Text style={ui.small}>{summary}</Text>
        </View>
        {editing ? (
          <Button title="Save" small variant="primary" onPress={save} />
        ) : (
          <IconButton icon="pencil-outline" label={`Edit ${person.name}`} onPress={() => setEditing(true)} size={18} />
        )}
      </View>
      {editing ? (
        <View style={styles.colors}>
          {MEMBER_COLORS.map((c) => (
            <Pressable
              key={c}
              onPress={() => void peopleRepo.setColor(person.id, c)}
              accessibilityRole="button"
              accessibilityLabel={`Colour ${c}`}
              style={[styles.swatch, { backgroundColor: c }, person.color === c && styles.swatchOn]}
            />
          ))}
        </View>
      ) : null}
      <View style={ui.row}>
        <Chip
          label={isMe ? '✓ This is me' : 'This is me'}
          active={isMe}
          onPress={() => void settingsRepo.setCurrentMemberId(isMe ? null : person.id)}
        />
        <View style={{ flex: 1 }} />
        {editing ? <Button title="Remove member" icon="trash-outline" small variant="danger" onPress={remove} /> : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  who: { backgroundColor: '#fff4e6', borderColor: '#ffd8a8' },
  whoText: { color: colors.text },
  row: { gap: 10 },
  main: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  name: { fontSize: 17, fontWeight: '700', color: colors.text },
  me: { fontSize: 13, fontWeight: '600', color: colors.accent },
  colors: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  swatch: { width: 28, height: 28, borderRadius: radius.lg, borderWidth: 3, borderColor: 'transparent' },
  swatchOn: { borderColor: colors.text },
});
