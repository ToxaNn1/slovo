'use no memo';
// Reanimated or gesture code: the React Compiler skips this module.

import type { KnowledgeMark } from '@slovo/core';
import { useEffect, useRef } from 'react';
import {
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withTiming,
} from 'react-native-reanimated';

import { FADE, STAMP_LANDS } from './SwipeMarksMotion';

/**
 * The stamp's motion: it lands each time the card's mark changes, and under
 * Reduce Motion only fades in.
 */
export function useSwipeMarksStamp(mark: KnowledgeMark | undefined, reduceMotion: boolean) {
  const stamp = useSharedValue(mark === undefined ? 0 : 1);

  // The stamp lands each time the card's mark changes, from a swipe, a VoiceOver action or its «⋯» sheet.
  const stamped = useRef(mark);
  useEffect(() => {
    if (stamped.current === mark) return;
    stamped.current = mark;
    stamp.value =
      mark === undefined
        ? 0
        : withSequence(
            withTiming(0, { duration: 0 }),
            withTiming(1, reduceMotion ? FADE : STAMP_LANDS),
          );
  }, [mark, reduceMotion, stamp]);

  return useAnimatedStyle(() => {
    const progress = stamp.value;
    if (reduceMotion) return { opacity: progress, transform: [{ rotate: '-6deg' }] };
    // Lands from 1.6 to 1, pressing in to about 0.94 as the curve runs past its end, turning from -14° to -6°.
    return {
      opacity: Math.min(1, Math.max(0, progress * 2)),
      transform: [{ scale: 1.6 - progress * 0.6 }, { rotate: `${String(-14 + progress * 8)}deg` }],
    };
  });
}
