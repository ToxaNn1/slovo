'use no memo';
// Reanimated or gesture code: the React Compiler skips this module.

import type { KnowledgeMark } from '@slovo/core';
import { Easing, ReduceMotion } from 'react-native-reanimated';

/**
 * The share of the card's width it goes before a release sets the mark (owner 06.11):
 * short of it the reader is only looking at the edge label, and the card springs back.
 */
export const MARK_SHARE = 0.4;
/** How fast, in points per second, a fling the way the card goes sets the mark from any distance. */
export const MARK_VELOCITY = 800;

/**
 * The card springs back to its place from the speed the finger let it go at,
 * a touch past it and home: a 0.3 s spring, which Reanimated plays out and
 * settles in 1.5 times that, 0.45 s, about the design's 0.42 s curve.
 */
export const BACK = { duration: 300, dampingRatio: 0.85, reduceMotion: ReduceMotion.Never };
/** A marked card flies off in 0.3 s at most, gathering speed as it leaves (board 04). */
const FLY_DURATION = 300;
/** The shortest fly, for the fastest fling. */
const FLY_SHORTEST = 100;
/** Where the fly's curve sets its first control point along the time. */
const FLY_HANDLE = 0.4;
export const FADE = { duration: 200, easing: Easing.linear, reduceMotion: ReduceMotion.Never };
/**
 * The stamp lands in 0.45 s (#1578), one of the Рупор peaks the motion rules allow,
 * on one curve that runs a little past its end and comes back (ease-out
 * back), so the stamp presses in and settles with no corner in its motion.
 */
export const STAMP_LANDS = {
  duration: 450,
  easing: Easing.bezier(0.34, 1.56, 0.64, 1),
  reduceMotion: ReduceMotion.Never,
};

/**
 * How a marked card flies off `remaining` points, let go at `speed` points a
 * second its way: it leaves at the finger's speed, never slower, and gathers
 * speed to the edge in at most `longest` milliseconds, 0.3 s unless told; a
 * fling faster than that goes straight off at its own speed.
 */
export function flyFrom(remaining: number, speed: number, longest?: number) {
  'worklet';
  // Not a default parameter: a worklet reads its closure in its body, after its parameters.
  const most = longest ?? FLY_DURATION;
  const duration =
    speed > 0 ? Math.max(FLY_SHORTEST, Math.min(most, (remaining / speed) * 1000)) : most;
  // The curve's slope at its start is the finger's speed as a share of the average.
  const start = Math.min(1, (speed * duration) / 1000 / Math.max(1, remaining));
  return {
    duration,
    easing: Easing.bezier(FLY_HANDLE, FLY_HANDLE * start, 1, 1),
    reduceMotion: ReduceMotion.Never,
  };
}

/** A text by mark, whose Known on a Correction's card says the reader already says it right. */
export function markText(
  byMark: { known: string; unknown: string; correctionKnown: string },
  to: KnowledgeMark,
  correction: boolean,
): string {
  return to === 'known' && correction ? byMark.correctionKnown : byMark[to];
}
