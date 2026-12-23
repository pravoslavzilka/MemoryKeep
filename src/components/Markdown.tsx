import { Fragment, type ReactNode } from 'react';
import { Linking, StyleSheet, Text, View } from 'react-native';

import { colors } from '@/theme';

/**
 * Small Markdown renderer for notes and descriptions: headings, paragraphs,
 * bullet/numbered lists, **bold**, *italic*, `code` and [links](https://…).
 */
export function Markdown({ text, numberOfLines }: { text: string; numberOfLines?: number }) {
  if (numberOfLines) {
    return (
      <Text style={styles.p} numberOfLines={numberOfLines}>
        {inline(text.replace(/^#+\s*/gm, '').replace(/\n+/g, ' '))}
      </Text>
    );
  }
  const blocks = text.replace(/\r\n/g, '\n').split(/\n{2,}/);
  return (
    <View style={styles.root}>
      {blocks.map((block, i) => {
        const lines = block.split('\n');
        const heading = /^(#{1,3})\s+(.*)$/.exec(block.trim());
        if (heading && lines.length === 1) {
          const level = heading[1]!.length;
          return (
            <Text key={i} style={[styles.h, level === 1 ? styles.h1 : level === 2 ? styles.h2 : styles.h3]}>
              {inline(heading[2]!)}
            </Text>
          );
        }
        if (lines.every((l) => /^\s*([-*•]|\d+[.)])\s+/.test(l))) {
          return (
            <View key={i} style={styles.list}>
              {lines.map((l, j) => {
                const m = /^\s*([-*•]|\d+[.)])\s+(.*)$/.exec(l)!;
                const bullet = /\d/.test(m[1]!) ? m[1]! : '•';
                return (
                  <View key={j} style={styles.li}>
                    <Text style={styles.bullet}>{bullet}</Text>
                    <Text style={[styles.p, styles.liText]}>{inline(m[2]!)}</Text>
                  </View>
                );
              })}
            </View>
          );
        }
        return (
          <Text key={i} style={styles.p}>
            {lines.map((l, j) => (
              <Fragment key={j}>
                {j > 0 ? '\n' : null}
                {inline(l)}
              </Fragment>
            ))}
          </Text>
        );
      })}
    </View>
  );
}

function inline(text: string): ReactNode[] {
  const out: ReactNode[] = [];
  const re = /(\*\*[^*]+\*\*|\*[^*]+\*|_[^_]+_|`[^`]+`|\[[^\]]+\]\([^)]+\))/g;
  let last = 0;
  let k = 0;
  for (let m = re.exec(text); m; m = re.exec(text)) {
    if (m.index > last) out.push(text.slice(last, m.index));
    const t = m[0];
    if (t.startsWith('**'))
      out.push(
        <Text key={k++} style={styles.b}>
          {t.slice(2, -2)}
        </Text>,
      );
    else if (t.startsWith('`'))
      out.push(
        <Text key={k++} style={styles.code}>
          {t.slice(1, -1)}
        </Text>,
      );
    else if (t.startsWith('[')) {
      const [, label, url] = /^\[([^\]]+)\]\(([^)]+)\)$/.exec(t)!;
      const safe = /^https?:\/\//i.test(url!) ? url! : null;
      out.push(
        <Text key={k++} style={styles.link} onPress={safe ? () => void Linking.openURL(safe) : undefined}>
          {label}
        </Text>,
      );
    } else
      out.push(
        <Text key={k++} style={styles.i}>
          {t.slice(1, -1)}
        </Text>,
      );
    last = m.index + t.length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

const styles = StyleSheet.create({
  root: { gap: 8 },
  p: { fontSize: 15, lineHeight: 22, color: colors.text },
  h: { color: colors.text, fontWeight: '700' },
  h1: { fontSize: 20 },
  h2: { fontSize: 18 },
  h3: { fontSize: 16 },
  b: { fontWeight: '700' },
  i: { fontStyle: 'italic' },
  code: { fontFamily: 'monospace', backgroundColor: '#ecebe7' },
  link: { color: '#1971c2', textDecorationLine: 'underline' },
  list: { gap: 4 },
  li: { flexDirection: 'row', gap: 8 },
  bullet: { width: 18, fontSize: 15, lineHeight: 22, color: colors.muted, textAlign: 'right' },
  liText: { flex: 1 },
});
