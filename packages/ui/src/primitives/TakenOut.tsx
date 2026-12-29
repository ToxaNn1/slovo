'use no memo';
// Reanimated code: the React Compiler skips this module.

import { useEffect, useEffectEvent, useRef, type ReactNode } from 'react';
import { StyleSheet } from 'react-native';
import Animated, {
  ReduceMotion,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import type { Schedule } from '@slovo/core';

import { systemSchedule } from '../providers/system-schedule';
import { useReduceMotion } from '../providers/useReduceMotion';
import { motion } from '../tokens';
import { bezier, REDUCED_FADE } from './timing';

/**
 * Wraps a row or a tile the reader takes out of its list: once `leaving`,
 * a row folds to nothing as it fades, so the rows under it close the gap, and
 * a tile shrinks as it fades; then `onGone` takes it out for real. While it
 * leaves it takes no tap, so a second quick tap never lands on its neighbour.
 * Under Reduce Motion it only fades. Each shows at once when it comes back. A
 * list that goes away meanwhile runs `onGone` at once, so no tap is lost.
 */
export function TakenOut({
  as,
  leaving,
  onGone,
  schedule = systemSchedule,
  children,
}: {
  as: 'row' | 'tile';
  leaving: boolean;
  onGone: () => void;
  /** The clock it waits by, the system's unless a test injects one. */
  schedule?: Schedule;
  children: ReactNode;
}) {
  const reduceMotion = useReduceMotion();
  /** 1 in place, 0 gone. */
  const left = useSharedValue(1);
  /** The row's own height, measured, which the fold shrinks from; 0 until measured. */
  const height = useSharedValue(0);
  const gone = useEffectEvent(onGone);
  const takeOut = useEffectEvent(() => {
    const { duration, easing } = as === 'row' ? motion.foldRow : motion.shrinkTile;
    left.value = withTiming(
      0,
      reduceMotion
        ? REDUCED_FADE
        : { duration, easing: bezier(easing), reduceMotion: ReduceMotion.Never },
    );
    return reduceMotion ? REDUCED_FADE.duration : duration;
  });

  /** Whether it is leaving and `onGone` has not run. */
  const waiting = useRef(false);
  // Before the effect below, whose own cleanup ends the wait.
  useEffect(
    () => () => {
      if (waiting.current) gone();
    },
    [],
  );
  useEffect(() => {
    if (!leaving) {
      left.value = 1;
      return;
    }
    const lasts = takeOut();
    waiting.current = true;
    const stop = schedule(() => {
      waiting.current = false;
      gone();
    }, lasts);
    return () => {
      waiting.current = false;
      stop();
    };
  }, [leaving, left, schedule]);

  const style = useAnimatedStyle(() => {
    if (left.value === 1) return { opacity: 1 };
    if (reduceMotion) return { opacity: left.value };
    if (as === 'tile') {
      const size = motion.shrinkTile.resize + (1 - motion.shrinkTile.resize) * left.value;
      return { opacity: left.value, transform: [{ scale: size }] };
    }
    return height.value > 0
      ? { opacity: left.value, height: height.value * left.value, overflow: 'hidden' }
      : { opacity: left.value };
  });

  return (
    <Animated.View
      pointerEvents={leaving ? 'none' : 'auto'}
      onLayout={(event) => {
        if (leaving) return;
        height.value = event.nativeEvent.layout.height;
      }}
      style={[as === 'tile' && styles.tile, style]}
    >
      {children}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  // A tile fills the cell its grid gives it.
  tile: { flex: 1 },
});
