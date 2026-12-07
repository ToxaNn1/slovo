import { useEffect, useState } from 'react';

import { useReduceMotion } from '../providers/useReduceMotion';

/**
 * A whole number counted up from 0 to `to` over `duration` ms, easing out, as
 * it shows on screen; `to` at once under Reduce Motion or when `to` is 0.
 */
export function useCountUp(to: number, duration: number): number {
  const reduceMotion = useReduceMotion();
  const still = reduceMotion || to <= 0;
  const [shown, setShown] = useState(0);
  useEffect(() => {
    if (still) return;
    let frame = 0;
    let start: number | undefined;
    const step = (now: number) => {
      start ??= now;
      const t = Math.min((now - start) / duration, 1);
      setShown(Math.round(to * (1 - (1 - t) ** 3)));
      if (t < 1) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => {
      cancelAnimationFrame(frame);
    };
  }, [to, duration, still]);
  return still ? to : shown;
}
