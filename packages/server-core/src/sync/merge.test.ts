import { describe, expect, it } from 'vitest';

import type { SyncLimits } from '../ports';
import { latestOfEachKey, mergePush, type MeasuredChange } from './merge';

const limits: SyncLimits = {
  recordsPerEdition: 3,
  bytesPerAccount: 100,
  keyBytesPerAccount: 20,
  tombstonesPerEdition: 5,
};
const at = (ms: number) => new Date(ms);

/** A change of a record with a value of `bytes` bytes, or a tombstone. */
const change = (key: string, changedAt: number, bytes: number | null): MeasuredChange => ({
  key,
  value: bytes === null ? null : 'x',
  changedAt: at(changedAt),
  bytes: bytes ?? 0,
});

const none = { records: 0, bytes: 0, keyBytes: 0 };

describe('a push merged with the records kept', () => {
  it('keeps a change of a key with no record, and counts its record and bytes', () => {
    expect(mergePush({ kept: [], changes: [change('a', 1, 10)], before: none, limits })).toEqual({
      ok: true,
      winners: [{ key: 'a', value: 'x', changedAt: at(1) }],
      after: { records: 1, bytes: 10, keyBytes: 1 },
      tombstonesKept: undefined,
    });
  });

  it('keeps only a later change: a tie or an earlier one keeps the record kept and counts nothing', () => {
    const kept = [
      { key: 'a', changedAt: at(5), bytes: 10 },
      { key: 'b', changedAt: at(5), bytes: 10 },
      { key: 'c', changedAt: at(5), bytes: 10 },
    ];
    const merged = mergePush({
      kept,
      changes: [change('a', 5, 40), change('b', 4, 40), change('c', 6, 4)],
      before: { records: 3, bytes: 30, keyBytes: 3 },
      limits,
    });
    expect(merged).toMatchObject({
      ok: true,
      winners: [{ key: 'c', changedAt: at(6) }],
      after: { records: 3, bytes: 24 },
    });
  });

  it('frees the room of a record a tombstone replaces, also for the other changes of the push', () => {
    const merged = mergePush({
      kept: [{ key: 'a', changedAt: at(1), bytes: 50 }],
      changes: [change('a', 2, null), change('d', 2, 90)],
      before: { records: 3, bytes: 60, keyBytes: 3 },
      limits,
    });
    expect(merged).toMatchObject({
      ok: true,
      winners: [
        { key: 'a', value: null },
        { key: 'd', value: 'x' },
      ],
      after: { records: 3, bytes: 100 },
      tombstonesKept: 5,
    });
  });

  it('counts a record in place of a tombstone, and a tombstone again as nothing', () => {
    const kept = [
      { key: 'a', changedAt: at(1), bytes: null },
      { key: 'b', changedAt: at(1), bytes: null },
    ];
    expect(
      mergePush({
        kept,
        changes: [change('a', 2, 7), change('b', 2, null)],
        before: none,
        limits,
      }),
    ).toMatchObject({ ok: true, after: { records: 1, bytes: 7 }, tombstonesKept: 5 });
  });

  it('prunes no tombstones when no tombstone wins', () => {
    expect(
      mergePush({
        kept: [{ key: 'a', changedAt: at(3), bytes: 1 }],
        changes: [change('a', 2, null)],
        before: { records: 1, bytes: 1, keyBytes: 1 },
        limits,
      }),
    ).toMatchObject({ ok: true, winners: [], tombstonesKept: undefined });
  });

  it('refuses a push over the records of the Edition, and keeps one that only replaces records at the limit', () => {
    const full = { records: 3, bytes: 30, keyBytes: 3 };
    expect(mergePush({ kept: [], changes: [change('d', 1, 1)], before: full, limits })).toEqual({
      ok: false,
      reason: 'too-many-records',
    });
    expect(
      mergePush({
        kept: [{ key: 'a', changedAt: at(1), bytes: 10 }],
        changes: [change('a', 2, 10)],
        before: full,
        limits,
      }),
    ).toMatchObject({ ok: true, after: full });
  });

  it('refuses a push over the bytes of the Account, unless it takes none more', () => {
    const over = { records: 1, bytes: 120, keyBytes: 1 };
    expect(
      mergePush({
        kept: [],
        changes: [change('d', 1, 1)],
        before: { records: 0, bytes: 100, keyBytes: 0 },
        limits,
      }),
    ).toEqual({ ok: false, reason: 'too-many-bytes' });
    expect(
      mergePush({
        kept: [{ key: 'a', changedAt: at(1), bytes: 120 }],
        changes: [change('a', 2, 110)],
        before: over,
        limits,
      }),
    ).toMatchObject({ ok: true, after: { records: 1, bytes: 110 } });
  });

  it('counts the key of a new record or tombstone in UTF-8, and a key already kept once', () => {
    const merged = mergePush({
      kept: [
        { key: 'a', changedAt: at(1), bytes: 1 },
        { key: 'b', changedAt: at(1), bytes: null },
      ],
      changes: [change('a', 2, null), change('b', 2, 1), change('ключ', 2, null)],
      before: { records: 1, bytes: 1, keyBytes: 2 },
      limits,
    });
    expect(merged).toMatchObject({ ok: true, after: { records: 1, keyBytes: 10 } });
  });

  it('refuses a push over the bytes of the keys of the Account, unless it adds no key', () => {
    const before = { records: 1, bytes: 1, keyBytes: 20 };
    const tooManyBytes = { ok: false, reason: 'too-many-bytes' };
    expect(mergePush({ kept: [], changes: [change('d', 1, 1)], before, limits })).toEqual(
      tooManyBytes,
    );
    expect(mergePush({ kept: [], changes: [change('d', 1, null)], before, limits })).toEqual(
      tooManyBytes,
    );
    expect(
      mergePush({
        kept: [{ key: 'a', changedAt: at(1), bytes: 1 }],
        changes: [change('a', 2, 2)],
        before: { ...before, keyBytes: 25 },
        limits,
      }),
    ).toMatchObject({ ok: true, after: { keyBytes: 25 } });
  });

  it('counts a tombstone as no bytes, whatever its measure says', () => {
    expect(
      mergePush({
        kept: [],
        changes: [{ key: 'a', value: null, changedAt: at(1), bytes: 4 }],
        before: none,
        limits,
      }),
    ).toMatchObject({ ok: true, after: { records: 0, bytes: 0 } });
  });
});

describe('the changes of one key in a push', () => {
  it('come down to the later, the first on a tie, in the order the keys first came', () => {
    expect(
      latestOfEachKey([
        { key: 'a', value: 1, changedAt: 1 },
        { key: 'b', value: 1, changedAt: 5 },
        { key: 'a', value: 2, changedAt: 3 },
        { key: 'b', value: 2, changedAt: 5 },
      ]),
    ).toEqual([
      { key: 'a', value: 2, changedAt: 3 },
      { key: 'b', value: 1, changedAt: 5 },
    ]);
  });
});
