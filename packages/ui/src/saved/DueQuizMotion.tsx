'use no memo';
// Reanimated code: the React Compiler skips this module.

import { useEffect, type ReactNode } from 'react';
import { StyleSheet, type LayoutChangeEvent, type StyleProp, type ViewStyle } from 'react-native';
import Animated, {
  ReduceMotion,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';

import { bezier } from '../primitives/timing';
import { dueQuiz } from '../tokens';

/** The one fade of the Due Quiz sheet; a fade is the motion Reduce Motion keeps too. */
const FADE = {
  duration: dueQuiz.fade.duration,
  easing: bezier(dueQuiz.fade.easing),
  reduceMotion: ReduceMotion.Never,
};

/**
 * Its content while `shown`, faded in and out on the UI thread, keeping its
 * room either way, so nothing around it moves. Hidden, it takes no touch and
 * VoiceOver skips it. The first `shown` is drawn as it is, with no fade.
 */
export function DueQuizFade({
  shown,
  style,
  testID,
  children,
}: {
  shown: boolean;
  style?: StyleProp<ViewStyle>;
  testID: string;
  children: ReactNode;
}) {
  const opacity = useSharedValue(shown ? 1 : 0);
  useEffect(() => {
    opacity.value = withTiming(shown ? 1 : 0, FADE);
  }, [shown, opacity]);
  const faded = useAnimatedStyle(() => ({ opacity: opacity.value }));
  return (
    <Animated.View
      testID={testID}
      style={[style, faded]}
      pointerEvents={shown ? 'auto' : 'none'}
      accessibilityElementsHidden={!shown}
      importantForAccessibility={shown ? 'auto' : 'no-hide-descendants'}
    >
      {children}
    </Animated.View>
  );
}

/**
 * Its children one over another in the same place, as tall as the tallest of
 * them, and never shorter than it has been: the sheet keeps its height while
 * a question gives way to the next (owner's screen recording, 10.12). Each
 * child takes `layerStyle(first)`.
 */
export function DueQuizStack({ children }: { children: ReactNode }) {
  const tallest = useSharedValue(0);
  const held = useAnimatedStyle(() => ({ minHeight: tallest.value }));
  return (
    <Animated.View
      style={[styles.stack, held]}
      onLayout={(event: LayoutChangeEvent) => {
        const { height } = event.nativeEvent.layout;
        if (height > tallest.value) tallest.value = height;
      }}
    >
      {children}
    </Animated.View>
  );
}

/** A layer of `DueQuizStack`: the full width, and every layer after the first drawn back over it. */
export function layerStyle(first: boolean): StyleProp<ViewStyle> {
  return first ? styles.layer : [styles.layer, styles.over];
}

const styles = StyleSheet.create({
  // A row of full-width layers, each after the first pulled back by its width: one place, the
  // row as tall as the tallest layer, all laid out in one pass.
  stack: { flexDirection: 'row' },
  layer: { width: '100%' },
  over: { marginLeft: '-100%' },
});
