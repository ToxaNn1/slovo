import { describe, expect, it } from 'vitest';

import { openComposition } from '../index';
import { createMemoryContentPort, seedUserState } from '../testing';
import { fakeClock, testEdition, word } from '../test-support';
import { createMemoryUserStatePort } from '../user-state/user-state';
import {
  activeDaysOf,
  foldXpLog,
  knowledgeRecords,
  mixRecords,
  readRecord,
  readRecords,
  savedRecords,
  xpLogOfSynced,
  type SyncedRecord,
} from './derivations';

// The XP log as an Account's synced records hold it, read and folded through the entry the owner admin imports (ADR 0222).

const RULES = { reviewDailyCap: 20, dailyGoal: true };

/** A record of the XP log on a day of November 2026, at the hour given, as Sync keeps it. */
const xp = (id: string, day: number, record: Record<string, unknown>, hour = 10) => {
  const date = `2026-11-${String(day).padStart(2, '0')}`;
  const at = `${date}T${String(hour).padStart(2, '0')}:00:00.000Z`;
  return { key: `xp.${id}`, value: { date, at, ...record } };
};
const earned = (id: string, day: number, amount: number, source = 'quick-question', hour = 10) =>
  xp(id, day, { kind: 'xp', source, amount }, hour);

const foldOf = (records: readonly SyncedRecord[], rules = RULES) =>
  foldXpLog(xpLogOfSynced(records), rules);

const nov = (...days: number[]) => days.map((day) => `2026-11-${String(day).padStart(2, '0')}`);

describe('the fold of an Account’s XP log', () => {
  it('folds the synced records as the app folds the same records', async () => {
    const synced = [
      ...[1, 2, 3].map((day) => earned(`a${String(day)}`, day, 5)),
      xp('r', 3, { kind: 'reset' }, 12),
      earned('b4', 4, 6),
      earned('rv1', 5, 15, 'review-answer'),
      earned('rv2', 5, 15, 'review-answer', 11),
      xp('f6', 6, { kind: 'freeze' }),
      xp('g7', 7, { kind: 'word-goal', goal: 10 }, 8),
      xp('m7', 7, { kind: 'goal-met' }, 9),
      xp('k8', 8, { kind: 'break', days: 3 }),
      xp('ke', 9, {
        kind: 'break-end',
        start: '2026-11-08',
        startedAt: '2026-11-08T10:00:00.000Z',
      }),
      xp('daily-crossword-2026-11-12', 12, {
        kind: 'xp',
        source: 'daily-crossword',
        amount: 10,
        solveSeconds: 70,
      }),
    ];
    const time = fakeClock('2026-11-14T12:00:00.000Z');
    const stored = new Map(synced.map(({ key, value }) => [key, JSON.stringify(value)]));
    const userState = await seedUserState({}, { port: createMemoryUserStatePort(stored) });
    const app = await openComposition({
      content: createMemoryContentPort({
        categories: [{ id: 'test', displayName: 'Test', description: 'Test.', tone: 'loud' }],
        words: [word('w_00')],
      }),
      edition: testEdition({ isFeatureEnabled: () => true }),
      userState,
      clock: time.clock,
      random: { next: () => 0.25 },
    });

    const fold = foldOf(synced, {
      reviewDailyCap: testEdition().xp.reviewDailyCap,
      dailyGoal: true,
    });

    expect(fold.total).toBe(app.xpLog.state.total);
    expect(fold.marker).toEqual(app.xpLog.resetMarker);
    expect(fold.active).toEqual(app.xpLog.days.active);
    expect(fold.frozen).toEqual(app.xpLog.days.frozen);
    expect(fold.breaks).toEqual(app.xpLog.days.breaks);
    expect(fold.milestones.crosswords).toEqual(app.xpLog.milestones.crosswords);
    expect(fold.total).toBeGreaterThan(0);
  });

  it('counts only the records after the latest reset marker, by instant and then by id', () => {
    const fold = foldOf([
      earned('a1', 1, 5),
      xp('r-a', 2, { kind: 'reset' }, 12),
      xp('r-b', 2, { kind: 'reset' }, 12),
      earned('a2', 2, 7, 'quick-question', 11),
      earned('a3', 3, 6),
    ]);

    expect(fold.marker).toEqual({ id: 'r-b', date: '2026-11-02', at: '2026-11-02T12:00:00.000Z' });
    expect(fold.total).toBe(6);
    expect([...fold.active]).toEqual(nov(3));
  });

  it('makes a day active at 5 XP without a goal, once met with one, and keeps the XP before the goal was set', () => {
    const fold = foldOf([
      earned('a1', 1, 4),
      earned('a2', 2, 5),
      earned('b3', 3, 5, 'quick-question', 7),
      xp('g3', 3, { kind: 'word-goal', goal: 10 }, 8),
      earned('c4', 4, 9),
      xp('m5', 5, { kind: 'goal-met' }),
    ]);

    expect([...fold.active].sort()).toEqual(nov(2, 3, 5));
    expect([...fold.met]).toEqual(nov(5));
    expect(fold.goalSetOn('2026-11-29')).toBe(10);
    expect(fold.goalSetOn('2026-11-02')).toBeUndefined();
  });

  it('reads «Без цілі» as a goal set to none, which leaves the days on 5 XP', () => {
    const fold = foldOf([xp('g1', 1, { kind: 'word-goal', goal: null }, 8), earned('a1', 1, 5)]);

    expect(fold.goalSetOn('2026-11-02')).toBeNull();
    expect([...fold.active]).toEqual(nov(1));
  });

  it('counts the Review XP of a day up to the cap and the Seen-Word XP up to the Daily Goal', () => {
    const fold = foldOf([
      earned('r1', 1, 15, 'review-answer'),
      earned('r2', 1, 15, 'review-answer', 11),
      xp('g2', 2, { kind: 'word-goal', goal: 10 }, 8),
      ...Array.from({ length: 12 }, (_, index) => earned(`s${String(index)}`, 2, 1, 'seen-word')),
    ]);

    expect(fold.byDate.get('2026-11-01')).toBe(20);
    expect(fold.byDate.get('2026-11-02')).toBe(10);
  });

  it('cuts a Break at the day it ended early and keeps the freezes by date', () => {
    const fold = foldOf([
      xp('k', 25, { kind: 'break', days: 5 }),
      xp('ke', 27, {
        kind: 'break-end',
        start: '2026-11-25',
        startedAt: '2026-11-25T10:00:00.000Z',
      }),
      xp('f', 22, { kind: 'freeze' }),
    ]);

    expect(fold.breaks).toEqual(new Map([['2026-11-25', 2]]));
    expect(fold.started.get('2026-11-25')?.days).toBe(5);
    expect([...fold.frozen]).toEqual(nov(22));
  });

  it('counts the Games finished, the right answers and the Daily Crosswords with their Solve times', () => {
    const game = (id: string, source: string) =>
      xp(id, 3, { kind: 'xp', source, amount: 2, mode: 'guess-word', right: 1, played: 2 });
    const fold = foldOf([
      game('f1', 'game-finished'),
      game('g1', 'game-round'),
      game('g2', 'game-round'),
      xp('w1', 3, { kind: 'wrong-answer', mode: 'guess-word' }),
      xp('daily-crossword-2026-11-09', 10, { kind: 'xp', source: 'daily-crossword', amount: 10 }),
      xp('daily-crossword-2026-11-11', 11, {
        kind: 'xp',
        source: 'daily-crossword',
        amount: 10,
        solveSeconds: 65,
      }),
    ]);

    expect([fold.finished, fold.right]).toEqual([1, 2]);
    expect(fold.solves).toEqual(
      new Map([
        ['2026-11-09', undefined],
        ['2026-11-11', 65],
      ]),
    );
  });

  it('adds the Active Days kept from before 1.0 after the date of the latest reset marker', () => {
    const fold = foldOf([xp('r', 26, { kind: 'reset' }, 12), earned('a28', 28, 6)]);

    expect([...activeDaysOf(nov(25, 26, 27), fold)].sort()).toEqual(nov(27, 28));
  });
});

describe('the readers of an Account’s synced records', () => {
  it('reads the XP log from its records and its XP days, a record in both counting once', () => {
    const log = xpLogOfSynced([
      {
        key: 'xpDay.2026-10-01-2-x',
        value: {
          date: '2026-10-01',
          rows: {
            old: { source: 'quick-question', amount: 3, t: 36_000_000 },
            twice: { source: 'quick-question', amount: 4, t: 36_000_000 },
          },
        },
      },
      {
        key: 'xp.twice',
        value: {
          kind: 'xp',
          source: 'quick-question',
          amount: 4,
          date: '2026-10-01',
          at: '2026-10-01T10:00:00.000Z',
        },
      },
      { key: 'xp.broken', value: { kind: 'xp', amount: 'many' } },
      { key: 'favorites.w_1', value: '2026-10-01T10:00:00.000Z' },
    ]);

    expect([...log.keys()].sort()).toEqual(['old', 'twice']);
    expect(log.get('old')).toMatchObject({ kind: 'xp', amount: 3, at: '2026-10-01T10:00:00.000Z' });
  });

  it('reads a record as the kind its Core declaration names, and none that does not read as it', () => {
    const favorite = { key: 'favorites.w_1', value: '2026-10-01T10:00:00.000Z' };
    const knowledge = {
      key: 'knowledge.w_2',
      value: { mark: 'known', step: null, reviewDay: null, learned: true },
    };

    expect(readRecords(savedRecords.favorites, favorite)).toEqual({
      kind: 'read',
      id: 'w_1',
      value: '2026-10-01T10:00:00.000Z',
    });
    expect(readRecords(savedRecords.favorites, { ...favorite, value: 3 })).toEqual({
      kind: 'unread',
    });
    expect(
      readRecords(savedRecords.favorites, { key: 'favorites.', value: 'x' }),
    ).toBeUndefined();
    expect(readRecords(knowledgeRecords.knowledge, knowledge)).toMatchObject({
      kind: 'read',
      id: 'w_2',
      value: { mark: 'known' },
    });
    expect(readRecords(savedRecords.collections, favorite)).toBeUndefined();
  });

  it('reads a record kept under one key', () => {
    const quick = mixRecords.mixQuickQuestion;

    expect(readRecord(quick, { key: 'mix.quickQuestion', value: 10 })).toEqual({
      kind: 'read',
      id: 'mix.quickQuestion',
      value: 10,
    });
    expect(readRecord(quick, { key: 'mix.quickQuestion', value: 7 })).toEqual({ kind: 'unread' });
    expect(readRecord(quick, { key: 'mix.idioms', value: 10 })).toBeUndefined();
  });
});
