import { describe, expect, it } from 'vitest';

import { atMost } from './at-most';

/** A piece of work the test ends by hand. */
function work() {
  let end: () => void = () => undefined;
  let fail: (error: Error) => void = () => undefined;
  const ended = new Promise<string>((resolve, reject) => {
    end = () => {
      resolve('done');
    };
    fail = reject;
  });
  let started = false;
  const run = () => {
    started = true;
    return ended;
  };
  return { run, end, fail, hasStarted: () => started };
}

const settle = () => new Promise((resolve) => setImmediate(resolve));

describe('atMost', () => {
  it('runs that many at a time and the rest in turn, a failed one giving its place on', async () => {
    const inTurn = atMost(2);
    const [first, second, third, fourth] = [work(), work(), work(), work()];
    const all = [first, second, third, fourth];
    const results = all.map(({ run }) => inTurn(run).catch((error: unknown) => error));
    const started = () => all.map(({ hasStarted }) => hasStarted());
    await settle();
    expect(started()).toEqual([true, true, false, false]);

    const failure = new Error('no database');
    second.fail(failure);
    await settle();
    expect(started()).toEqual([true, true, true, false]);

    first.end();
    await settle();
    expect(started()).toEqual([true, true, true, true]);

    third.end();
    fourth.end();
    expect(await Promise.all(results)).toEqual(['done', failure, 'done', 'done']);
  });
});
