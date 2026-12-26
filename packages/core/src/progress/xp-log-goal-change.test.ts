import { describe, expect, it } from 'vitest';

import { foldXpLog, xpLogOfSynced, type SyncedRecord } from './derivations';

// Review 26.12, finding 7: a change of the goal during a day never takes back the Seen-Word XP earned on it.

const RULES = { reviewDailyCap: 20, dailyGoal: true };
const TODAY = '2026-12-26';

/** A record of the XP log at the local time given (`HH:MM`) of a day of December 2026, as Sync keeps it. */
const at = (id: string, time: string, record: Record<string, unknown>, date = TODAY) => ({
  key: `xp.${id}`,
  value: { date, at: `${date}T${time}:00.000Z`, ...record },
});

/** `count` Seen-Word records from the minute `from` (`HH:MM`) of today on, one a minute. */
function seen(prefix: string, from: string, count: number, amount = 1): SyncedRecord[] {
  const [hour = 0, minute = 0] = from.split(':').map(Number);
  return Array.from({ length: count }, (_, index) => {
    const minutes = hour * 60 + minute + index;
    const time = `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
    return at(`seen-word-${prefix}${String(index)}`, time, {
      kind: 'xp',
      source: 'seen-word',
      amount,
    });
  });
}

const dayGoal = (id: string, time: string, goal: number | null, date = TODAY) =>
  at(id, time, { kind: 'word-goal', goal }, date);

/** A Weekly Goal, written as the app writes it: with a `word-goal` of none at its instant. */
const weekGoal = (id: string, time: string, goal: number, date = TODAY) => [
  at(id, time, { kind: 'week-goal', goal }, date),
  dayGoal(`${id}-none`, time, null, date),
];

const foldOf = (records: readonly SyncedRecord[]) => foldXpLog(xpLogOfSynced(records), RULES);

describe('the Seen-Word XP of a day whose goal changed', () => {
  it('keeps the XP earned under a Weekly Goal when the reader moves to a Daily Goal the same day', () => {
    const fold = foldOf([
      ...weekGoal('week', '08:00', 50, '2026-12-21'),
      ...seen('a', '09:00', 30),
      dayGoal('day', '15:00', 5),
    ]);

    expect(fold.total).toBe(30);
    expect(fold.byDate.get(TODAY)).toBe(30);
  });

  it('keeps the XP earned before the Daily Goal was lowered, and earns no more after it', () => {
    const fold = foldOf([
      dayGoal('ten', '08:00', 10),
      ...seen('a', '09:00', 10),
      dayGoal('five', '12:00', 5),
      ...seen('b', '13:00', 3),
    ]);

    expect(fold.total).toBe(10);
  });

  it('earns up to a raised Daily Goal and never past it, however many Words two devices saw', () => {
    const fold = foldOf([
      dayGoal('five', '08:00', 5),
      ...seen('a', '09:00', 8),
      dayGoal('ten', '12:00', 10),
      ...seen('b', '13:00', 4),
    ]);

    expect(fold.total).toBe(10);
  });

  it('counts the XP a raised goal makes room for at once, from the Words already seen', () => {
    const fold = foldOf([
      dayGoal('five', '08:00', 5),
      ...seen('a', '09:00', 8),
      dayGoal('ten', '12:00', 10),
    ]);

    expect(fold.total).toBe(8);
  });

  it('counts each Word by the Seen-Word XP of the Edition', () => {
    const fold = foldOf([
      ...weekGoal('week', '08:00', 50),
      ...seen('a', '09:00', 6, 2),
      dayGoal('day', '15:00', 2),
    ]);

    expect(fold.total).toBe(12);
  });

  it('comes to the same, whatever order the records of several devices were kept in', () => {
    const records = [
      dayGoal('ten', '08:00', 10),
      ...seen('a', '09:00', 7),
      dayGoal('three', '11:00', 3),
      ...seen('b', '11:30', 2),
      dayGoal('twelve', '14:00', 12),
      ...seen('c', '15:00', 9),
    ];
    const inTime = foldOf(records);
    const interleaved = records.filter((_, index) => index % 2 === 0);
    const orders = [
      [...records].reverse(),
      [...interleaved, ...records.filter((_, index) => index % 2 === 1)],
      [...records.slice(9), ...records.slice(0, 9)],
    ];

    for (const order of orders) {
      const fold = foldOf(order);
      expect(fold.total).toBe(inTime.total);
      expect(fold.byDate).toEqual(inTime.byDate);
      expect(fold.seenWordsOf(TODAY)).toBe(inTime.seenWordsOf(TODAY));
    }
    // 7 under 10, kept under 3; then 12 at most from the 18 seen.
    expect(inTime.total).toBe(12);
  });

  it('caps a day whose goal never changed by that goal, as before', () => {
    const fold = foldOf([dayGoal('five', '08:00', 5, '2026-12-20'), ...seen('a', '09:00', 8)]);

    expect(fold.total).toBe(5);
  });
});
