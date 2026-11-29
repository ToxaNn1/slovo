/** The prototype's easing of #2238: clamp, progress through a window, ease out, ease back. */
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
