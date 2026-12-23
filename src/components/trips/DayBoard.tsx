import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { formatDayShort } from '@/domain/format';
import type { DayPost, ISODate, Person, UUID } from '@/domain/types';
import { notify } from '@/lib/confirm';
import { getRepos } from '@/repos';
import { colors, radius } from '@/theme';

import { Avatar, MemberPicker } from '../members/Avatar';
import { Button, Icon, Input } from '../ui';

/** "23 Dec, 14:32" in the viewer's own time zone (when the post was written). */
function postedAt(iso: string): string {
  const d = new Date(iso);
  const day = formatDayShort(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`);
  return `${day}, ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

/** Messages members left for one day of the trip, plus a box to write a new one. */
export function DayBoard({
  tripId,
  day,
  posts,
  members,
  meId,
  byId,
  compact,
}: {
  tripId: UUID;
  day: ISODate;
  posts: DayPost[];
  members: Person[];
  meId: UUID | null;
  byId: Map<UUID, Person>;
  /** Collapsed composer until tapped (inline in the timeline). */
  compact?: boolean;
}) {
  const [text, setText] = useState('');
  const [author, setAuthor] = useState<UUID | null | undefined>(undefined);
  const [open, setOpen] = useState(!compact);
  const [busy, setBusy] = useState(false);
  const authorId = author === undefined ? meId : author;

  const post = async () => {
    if (!text.trim()) return;
    setBusy(true);
    try {
      await getRepos().boardRepo.create({ tripId, day, authorId, body: text });
      setText('');
    } catch (e) {
      notify('Could not post', e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={styles.root}>
      {posts.map((p) => {
        const who = p.authorId ? byId.get(p.authorId) : undefined;
        return (
          <View key={p.id} style={styles.post}>
            <Avatar person={who ?? null} size={26} />
            <View style={styles.bubble}>
              <View style={styles.postHead}>
                <Text style={[styles.author, who?.color ? { color: who.color } : null]}>{who?.name ?? 'Someone'}</Text>
                <Text style={styles.time}>{postedAt(p.createdAt)}</Text>
                <View style={{ flex: 1 }} />
                <Pressable onPress={() => void getRepos().boardRepo.softDelete(p.id)} hitSlop={8} accessibilityLabel="Delete board post">
                  <Icon name="close" size={14} color={colors.muted} />
                </Pressable>
              </View>
              <Text style={styles.body}>{p.body}</Text>
            </View>
          </View>
        );
      })}
      {open ? (
        <View style={styles.composer}>
          {members.length ? <MemberPicker members={members} value={authorId} onChange={setAuthor} /> : null}
          <View style={styles.inputRow}>
            <View style={{ flex: 1 }}>
              <Input
                value={text}
                onChangeText={setText}
                placeholder={`Write something about ${formatDayShort(day)}…`}
                onSubmitEditing={post}
                returnKeyType="send"
                style={styles.input}
                accessibilityLabel="Board message"
              />
            </View>
            <Button title="Post" icon="send" small variant="primary" onPress={post} busy={busy} disabled={!text.trim()} />
          </View>
        </View>
      ) : (
        <Pressable onPress={() => setOpen(true)} style={styles.openComposer} accessibilityRole="button">
          <Icon name="chatbubble-ellipses-outline" size={16} color={colors.accent} />
          <Text style={styles.openText}>{posts.length ? 'Reply on the board' : 'Write on the day board'}</Text>
        </Pressable>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { gap: 8 },
  post: { flexDirection: 'row', gap: 8, alignItems: 'flex-start' },
  bubble: {
    flex: 1,
    backgroundColor: '#fffbea',
    borderRadius: radius.md,
    borderTopLeftRadius: 2,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: '#f1e3a6',
  },
  postHead: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  author: { fontWeight: '700', fontSize: 13, color: colors.text },
  time: { fontSize: 11, color: colors.muted },
  body: { fontSize: 14, color: colors.text, marginTop: 2 },
  composer: { gap: 6 },
  inputRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  input: { paddingVertical: 8, fontSize: 15 },
  openComposer: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 4 },
  openText: { color: colors.accent, fontWeight: '600', fontSize: 13 },
});
