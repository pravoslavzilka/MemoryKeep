import { useEffect, type ReactNode } from 'react';
import { Pressable, StyleSheet, View, useWindowDimensions } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import { colors } from '@/theme';

export type SheetSnap = 'peek' | 'half' | 'full';

interface Props {
  /** Fixed header (drag handle area): always visible, drags the sheet. */
  header: ReactNode;
  children: ReactNode;
  snap: SheetSnap;
  onSnapChange: (snap: SheetSnap) => void;
  /** Visible height in 'peek' position (px). */
  peekHeight?: number;
  /** Space kept free on the right (e.g. for a side panel). */
  right?: number;
}

/**
 * A pull-up panel over the map. Its top edge moves (rather than translating the
 * whole panel), so the list inside always fits the visible part and can be scrolled to the end.
 */
export function BottomSheet({ header, children, snap, onSnapChange, peekHeight = 150, right = 0 }: Props) {
  const { height } = useWindowDimensions();
  const tops: Record<SheetSnap, number> = {
    full: Math.round(height * 0.08),
    half: Math.round(height * 0.48),
    peek: Math.max(0, height - peekHeight),
  };
  const top = useSharedValue(tops[snap]);
  const start = useSharedValue(0);

  useEffect(() => {
    top.set(withSpring(tops[snap], { damping: 22, stiffness: 180 }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [snap, height]);

  const order: SheetSnap[] = ['full', 'half', 'peek'];
  const pan = Gesture.Pan()
    .onStart(() => {
      start.set(top.get());
    })
    .onUpdate((e) => {
      top.set(Math.min(tops.peek, Math.max(tops.full, start.get() + e.translationY)));
    })
    .onEnd((e) => {
      // Fling picks the next snap in the fling direction, otherwise the nearest.
      const projected = top.get() + e.velocityY * 0.15;
      let best: SheetSnap = 'half';
      let bestD = Infinity;
      for (const s of order) {
        const d = Math.abs(tops[s] - projected);
        if (d < bestD) {
          bestD = d;
          best = s;
        }
      }
      top.set(withSpring(tops[best], { damping: 22, stiffness: 180 }));
      scheduleOnRN(onSnapChange, best);
    });

  const style = useAnimatedStyle(() => ({ top: top.get() }));
  const cycle = () => onSnapChange(snap === 'peek' ? 'half' : snap === 'half' ? 'full' : 'peek');

  return (
    <Animated.View style={[styles.sheet, { right }, style]}>
      <GestureDetector gesture={pan}>
        <View>
          <Pressable onPress={cycle} accessibilityRole="button" accessibilityLabel="Zmeniť veľkosť panelu" style={styles.handleArea}>
            <View style={styles.handle} />
          </Pressable>
          {header}
        </View>
      </GestureDetector>
      <View style={styles.body}>{children}</View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  sheet: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: colors.bg,
    borderTopLeftRadius: 18,
    borderTopRightRadius: 18,
    shadowColor: '#000',
    shadowOpacity: 0.18,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: -2 },
    elevation: 12,
    overflow: 'hidden',
  },
  handleArea: { alignItems: 'center', paddingTop: 8, paddingBottom: 6 },
  handle: { width: 44, height: 5, borderRadius: 3, backgroundColor: '#cdbda7' },
  body: { flex: 1 },
});
