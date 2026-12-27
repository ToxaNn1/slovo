import type { Clock } from '../ports';

/** Waits the milliseconds, injected so a test needs no real timer. */
export type Wait = (ms: number) => Promise<void>;

const MINUTE_MS = 60_000;

/** A query the queue did not run: too many waited before it, or it waited too long. */
export class QueueFull extends Error {}

/**
 * Runs the queries of an outside source within its limits: at most
 * `concurrency` at once, a further one waiting for one to end, and at most
 * `perMinute` started in any minute, a further one waiting for the minute to
 * pass. While `maxWaiting` queries wait for others to end, a further one is
 * refused with `QueueFull`, and so is one whose turn comes after `maxWaitMs`:
 * whoever asked it has long gone.
 */
export interface QueryQueue {
  run<T>(query: () => Promise<T>): Promise<T>;
}

export function createQueryQueue({
  clock,
  wait,
  concurrency,
  perMinute,
  maxWaiting,
  maxWaitMs,
}: {
  clock: Clock;
  wait: Wait;
  concurrency: number;
  perMinute: number;
  maxWaiting: number;
  maxWaitMs: number;
}): QueryQueue {
  let running = 0;
  const waiting: (() => void)[] = [];
  // When each query of the last minute started, oldest first.
  const started: number[] = [];

  /** Takes one of the `concurrency` places, once there is one. */
  async function place(): Promise<void> {
    if (running < concurrency) {
      running += 1;
      return;
    }
    if (waiting.length >= maxWaiting) throw new QueueFull();
    const since = clock.now().getTime();
    await new Promise<void>((resolve) => waiting.push(resolve));
    if (clock.now().getTime() - since > maxWaitMs) {
      release();
      throw new QueueFull();
    }
  }

  /** Waits until the minute's budget lets one more query start. */
  async function budget(): Promise<void> {
    for (;;) {
      const now = clock.now().getTime();
      while (started.length > 0 && (started[0] ?? now) <= now - MINUTE_MS) started.shift();
      const oldest = started[0];
      if (started.length < perMinute || oldest === undefined) {
        started.push(now);
        return;
      }
      await wait(oldest + MINUTE_MS - now);
    }
  }

  function release(): void {
    const next = waiting.shift();
    // The place passes to the next query waiting, so `running` stays.
    if (next === undefined) running -= 1;
    else next();
  }

  return {
    async run(query) {
      await place();
      try {
        await budget();
        return await query();
      } finally {
        release();
      }
    },
  };
}
