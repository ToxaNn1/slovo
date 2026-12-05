import { Easing } from 'remotion';

/*
 * Every easing of the videos, in one place: the overlay's clamp, window, ease
 * out and ease back (the prototype of #2238), the landing videos' pop and the
 * free-style presets. They are different curves on purpose; each keeps its look.
 */

/** `x` held between `a` and `b`. */
export const cl = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));

/** How far `t` is through the window that starts at `start` and lasts `length`, 0 to 1. */
export const prog = (t: number, start: number, length: number) => cl((t - start) / length);

export const eOut = (t: number) => 1 - Math.pow(1 - t, 3);

/** Ease out with a small overshoot. */
export const eBack = (t: number) => {
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
};

/** `interpolate` options that hold the ends: nothing moves before or after its window. */
export const clamp = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;

/** The overshooting ease every pop-in of the landing's videos uses. */
export const pop = Easing.bezier(0.34, 1.56, 0.64, 1);

/** The easing presets a free-style module is given, for `interpolate(..., { easing: ease.out })`. */
export const EASE = {
  /** Arrives fast and settles: entrances, most moves. */
  out: Easing.bezier(0.16, 1, 0.3, 1),
  /** Leaves slowly and speeds away: exits. */
  in: Easing.bezier(0.7, 0, 0.84, 0),
  /** Starts and stops softly: a move from one place to another, a camera pan. */
  inOut: Easing.bezier(0.65, 0, 0.35, 1),
  /** Overshoots and comes back: a chip, a badge or a word popping in. */
  pop: Easing.out(Easing.back(1.7)),
  /** Even speed: a slow drift, a ticker. */
  linear: (t: number) => t,
} as const;
