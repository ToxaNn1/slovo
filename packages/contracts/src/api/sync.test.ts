import { describe, expect, it } from 'vitest';

import { syncContract, PushedChangeSchema, RecordChangeSchema } from './sync';

/** A value of arrays nested `depth` levels deep. */
function nested(depth: number): unknown {
  let value: unknown = 'leaf';
  for (let level = 0; level < depth; level += 1) value = [value];
  return value;
}

/** Why a change of a record whose value is `value` is refused; none when it is taken. */
const problemsOf = (value: unknown) =>
  PushedChangeSchema.safeParse({ key: 'settings', value, changedAt: 0 }).error?.issues.map(
    ({ message }) => message,
  );

describe('a change of a record a device pushes', () => {
  it('takes a value of JSON, or null for a tombstone', () => {
    expect(problemsOf({ theme: 'dark', fontScale: 1.2 })).toBeUndefined();
    expect(problemsOf('dark')).toBeUndefined();
    expect(problemsOf(null)).toBeUndefined();
  });

  it('takes a value nested 32 levels deep, objects and arrays alike', () => {
    expect(problemsOf(nested(32))).toBeUndefined();
    expect(problemsOf({ a: nested(31) })).toBeUndefined();
  });

  it('refuses a value nested deeper, however deep, without overflowing the stack', () => {
    expect(problemsOf(nested(33))).toEqual(['nests deeper than 32 levels']);
    expect(problemsOf({ a: nested(32) })).toEqual(['nests deeper than 32 levels']);
    expect(problemsOf([[], nested(33)])).toEqual(['nests deeper than 32 levels']);
    expect(problemsOf(nested(100_000))).toEqual(['nests deeper than 32 levels']);
  });

  it('takes a value of 8 KB of JSON, however many arrays and objects it has', () => {
    const dense = Array.from({ length: 2730 }, () => ({}));
    expect(JSON.stringify(dense)).toHaveLength(8191);
    expect(problemsOf(dense)).toBeUndefined();
    expect(problemsOf('a'.repeat(8190))).toBeUndefined();
    expect(problemsOf({ ['k'.repeat(8186)]: 1 })).toBeUndefined();
  });

  it.each([
    ['an array', Array.from({ length: 4097 }, () => 0)],
    ['arrays in an array', Array.from({ length: 2731 }, () => [])],
    ['an object', Object.fromEntries(Array.from({ length: 2000 }, (_, n) => [`k${String(n)}`, 0]))],
    ['a text', 'a'.repeat(8191)],
    ['a key', { ['k'.repeat(8187)]: 1 }],
  ])('refuses %s of more than 8 KB of JSON', (_, value) => {
    expect(problemsOf(value)).toEqual(['takes more than 8 KB of JSON']);
  });

  it('reads a value over 8 KB only until it is over', () => {
    let read = 0;
    const counted = Array.from({ length: 4000 }, () => ({
      get text() {
        read += 1;
        return 'a'.repeat(100);
      },
    }));

    expect(problemsOf(counted)).toEqual(['takes more than 8 KB of JSON']);
    expect(read).toBeLessThan(200);
  });

  it.each([
    ['nothing', undefined],
    ['a number JSON cannot write', { size: Infinity }],
    ['a file', new Blob(['a'])],
    ['a date', [new Date(0)]],
  ])('refuses %s', (_, value) => {
    expect(problemsOf(value)).toEqual(['Expected JSON']);
  });

  it('needs its value', () => {
    expect(PushedChangeSchema.safeParse({ key: 'settings', changedAt: 0 }).success).toBe(false);
  });
});

describe('the input of a push', () => {
  it('of more than 500 changes is refused before any of them is read', () => {
    const input = syncContract.push['~orpc'].inputSchema;
    const changes = Array.from({ length: 501 }, () => 'no change');

    expect(input?.safeParse({ editionId: 'uk', changes }).error?.issues).toEqual([
      expect.objectContaining({ path: ['changes'], message: 'Expected at most 500 changes' }),
    ]);
  });
});

describe('a record a pull answers', () => {
  it('keeps its value as it came, unread', () => {
    const value = nested(40);

    expect(RecordChangeSchema.parse({ key: 'k', value, changedAt: 0 }).value).toBe(value);
    expect(RecordChangeSchema.parse({ key: 'k', value: null, changedAt: 0 }).value).toBeNull();
    expect(RecordChangeSchema.safeParse({ key: 'k', changedAt: 0 }).success).toBe(false);
  });
});
