import { useEffect, useSyncExternalStore } from 'react';

/** The sheets whose Modal is on the screen now, one entry each, and whether each dims the screen. */
const onScreen = new Set<{ readonly scrim: boolean }>();
/** The celebrations, a Badge's stamp or a new Level, whose Modal is on the screen now. */
const celebrations = new Set<object>();
const listeners = new Set<() => void>();

function changed() {
  for (const listener of listeners) listener();
}

/** Counts one more sheet on the screen until the function it gives is called. */
function countSheet(scrim: boolean): () => void {
  const sheet = { scrim };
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
export function useCountedOnScreen({
  shown,
  mounted,
  scrim,
}: {
  shown: boolean;
  mounted: boolean;
  /** Whether it dims the screen behind it. */
  scrim: boolean;
}): void {
  const up = shown || mounted;
  useEffect(() => {
    if (!up) return;
    const gone = countSheet(scrim);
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
  }, [up, shown, scrim]);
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

/** Whether a sheet that dims the screen is on it: «ГОРТАЙ ПАЛЬЦЕМ», which only its button closes, does not. */
export function useScrimOnScreen(): boolean {
  return useSyncExternalStore(subscribe, () => [...onScreen].some(({ scrim }) => scrim));
}

/** How long a celebration's Modal still counts once closed, while it fades away. */
const FADING_MS = 500;

/** Counts a celebration's Modal on the screen for as long as the component that draws it is mounted. */
export function useCelebrationOnScreen(): void {
  useEffect(() => {
    const celebration = {};
    celebrations.add(celebration);
    changed();
    return () => {
      setTimeout(() => {
        celebrations.delete(celebration);
        changed();
      }, FADING_MS);
    };
  }, []);
}

/**
 * Whether any Modal is on the screen, a bottom sheet or a celebration: what
 * opens by itself waits until none is. A celebration asks `useSheetOnScreen`
 * instead, or it would wait for itself.
 */
export function useModalOnScreen(): boolean {
  return useSyncExternalStore(subscribe, () => onScreen.size + celebrations.size > 0);
}
