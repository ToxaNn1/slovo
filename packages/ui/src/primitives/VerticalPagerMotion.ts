import { Easing, ReduceMotion } from 'react-native-reanimated';

/**
 * How a swipe let go settles (the audit's C1): a critically damped
 * spring that never passes the page, carrying on at the swipe's speed.
 * Reanimated takes a spring's `duration` as perceptual and runs 1.5 times it,
 * so 200 here settles in 300 ms; a mass of 1 lets a spring this short reach
 * its time, which the default mass of 4 would stretch.
 */
export const SETTLE = {
  duration: 200,
  dampingRatio: 1,
  mass: 1,
  overshootClamping: true,
  reduceMotion: ReduceMotion.Never,
};
/** A page turned without a swipe, with no finger to follow: 300 ms on the design's curve (C2). */
export const TURN = {
  duration: 300,
  easing: Easing.bezier(0.2, 0.8, 0.2, 1),
  reduceMotion: ReduceMotion.Never,
};
/**
 * With Reduce Motion the pages stay put and cross-fade in 200 ms instead,
 * swiped or not. Every motion here runs whatever the system setting, which
 * would otherwise skip the cross-fade too: the hook alone decides.
 */
export const CROSS_FADE = {
  duration: 200,
  easing: Easing.linear,
  reduceMotion: ReduceMotion.Never,
};

/** How a page turned without a swipe moves: `TURN`, or `CROSS_FADE` under Reduce Motion. */
export type TurnMotion = typeof TURN | typeof CROSS_FADE;
