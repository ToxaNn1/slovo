import { useEffect, useSyncExternalStore } from 'react';

/** The sheets whose Modal is on the screen now, one entry each. */
const onScreen = new Set<object>();
const listeners = new Set<() => void>();

function changed() {
  for (const listener of listeners) listener();
}

/** Counts one more sheet on the screen until the function it gives is called. */
function countSheet(): () => void {
  const sheet = {};
  onScreen.add(sheet);
  changed();
  return () => {
    if (onScreen.delete(sheet)) changed();
  };
}

/**
 * How often and how many times a closing sheet is asked whether it is gone
 * before it stops counting. Counted in steps, as an app back from the
 * background finds one step due at once, never all of them, so the slide it
 * left halfway still ends first.
 */
const LEAVING_STEP_MS = 300;
const LEAVING_STEPS = 5;

/**
 * Counts a sheet on the screen from when it is `shown` until its Modal is no
 * longer `mounted`. iOS never says that a Modal is gone when its tab was hidden
 * as it closed, so a sheet that is not shown any more counts only for a while.
 */
export function useCountedOnScreen({ shown, mounted }: { shown: boolean; mounted: boolean }): void {
  const up = shown || mounted;
  useEffect(() => {
    if (!up) return;
    const gone = countSheet();
    if (shown) return gone;
    let left = LEAVING_STEPS;
    const steps = setInterval(() => {
      left -= 1;
      if (left > 0) return;
      clearInterval(steps);
      gone();
    }, LEAVING_STEP_MS);
    return () => {
      clearInterval(steps);
      gone();
    };
  }, [up, shown]);
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/**
 * Whether a bottom sheet is on the screen, one sliding away included. A Modal
 * from outside the sheet waits until none is: iOS presents one at a time, and
 * one it refused never shows, nor says so.
 */
export function useSheetOnScreen(): boolean {
  return useSyncExternalStore(subscribe, () => onScreen.size > 0);
}
