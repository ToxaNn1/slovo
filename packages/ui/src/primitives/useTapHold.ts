import { useEffect, useRef } from 'react';

/**
 * A guard that lets a press through only once `hold` milliseconds have passed
 * since `shown` changed, such as the Round a screen shows: a fast tap meant
 * for what stood there before, a Round's option or its «Далі», never lands
 * on what took its place (app pass 06.12: a triple tap answered two Rounds).
 * The first `shown` holds nothing unless `fromMount`.
 */
export function useTapHold(
  hold: number,
  shown: unknown,
  fromMount = false,
): (press: () => void) => void {
  const since = useRef<{ shown: unknown; at: number }>(undefined);
  useEffect(() => {
    const was = since.current;
    if (was?.shown === shown) return;
    since.current = { shown, at: was === undefined && !fromMount ? -Infinity : performance.now() };
  }, [shown, fromMount]);
  return (press) => {
    const at = since.current?.at ?? (fromMount ? Infinity : -Infinity);
    if (performance.now() - at >= hold) press();
  };
}
