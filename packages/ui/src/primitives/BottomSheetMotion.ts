'use no memo';
// Reanimated code: the React Compiler skips this module.

import { Easing, ReduceMotion } from 'react-native-reanimated';

import { motion } from '../tokens';
import { bezier } from './timing';

/** `ReduceMotion.Never` on every timing: under Reduce Motion the sheet fades instead, and the system setting would skip the fade too. */
const never = { reduceMotion: ReduceMotion.Never };
/** The design's `slSheet`: up in 450 ms, a little past its place, then back. */
export const SLIDE_IN = {
  duration: motion.sheet.duration,
  easing: bezier(motion.sheet.easing),
  ...never,
};
/**
 * When what an open sheet shows changes, as on «Теми виправлень» › «← Типи», its
 * top eases to the new height rather than jumping in a frame (owner, 30.11).
 */
export const RESIZE = {
  duration: motion.sheet.resize,
  easing: bezier(motion.sheet.easing),
  ...never,
};
/** The keyboard's own way up and down, near enough to iOS's curve; its event says the duration. */
export const KEYBOARD = { duration: 250, easing: Easing.bezier(0.38, 0.7, 0.125, 1), ...never };
/** Leaving is quicker than arriving. */
export const SLIDE_OUT = { duration: 220, easing: Easing.in(Easing.quad), ...never };

/**
 * What follows a drag: a critically damped spring that settles in about
 * 300 ms, so the sheet neither bounces nor stops dead. It takes
 * the release velocity.
 */
export const DRAG_SPRING = {
  dampingRatio: 1,
  duration: 300,
  overshootClamping: true,
  reduceMotion: ReduceMotion.Never,
};
