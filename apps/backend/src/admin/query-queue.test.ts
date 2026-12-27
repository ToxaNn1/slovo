import { createQueryQueue, QueueFull } from '@slovo/server-core';
import { describe, expect, it, vi } from 'vitest';

// The server Core has no test runner of its own; its analytics are tested here.
describe('the query queue', () => {
  /** A queue that runs one query at once and lets two wait, on a clock the test moves. */
  function queueOfOne() {
    const clock = { ms: 0, now: () => new Date(clock.ms) };
    const queue = createQueryQueue({
      clock,
      wait: () => Promise.resolve(),
      concurrency: 1,
      perMinute: 100,
      maxWaiting: 2,
      maxWaitMs: 1000,
    });
    const ends: (() => void)[] = [];
    /** Runs a query that ends with the next `end`. */
    const held = () =>
      queue.run(
        () =>
          new Promise<string>((resolve) =>
            ends.push(() => {
              resolve('held');
            }),
          ),
      );
    /** Ends the oldest query held, once it runs. */
    const end = async () => {
      await vi.waitFor(() => {
        expect(ends).not.toHaveLength(0);
      });
      ends.shift()?.();
    };
    return { clock, queue, held, end };
  }
  const quick = () => Promise.resolve('quick');

  it('refuses a query while as many wait as may, and takes one again after', async () => {
    const { queue, held, end } = queueOfOne();
    const first = held();
    const waiting = [queue.run(quick), queue.run(quick)];

    await expect(queue.run(quick)).rejects.toBeInstanceOf(QueueFull);

    await end();
    await expect(Promise.all([first, ...waiting])).resolves.toEqual(['held', 'quick', 'quick']);
    await expect(queue.run(quick)).resolves.toBe('quick');
  });

  it('does not run a query whose turn came too late, and goes on with the next', async () => {
    const { clock, queue, held, end } = queueOfOne();
    const first = held();
    let ran = false;
    const late = queue.run(() => {
      ran = true;
      return quick();
    });
    const refused = expect(late).rejects.toBeInstanceOf(QueueFull);
    clock.ms = 900;
    const inTime = queue.run(quick);
    clock.ms = 1500;

    await end();

    await refused;
    await expect(Promise.all([first, inTime])).resolves.toEqual(['held', 'quick']);
    expect(ran).toBe(false);
  });
});
