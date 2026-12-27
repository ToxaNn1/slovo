import { describe, expect, it } from 'vitest';

import { createTurns } from './turns';

/** A work a test ends itself, and whether it has begun. */
function work(log: string[], name: string) {
  let resolve: (value: string) => void = () => undefined;
  let reject: (error: Error) => void = () => undefined;
  const promise = new Promise<string>((onEnd, onFail) => {
    [resolve, reject] = [onEnd, onFail];
  });
  return {
    run: () => {
      log.push(name);
      return promise;
    },
    end: () => {
      resolve(name);
    },
    fail: () => {
      reject(new Error(name));
    },
  };
}

/** Lets every work that can begin do so. */
async function settled() {
  for (let step = 0; step < 20; step += 1) await Promise.resolve();
}

describe('turns', () => {
  it('do the works of one key one after another, those of another key beside them', async () => {
    const log: string[] = [];
    const turns = createTurns(2);
    const [first, second, other] = [work(log, 'first'), work(log, 'second'), work(log, 'other')];

    const one = turns.take('a', first.run);
    const two = turns.take('a', second.run);
    void turns.take('b', other.run);
    await settled();
    expect(log).toEqual(['first', 'other']);

    first.end();
    await settled();
    expect(log).toEqual(['first', 'other', 'second']);
    second.end();
    await expect(one).resolves.toBe('first');
    await expect(two).resolves.toBe('second');
  });

  it('refuse a work past those that may wait, until one before it is done', async () => {
    const log: string[] = [];
    const turns = createTurns(1);
    const [first, second, third] = [work(log, 'first'), work(log, 'second'), work(log, 'third')];

    void turns.take('a', first.run);
    void turns.take('a', second.run);
    expect(turns.take('a', third.run)).toBeUndefined();

    first.end();
    await settled();
    expect(turns.take('a', third.run)).toBeDefined();
    second.end();
    await settled();
    expect(log).toEqual(['first', 'second', 'third']);
  });

  it('go on after a work that failed, whose failure only its own caller gets', async () => {
    const log: string[] = [];
    const turns = createTurns(1);
    const [first, second] = [work(log, 'first'), work(log, 'second')];

    const failed = turns.take('a', first.run);
    const next = turns.take('a', second.run);
    first.fail();
    second.end();

    await expect(failed).rejects.toThrow('first');
    await expect(next).resolves.toBe('second');
  });
});
