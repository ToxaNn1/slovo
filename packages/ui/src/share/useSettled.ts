import { useEffect, useEffectEvent, useRef, useState } from 'react';

/** How long a card waits for its measures before it is drawn as it stands. */
const SETTLE_LIMIT_MS = 600;

/**
 * Whether a card may be seen: once `settled` holds, or after `SETTLE_LIMIT_MS`
 * as it then stands, so a slow phone never captures a card with its text
 * still hidden. Runs `onSettled` once, a frame after that, so every measure
 * of one layout has counted and the card is drawn.
 */
export function useSettled(settled: boolean, onSettled: (() => void) | undefined): boolean {
  const [late, setLate] = useState(false);
  const told = useRef(false);
  const tell = useEffectEvent(() => {
    if (told.current) return;
    told.current = true;
    onSettled?.();
  });
  useEffect(() => {
    const limit = setTimeout(() => {
      setLate(true);
    }, SETTLE_LIMIT_MS);
    return () => {
      clearTimeout(limit);
    };
  }, []);
  const seen = settled || late;
  useEffect(() => {
    if (!seen) return;
    const frame = requestAnimationFrame(tell);
    return () => {
      cancelAnimationFrame(frame);
    };
  }, [seen]);
  return seen;
}
