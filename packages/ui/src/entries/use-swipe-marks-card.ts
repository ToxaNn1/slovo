'use no memo';
// Reanimated or gesture code: the React Compiler skips this module.

import { useEffect } from 'react';
import { useAnimatedStyle, useSharedValue, type SharedValue } from 'react-native-reanimated';

import { demoCard, type SwipeDemo } from './swipe-demo';
import { MARK_SHARE } from './SwipeMarksMotion';
import { swipeMarkLayout } from '../tokens';

/** Where a swiped card is, as the drag, the release and the fly move it. */
export interface SwipeMarksCard {
  /** How far the card has moved sideways. */
  readonly offset: SharedValue<number>;
  /** How far the finger has dragged it, which the wedges follow. */
  readonly drag: SharedValue<number>;
  /** How far the card goes before a release sets the mark: 40% of its width. */
  readonly markDistance: SharedValue<number>;
  /** The card is flying off after a mark, and takes no drag until it is back. */
  readonly flying: SharedValue<boolean>;
}

/** The card's place, which goes back home, unseen, once its page leaves the screen. */
export function useSwipeMarksCard(onScreen: boolean): SwipeMarksCard {
  const offset = useSharedValue(0);
  const drag = useSharedValue(0);
  const markDistance = useSharedValue(swipeMarkLayout.unmeasuredWidth * MARK_SHARE);
  const flying = useSharedValue(false);

  // A card that flew off is back in its place, unseen, once its page leaves the screen.
  useEffect(() => {
    if (onScreen) return;
    flying.value = false;
    offset.value = 0;
    drag.value = 0;
  }, [drag, flying, offset, onScreen]);

  return { offset, drag, markDistance, flying };
}

/** The card follows the finger and tilts, or plays the swipe hint's demo. */
export function useSwipeMarksCardStyle(offset: SharedValue<number>, demo: SwipeDemo | undefined) {
  return useAnimatedStyle(() => {
    if (demo !== undefined) {
      const { x, tilt } = demoCard(demo.value);
      return {
        transform: [{ translateX: x }, { translateY: 0 }, { rotate: `${String(tilt)}deg` }],
      };
    }
    return {
      transform: [
        { translateX: offset.value },
        { translateY: Math.abs(offset.value) * 0.04 },
        { rotate: `${String(offset.value / 16)}deg` },
      ],
    };
  });
}
