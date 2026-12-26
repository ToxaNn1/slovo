import { useEffect, useEffectEvent, useRef } from 'react';

/** How long a card waits for its measures before it counts as settled all the same. */
const SETTLE_LIMIT_MS = 600;

/**
 * Runs `onSettled` once: a frame after `settled` holds, so every measure of
 * one layout has counted, or after `SETTLE_LIMIT_MS` when nothing measures
 * the card.
 */
export function useSettled(settled: boolean, onSettled: (() => void) | undefined) {
  const told = useRef(false);
  const tell = useEffectEvent(() => {
    if (told.current) return;
    told.current = true;
    onSettled?.();
  });
  useEffect(() => {
    const limit = setTimeout(tell, SETTLE_LIMIT_MS);
    return () => {
      clearTimeout(limit);
    };
  }, []);
  useEffect(() => {
    if (!settled) return;
    const frame = requestAnimationFrame(tell);
    return () => {
      cancelAnimationFrame(frame);
    };
  }, [settled]);
}
