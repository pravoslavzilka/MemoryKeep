import type { ReactNode } from 'react';
import { Platform, StyleSheet, View, useWindowDimensions } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';

import { useUi } from '@/state/uiStore';
import { colors } from '@/theme';

interface Props {
  /** Name the chosen width is remembered under. */
  name: string;
  /** The resizable panel. */
  panel: ReactNode;
  /** Everything else (e.g. the map). */
  children: ReactNode;
  /** Panel width as a share of the window at first (0–1). */
  initialShare?: number;
  minWidth?: number;
  /** Space always left for `children`. */
  minRest?: number;
  side?: 'left' | 'right';
}

/** A side panel next to the main content, with a divider you drag to resize it. */
export function SplitView({ name, panel, children, initialShare = 0.42, minWidth = 340, minRest = 280, side = 'left' }: Props) {
  const { width: windowWidth } = useWindowDimensions();
  const stored = useUi((s) => s.panelWidths[name]);
  const setWidth = useUi((s) => s.setPanelWidth);
  const max = Math.max(minWidth, windowWidth - minRest);
  const width = Math.round(Math.min(max, Math.max(minWidth, stored ?? windowWidth * initialShare)));
  const pan = Gesture.Pan()
    .runOnJS(true)
    .onChange((e) => {
      // Read the live width from the store: this callback outlives the render it was made in.
      const current = useUi.getState().panelWidths[name] ?? width;
      const next = current + (side === 'left' ? e.changeX : -e.changeX);
      setWidth(name, Math.min(max, Math.max(minWidth, next)));
    });

  const divider = (
    <GestureDetector gesture={pan}>
      <View
        style={[styles.divider, Platform.OS === 'web' ? ({ cursor: 'col-resize' } as object) : null]}
        accessibilityRole="adjustable"
        accessibilityLabel="Zmeniť veľkosť panelu"
      >
        <View style={styles.grip} />
      </View>
    </GestureDetector>
  );

  return (
    <View style={styles.root}>
      {side === 'left' ? (
        <>
          <View style={{ width }}>{panel}</View>
          {divider}
          <View style={styles.rest}>{children}</View>
        </>
      ) : (
        <>
          <View style={styles.rest}>{children}</View>
          {divider}
          <View style={{ width }}>{panel}</View>
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, flexDirection: 'row' },
  rest: { flex: 1, overflow: 'hidden' },
  divider: {
    width: 12,
    marginHorizontal: -6,
    zIndex: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  grip: { width: 5, height: 56, borderRadius: 3, backgroundColor: colors.border, borderWidth: 1, borderColor: '#d8c6ae' },
});
