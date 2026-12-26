import type { Clock } from '@slovo/core';

import type { Opening } from '../opening';
import type { AppStateSource } from './foreground';
import { everyNextLocalDay } from './next-local-day';

/**
 * What the foreground reports tell a listener: `launch` once its opening is
 * open, `return` each time the app comes back to the foreground, `new-day`
 * when the next local day starts while the app is open, `inactive` each
 * time the app leaves the foreground without going to the background yet,
 * such as for Notification Center or the Today View, and `background` each
 * time the app goes to the background.
 */
export type ForegroundMoment = 'launch' | 'return' | 'new-day' | 'inactive' | 'background';

/** The shell's one report of the app's moments, to every listener. */
export interface ForegroundReports {
  /**
   * Tells `hear` each moment with what `opening` opened: `launch` once it is
   * open, after any retries, and every moment after, with what it reopened
   * once a reopen ends. Nothing is told before: the launch covers it, and
   * a launch in the background, after the app went there, is followed by
   * the background, so each launch or return has its background. A
   * reopen is no moment: whoever reopens does what the launch did. Each
   * listener picks the moments it acts on; `hear` must not throw.
   */
  readonly listen: <T>(
    opening: Opening<T>,
    hear: (value: T, moment: ForegroundMoment) => void,
  ) => void;
  /** Stops every report: the timer, the listening to the device and the launches still to come. */
  readonly stop: () => void;
}

/**
 * Reports the app's moments over the device's app state and the clock. A
 * return is a move to the foreground from the background, or the first one
 * of an app that launched out of it; a move from inactive back to active,
 * such as the control centre pulled down and put back, is none. A move
 * between two states out of the foreground, such as from inactive to the
 * background, is no return either; only the background itself is reported.
 * Listeners are told in the order their openings opened.
 */
export function reportForeground({
  clock,
  appState,
}: {
  clock: Clock;
  appState: AppStateSource;
}): ForegroundReports {
  const listeners: ((moment: ForegroundMoment) => void)[] = [];
  let stopped = false;

  function tell(moment: ForegroundMoment): void {
    for (const hear of listeners) hear(moment);
  }

  const newDay = () => {
    tell('new-day');
  };
  let stopWaiting = everyNextLocalDay(clock, newDay);
  // Away from the foreground: in the background, or not yet in the foreground at all.
  let away = appState.currentState !== 'active';
  // In the background, told or launched there, and no return since: a listener whose opening opens now
  // hears the background after its launch.
  let inBackground = appState.currentState === 'background';
  // Out of the foreground for inactive, told once until the app is active again.
  let inactive = false;
  const subscription = appState.addEventListener('change', (next) => {
    if (next === 'active') inactive = false;
    if (next === 'inactive' && !away && !inactive) {
      inactive = true;
      tell('inactive');
    } else if (next === 'active' && away) {
      away = false;
      inBackground = false;
      tell('return');
      // Timers stop in the background, so the foreground starts the wait again.
      stopWaiting();
      stopWaiting = everyNextLocalDay(clock, newDay);
    } else if (next === 'background' && !away) {
      away = true;
      inBackground = true;
      tell('background');
    }
  });

  return {
    listen(opening, hear) {
      // It waits through the opening's failures for a retry, so this never rejects.
      void ready(opening).then((value) => {
        if (stopped) return;
        listeners.push((moment) => {
          // Once open it stays open; a reopen only swaps what it opened.
          const { state } = opening;
          if (state.status === 'ready') hear(state.value, moment);
        });
        hear(value, 'launch');
        // The background came before the opening opened: tell it, so the launch has its end.
        if (inBackground) hear(value, 'background');
      });
    },
    stop() {
      stopped = true;
      stopWaiting();
      subscription.remove();
      listeners.length = 0;
    },
  };
}

/** What the opening opened, once it is ready, waiting through its failures for a retry. */
function ready<T>(opening: Opening<T>): Promise<T> {
  return new Promise((resolve) => {
    const unsubscribe = opening.subscribe(check);
    function check(): void {
      const { state } = opening;
      if (state.status !== 'ready') return;
      unsubscribe();
      resolve(state.value);
    }
    check();
  });
}
