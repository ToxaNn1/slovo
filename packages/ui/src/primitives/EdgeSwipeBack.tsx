'use no memo';
// Gesture-handler and Worklets code: the React Compiler skips this module.

import { useMemo, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import {
  GestureDetector,
  usePanGesture,
  type PanGestureConfig,
} from 'react-native-gesture-handler';
import { scheduleOnRN } from 'react-native-worklets';

import { edgeSwipe } from '../tokens';

/**
 * A screen beside the tabs that goes back on a swipe from its left edge, as a
 * screen on a native stack does by itself: a tab has no stack to pop. A swipe
 * past `edgeSwipe.distance`, or a flick, calls `onBack`, a memoised callback.
 */
export function EdgeSwipeBack({
  onBack,
  testID,
  children,
}: {
  onBack: () => void;
  testID: string;
  children: ReactNode;
}) {
  const config = useMemo(
    (): PanGestureConfig => ({
      hitSlop: { left: 0, width: edgeSwipe.edge },
      activeOffsetX: edgeSwipe.slack,
      failOffsetX: -edgeSwipe.slack,
      failOffsetY: [-edgeSwipe.slack, edgeSwipe.slack],
      onDeactivate: ({ translationX, velocityX, canceled }) => {
        'worklet';
        if (canceled) return;
        const flicked = translationX > 0 && velocityX >= edgeSwipe.velocity;
        // Drawn back towards the edge at the end, the swipe is called off.
        const pulled = translationX >= edgeSwipe.distance && velocityX > -edgeSwipe.velocity;
        if (flicked || pulled) scheduleOnRN(onBack);
      },
      testID,
    }),
    [onBack, testID],
  );
  return (
    <GestureDetector gesture={usePanGesture(config)}>
      <View collapsable={false} style={styles.screen}>
        {children}
      </View>
    </GestureDetector>
  );
}

const styles = StyleSheet.create({ screen: { flex: 1 } });
