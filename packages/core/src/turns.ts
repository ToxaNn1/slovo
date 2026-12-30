import type { Clock } from './ports';

/**
 * The clock a slice of long work is timed by, and the pause that gives the
 * app its turn between slices, as a timer of 0 ms does.
 */
export interface Turns {
  readonly clock: Pick<Clock, 'now'>;
  readonly pause: () => Promise<void>;
}

/** How long one slice of long work runs before the app gets its turn, in milliseconds. */
const SLICE = 8;

/**
 * Makes the call long work awaits between its steps: it gives the app its
 * turn once the slice that runs has taken `SLICE`. Without `turns`, as in
 * tools and tests, the work runs in one piece.
 */
export function createTakeTurns(turns: Turns | undefined): () => Promise<void> {
  let sliceStarted = turns?.clock.now().getTime() ?? 0;
  return async () => {
    if (turns === undefined || turns.clock.now().getTime() - sliceStarted < SLICE) return;
    await turns.pause();
    sliceStarted = turns.clock.now().getTime();
  };
}
