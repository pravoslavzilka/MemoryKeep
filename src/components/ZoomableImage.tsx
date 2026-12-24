import { Image } from 'expo-image';
import { useCallback, useState } from 'react';
import { StyleSheet } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

/** Pinch / double-tap to zoom, drag to pan while zoomed. Reports zoom state so the pager can pause. */
export function ZoomableImage({
  uri,
  width,
  height,
  onZoomChange,
}: {
  uri: string;
  width: number;
  height: number;
  onZoomChange: (zoomed: boolean) => void;
}) {
  const [zoomed, setZoomed] = useState(false);
  const report = useCallback(
    (z: boolean) => {
      setZoomed(z);
      onZoomChange(z);
    },
    [onZoomChange],
  );
  const scale = useSharedValue(1);
  const savedScale = useSharedValue(1);
  const tx = useSharedValue(0);
  const ty = useSharedValue(0);
  const savedTx = useSharedValue(0);
  const savedTy = useSharedValue(0);

  const reset = () => {
    'worklet';
    scale.set(withTiming(1));
    savedScale.set(1);
    tx.set(withTiming(0));
    ty.set(withTiming(0));
    savedTx.set(0);
    savedTy.set(0);
    scheduleOnRN(report, false);
  };

  const pinch = Gesture.Pinch()
    .onUpdate((e) => {
      scale.set(Math.min(6, Math.max(1, savedScale.get() * e.scale)));
    })
    .onEnd(() => {
      savedScale.set(scale.get());
      if (scale.get() <= 1.02) reset();
      else scheduleOnRN(report, true);
    });

  // Only pan while zoomed in, so a normal swipe still pages to the next photo.
  const pan = Gesture.Pan()
    .enabled(zoomed)
    .minPointers(1)
    .averageTouches(true)
    .onUpdate((e) => {
      if (savedScale.get() <= 1) return;
      const maxX = (width * (scale.get() - 1)) / 2;
      const maxY = (height * (scale.get() - 1)) / 2;
      tx.set(Math.min(maxX, Math.max(-maxX, savedTx.get() + e.translationX)));
      ty.set(Math.min(maxY, Math.max(-maxY, savedTy.get() + e.translationY)));
    })
    .onEnd(() => {
      savedTx.set(tx.get());
      savedTy.set(ty.get());
    });

  const doubleTap = Gesture.Tap()
    .numberOfTaps(2)
    .onEnd(() => {
      if (savedScale.get() > 1) reset();
      else {
        scale.set(withTiming(2.5));
        savedScale.set(2.5);
        scheduleOnRN(report, true);
      }
    });

  const style = useAnimatedStyle(() => ({
    transform: [{ translateX: tx.get() }, { translateY: ty.get() }, { scale: scale.get() }],
  }));

  return (
    <GestureDetector gesture={Gesture.Simultaneous(pinch, pan, doubleTap)}>
      <Animated.View style={[{ width, height }, style]}>
        <Image source={{ uri }} style={StyleSheet.absoluteFill} contentFit="contain" transition={150} />
      </Animated.View>
    </GestureDetector>
  );
}
