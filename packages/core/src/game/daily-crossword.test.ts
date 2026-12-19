import type { Analytics } from '../analytics/analytics';
import { describe, expect, it } from 'vitest';

import { openComposition } from '../composition';
import type { FeatureSwitch } from '../index';
import { type Word } from '@slovo/contracts';
import { createMemoryContentPort } from '../testing';
import { parseLocalDate, type LocalDate } from '../local-date';
import { createSubject, type Subject } from '../subject';
import { fakeClock, seededRandom, testEdition, testSchedule, word } from '../test-support';
import { createMemoryUserStatePort, openUserState } from '../user-state/user-state';
import {
  openDailyCrossword,
  type CrossingCrossword,
  type CrossingReaderAction,
} from './daily-crossword';
import { vocabulary } from './crossing-crossword.test-support';
import { crossingCellKey } from './crossing-play';
import type { CrosswordSolve, CrosswordXp } from './crossword-ports';
import type { XpAction } from './game-xp';

/**
 * An XP log that records every award under the XP log's key for the date, 15
 * XP each, and answers the solves it holds: the ones `synced` from another
 * device and the ones committed here.
 */
function fakeXp(synced: Readonly<Record<string, CrosswordSolve>> = {}) {
  const awards: XpAction[] = [];
  const solves = new Map(Object.entries(synced));
  let committed = 0;
  const xp: CrosswordXp = {
    crosswordSolveOn: (date) => solves.get(date),
    award: (action) => {
      awards.push(action);
      const key = `xp.daily-crossword-${action.source === 'daily-crossword' ? action.date : '?'}`;
      return {
        changes: new Map([[key, JSON.stringify(action)]]),
        amount: 15,
        commit: () => {
          committed += 1;
          if (action.source === 'daily-crossword')
            solves.set(action.date, {
              solveSeconds: action.solveSeconds,
              hinted: action.hinted ?? false,
            });
        },
      };
    },
  };
  return { xp, awards, committed: () => committed };
}

/** The Daily Crossword over fakes: its clock and schedule, the day turns and eligibility changes a test publishes. */
async function daily({
  records = new Map<string, string>(),
  start = '2026-11-04T09:00:00Z',
  under = vocabulary,
  on = ['game', 'dailyCrossword', 'crosswordSolveTime'],
  xp,
  analytics,
}: {
  records?: Map<string, string>;
  start?: string;
  under?: readonly Word[];
  on?: readonly FeatureSwitch[];
  xp?: CrosswordXp;
  analytics?: Pick<Analytics, 'track'>;
} = {}) {
  const userState = await openUserState({ port: createMemoryUserStatePort(records) });
  const time = fakeClock(start);
  const { schedule, advance } = testSchedule(time);
  const dayTurned = createSubject<LocalDate>();
  const eligibility: Subject<void> = createSubject();
  const words = { under };
  const crosswords = openDailyCrossword({
    entries: { wordsInRarityRange: () => Promise.resolve(words.under) },
    userState,
    clock: time.clock,
    schedule,
    dayTurned,
    eligibility,
    edition: {
      isFeatureEnabled: (feature) => on.includes(feature),
      languageTraits: testEdition().languageTraits,
    },
    ...(xp ? { xp } : {}),
    ...(analytics ? { analytics } : {}),
  });
  return { crosswords, time, advance, dayTurned, eligibility, words };
}

const open = async (options: Parameters<typeof daily>[0] = {}) =>
  (await daily(options)).crosswords.open();

const openOf = async (opening: Promise<Awaited<ReturnType<typeof open>>>) => {
  const it = await opening;
  if (it.kind !== 'open') throw new Error(`Expected the puzzle, got ${it.kind}`);
  return it.crossword;
};

/** Keeps the crossword on screen for this many seconds of its clock. */
async function count(
  crossword: CrossingCrossword,
  advance: (ms: number) => Promise<void>,
  seconds: number,
) {
  crossword.resume();
  await advance(seconds * 1000);
}

const opened = (options: Parameters<typeof daily>[0] = {}) => openOf(open(options));

/** Today's crossword with the clock it counts its Solve time by. */
async function timed(options: Parameters<typeof daily>[0] = {}) {
  const day = await daily(options);
  return { ...day, crossword: await openOf(day.crosswords.open()) };
}

/** Selects the Word of this index and traces these letters on its wheel, then releases. */
async function trace(crossword: CrossingCrossword, index: number, letters: readonly string[]) {
  const target = crossword.puzzle.words[index];
  if (!target) throw new Error('No such Word');
  const select: CrossingReaderAction = { type: 'select', place: target.start };
  await crossword.play(select);
  if (crossword.state.current !== index) await crossword.play(select);
  const used = new Set<number>();
  for (const letter of letters) {
    const tile = target.wheel.findIndex((candidate, i) => candidate === letter && !used.has(i));
    used.add(tile);
    await crossword.play({ type: 'extend', tile });
  }
  return crossword.play({ type: 'release' });
}

const solve = (crossword: CrossingCrossword, index: number) =>
  trace(crossword, index, crossword.puzzle.words[index]?.letters ?? []);

const filledCount = (crossword: CrossingCrossword) =>
  Object.values(crossword.state.cells).filter(({ kind }) => kind === 'filled').length;

describe('the crossing Daily Crossword', () => {
  it('is off while its Feature Switch is', async () => {
    expect(await open({ on: ['game'] })).toEqual({ kind: 'off' });
  });

  it('gives no-fill when the Words within the Rarity Range fill no pattern', async () => {
    expect(await open({ under: vocabulary.slice(0, 3) })).toEqual({ kind: 'no-fill' });
  });

  it('gives every reader the same puzzle on a date, and another the next day', async () => {
    const first = await opened();
    expect((await opened()).puzzle).toEqual(first.puzzle);
    const next = await opened({ start: '2026-11-05T09:00:00Z' });
    expect(next.puzzle.words.map(({ word }) => word.id)).not.toEqual(
      first.puzzle.words.map(({ word }) => word.id),
    );
    expect(first.state.words.every(({ kind }) => kind === 'open')).toBe(true);
  });

  it('keeps the filled cells, the solved Words and the seconds kept when the reader comes back the same day', async () => {
    const records = new Map<string, string>();
    const { crossword, advance } = await timed({ records });
    const [first] = crossword.puzzle.words;
    await count(crossword, advance, 7);
    await solve(crossword, 0);
    await count(crossword, advance, 5);
    await crossword.pause();
    expect(crossword.state.words[0]).toEqual({ kind: 'solved' });

    const again = await opened({ records, start: '2026-11-04T20:00:00Z' });
    expect(again.state.words[0]).toEqual({ kind: 'solved' });
    expect(again.state.words.filter(({ kind }) => kind === 'solved')).toHaveLength(1);
    expect(again.state.cells[crossingCellKey(first?.start ?? { row: 0, column: 0 })]).toEqual(
      crossword.state.cells[crossingCellKey(first?.start ?? { row: 0, column: 0 })],
    );
    expect(filledCount(again)).toBe(filledCount(crossword));
    expect(again.state).toMatchObject({ seconds: 12, hinted: false, trace: [] });
  });

  it('keeps a hint, its letter and `hinted` as it is asked, for the reader coming back the same day', async () => {
    const records = new Map<string, string>();
    const crossword = await opened({
      records,
      on: ['game', 'dailyCrossword', 'crosswordHint'],
    });
    expect(crossword.hint).toBe(true);
    await crossword.play({ type: 'hint' });
    expect(crossword.state.hinted).toBe(true);

    const again = await opened({ records, start: '2026-11-04T20:00:00Z' });
    expect(again.state.hinted).toBe(true);
    expect(again.state.cells).toEqual(crossword.state.cells);
  });

  it('writes nothing on a hint that fills no cell', async () => {
    const records = new Map<string, string>();
    const crossword = await opened({
      records,
      on: ['game', 'dailyCrossword', 'crosswordHint'],
    });
    await solve(crossword, 0);
    const first = crossword.puzzle.words[0];
    if (!first) throw new Error('No Word');
    await crossword.play({ type: 'select', place: first.start });
    if (crossword.state.current !== 0) await crossword.play({ type: 'select', place: first.start });
    records.delete('crossword.crossing');

    expect((await crossword.play({ type: 'hint' })).outcome).toEqual({ kind: 'nothing' });
    expect(records.has('crossword.crossing')).toBe(false);
  });

  it("keeps the progress with the puzzle's fingerprint: each Word's id, direction and start, then each pre-filled cell", async () => {
    const records = new Map<string, string>();
    const crossword = await opened({ records });
    await solve(crossword, 0);
    const { words, prefilled } = crossword.puzzle;
    const fingerprint = [
      ...words.map(
        ({ word: placed, direction, start }) =>
          `${placed.id} ${direction} ${String(start.row)}.${String(start.column)}`,
      ),
      ...prefilled.map(
        ({ place, letter }) => `${String(place.row)}.${String(place.column)}=${letter}`,
      ),
    ].join('\n');
    const kept: unknown = JSON.parse(records.get('crossword.crossing') ?? '{}');
    expect(kept).toMatchObject({ date: '2026-11-04', puzzle: fingerprint });
  });

  it('takes no hint while the Crossword Hint is off', async () => {
    const crossword = await opened();
    expect(crossword.hint).toBe(false);
    const before = crossword.state;
    expect(await crossword.play({ type: 'hint' })).toEqual({
      state: before,
      outcome: { kind: 'nothing' },
    });
  });

  it('keeps the seconds of a solve on the next reload, not the seconds on screen after', async () => {
    const records = new Map<string, string>();
    const { crossword, advance } = await timed({ records });
    await count(crossword, advance, 3);
    await solve(crossword, 0);
    await count(crossword, advance, 4);

    expect((await opened({ records })).state.seconds).toBe(3);
  });

  it('counts the Solve time on screen only, in whole seconds by its clock, and keeps it as it pauses', async () => {
    const records = new Map<string, string>();
    const { crossword, advance } = await timed({ records });
    await advance(60_000);
    expect(crossword.state.seconds).toBe(0);

    crossword.resume();
    await advance(5_600);
    expect(crossword.state.seconds).toBe(5);
    await crossword.pause();
    // Paused in the background or off its screen: the clock counts nothing.
    await advance(60_000);
    expect(crossword.state.seconds).toBe(5);
    expect((await opened({ records })).state.seconds).toBe(5);

    crossword.resume();
    await advance(3_000);
    await crossword.pause();
    expect((await opened({ records, start: '2026-11-04T20:00:00Z' })).state.seconds).toBe(8);
  });

  it('tells analytics of the solve without holding the next play back', async () => {
    const tracked: unknown[] = [];
    const analytics: Pick<Analytics, 'track'> = {
      // The network never answers.
      track: (...event) => {
        tracked.push(event);
        return new Promise<void>(() => undefined);
      },
    };
    const crossword = await opened({ analytics });
    for (let i = 0; i < crossword.puzzle.words.length; i += 1) await solve(crossword, i);
    await crossword.pause();

    expect(crossword.state.words.every(({ kind }) => kind === 'solved')).toBe(true);
    expect(tracked).toEqual([['dailyCrosswordSolved', { date: '2026-11-04', durationSeconds: 0 }]]);
  });

  it('tells analytics the whole seconds the solve took on screen, the time in the background left out', async () => {
    const tracked: unknown[] = [];
    const analytics: Pick<Analytics, 'track'> = {
      track: (...event) => {
        tracked.push(event);
        return Promise.resolve();
      },
    };
    const { crossword, advance } = await timed({ analytics });
    await count(crossword, advance, 40);
    await crossword.pause();
    // In the background: the clock counts nothing.
    await advance(600_000);
    await count(crossword, advance, 3.5);
    for (let i = 0; i < crossword.puzzle.words.length; i += 1) await solve(crossword, i);

    expect(tracked).toEqual([
      ['dailyCrosswordSolved', { date: '2026-11-04', durationSeconds: 43 }],
    ]);
  });

  it('tells analytics a solve with no duration while crosswordSolveTime is off', async () => {
    const tracked: unknown[] = [];
    const analytics: Pick<Analytics, 'track'> = {
      track: (...event) => {
        tracked.push(event);
        return Promise.resolve();
      },
    };
    const { crossword, advance } = await timed({ analytics, on: ['game', 'dailyCrossword'] });
    await count(crossword, advance, 9);
    for (let i = 0; i < crossword.puzzle.words.length; i += 1) await solve(crossword, i);

    expect(tracked).toEqual([['dailyCrosswordSolved', { date: '2026-11-04' }]]);
  });

  it('starts empty on a new date', async () => {
    const records = new Map<string, string>();
    const crossword = await opened({ records });
    await solve(crossword, 0);

    const tomorrow = await opened({ records, start: '2026-11-05T09:00:00Z' });
    expect(tomorrow.state.words.every(({ kind }) => kind === 'open')).toBe(true);
    expect(filledCount(tomorrow)).toBe(0);
    expect(tomorrow.state.seconds).toBe(0);
  });

  it('opens the begun crossword after a restart the same day whatever Words are eligible, with its cells, solved Words, hint and seconds', async () => {
    const records = new Map<string, string>();
    const { crossword, advance } = await timed({
      records,
      on: ['game', 'dailyCrossword', 'crosswordSolveTime', 'crosswordHint'],
    });
    await solve(crossword, 0);
    await crossword.play({ type: 'hint' });
    await count(crossword, advance, 9);
    await crossword.pause();

    const restarted = await opened({
      records,
      start: '2026-11-04T20:00:00Z',
      under: [...vocabulary, word('w_newt2', { lemma: 'kiwi' })],
      on: ['game', 'dailyCrossword', 'crosswordSolveTime', 'crosswordHint'],
    });
    expect(restarted.puzzle).toEqual(crossword.puzzle);
    expect(restarted.progress).toBe('started');
    expect(restarted.state.cells).toEqual(crossword.state.cells);
    expect(restarted.state.words).toEqual(crossword.state.words);
    expect(restarted.state).toMatchObject({ seconds: 9, hinted: true });
  });

  it('opens a solved crossword after a restart the same day whatever Words are eligible', async () => {
    const records = new Map<string, string>();
    const crossword = await opened({ records });
    for (const index of crossword.puzzle.words.keys()) await solve(crossword, index);
    expect(crossword.progress).toBe('solved');

    const restarted = await opened({
      records,
      under: [...vocabulary, word('w_newt2', { lemma: 'kiwi' })],
    });
    expect(restarted.puzzle).toEqual(crossword.puzzle);
    expect(restarted.progress).toBe('solved');
  });

  it('reads a progress record kept without its puzzle as before: another puzzle the same day starts empty', async () => {
    const records = new Map<string, string>();
    const { crossword, advance } = await timed({ records });
    await solve(crossword, 0);
    await count(crossword, advance, 9);
    await crossword.pause();
    const { board: _board, ...older } = JSON.parse(
      records.get('crossword.crossing') ?? '{}',
    ) as Record<string, unknown>;
    records.set('crossword.crossing', JSON.stringify(older));

    const same = await opened({ records });
    expect(same.puzzle).toEqual(crossword.puzzle);
    expect(same.state.seconds).toBe(9);

    const other = await opened({
      records,
      under: [...vocabulary, word('w_newt2', { lemma: 'kiwi' })],
    });
    expect(other.puzzle).not.toEqual(crossword.puzzle);
    expect(other.state.words.every(({ kind }) => kind === 'open')).toBe(true);
    expect(filledCount(other)).toBe(0);
    expect(other.state.seconds).toBe(0);
  });

  it('lets an untouched crossword follow the eligible Words after a restart, its seconds kept or not', async () => {
    const records = new Map<string, string>();
    const { crossword, advance } = await timed({ records });
    await count(crossword, advance, 4);
    await crossword.pause();

    const other = await opened({
      records,
      under: [...vocabulary, word('w_newt2', { lemma: 'kiwi' })],
    });
    expect(other.puzzle).not.toEqual(crossword.puzzle);
    expect(other.progress).toBe('untouched');
  });

  it("starts the next local day's crossword after a restart, not the begun one of the day before", async () => {
    const records = new Map<string, string>();
    const crossword = await opened({ records });
    await solve(crossword, 0);

    const tomorrow = await opened({
      records,
      start: '2026-11-05T09:00:00Z',
      under: [...vocabulary, word('w_newt2', { lemma: 'kiwi' })],
    });
    expect(tomorrow.puzzle.date).toBe('2026-11-05');
    expect(tomorrow.progress).toBe('untouched');
    expect(filledCount(tomorrow)).toBe(0);
  });

  it('writes nothing on a miss or a move, only on a solve, and says which it was', async () => {
    const records = new Map<string, string>();
    const crossword = await opened({ records });
    const [first] = crossword.puzzle.words;
    expect((await crossword.play({ type: 'next' })).outcome).toEqual({ kind: 'nothing' });
    const backwards = [...(first?.letters ?? [])].reverse();
    expect((await trace(crossword, 0, backwards)).outcome).toEqual({
      kind: 'miss',
      letters: backwards,
    });
    expect(crossword.state.words[0]).toEqual({ kind: 'open' });
    expect(records.has('crossword.crossing')).toBe(false);

    expect((await solve(crossword, 0)).outcome).toEqual({ kind: 'hit' });
    expect(records.has('crossword.crossing')).toBe(true);
  });

  it("answers today's solve: none while a Word is open, this device's own with no time while the XP log holds none", async () => {
    const crossword = await opened({ on: ['game', 'dailyCrossword'] });
    expect(crossword.solve).toBeUndefined();
    for (let i = 0; i < crossword.puzzle.words.length; i += 1) await solve(crossword, i);
    expect(crossword.solve).toEqual({ solveSeconds: undefined, hinted: false });
  });

  it("answers today's solve by the XP log's record once it is written", async () => {
    const { xp } = fakeXp();
    const { crossword, advance } = await timed({ xp });
    await count(crossword, advance, 12);
    for (let i = 0; i < crossword.puzzle.words.length; i += 1) await solve(crossword, i);
    expect(crossword.solve).toEqual({ solveSeconds: 12, hinted: false });
  });

  it('answers a solve synced from another device and stops the Solve time there', async () => {
    const { xp } = fakeXp({ '2026-11-04': { solveSeconds: 95, hinted: true } });
    const { crossword, advance } = await timed({ xp });
    expect(crossword.state.words.every(({ kind }) => kind === 'open')).toBe(true);
    expect(crossword.solve).toEqual({ solveSeconds: 95, hinted: true });
    expect(crossword.progress).toBe('solved');
    await count(crossword, advance, 5);
    expect(crossword.state.seconds).toBe(0);
  });

  it("tells the card's progress: untouched, started once a letter is in, solved", async () => {
    const crossword = await opened({ on: ['game', 'dailyCrossword', 'crosswordHint'] });
    expect(crossword.progress).toBe('untouched');
    await crossword.play({ type: 'next' });
    expect(crossword.progress).toBe('untouched');
    await crossword.play({ type: 'hint' });
    expect(crossword.progress).toBe('started');
    for (let i = 0; i < crossword.puzzle.words.length; i += 1) await solve(crossword, i);
    expect(crossword.progress).toBe('solved');
  });

  it('appends the Daily Crossword XP of the date once when every Word is solved, in the write that keeps the solve', async () => {
    const records = new Map<string, string>();
    const { xp, awards, committed } = fakeXp();
    const { crossword, advance } = await timed({ records, xp });
    for (let i = 0; i < crossword.puzzle.words.length - 1; i += 1) await solve(crossword, i);
    expect(awards).toEqual([]);
    expect(records.has('xp.daily-crossword-2026-11-04')).toBe(false);

    await solve(crossword, crossword.puzzle.words.length - 1);
    expect(crossword.state.words.every(({ kind }) => kind === 'solved')).toBe(true);
    expect(awards).toEqual([{ source: 'daily-crossword', date: '2026-11-04', solveSeconds: 0 }]);
    expect(committed()).toBe(1);
    expect(records.has('xp.daily-crossword-2026-11-04')).toBe(true);

    await count(crossword, advance, 1);
    const again = await opened({ records, xp, start: '2026-11-04T20:00:00Z' });
    expect(again.state.words.every(({ kind }) => kind === 'solved')).toBe(true);
    await again.play({ type: 'release' });
    expect(awards).toHaveLength(1);
  });
  it('awards the solve with the Solve time ticked so far and the hint flag of the kept progress', async () => {
    const records = new Map<string, string>();
    const { xp, awards } = fakeXp();
    const { crossword, advance } = await timed({ records, xp });
    await count(crossword, advance, 40);
    await solve(crossword, 0);
    // The Crossword Hint marks the kept progress; the solve carries the mark.
    const kept = JSON.parse(records.get('crossword.crossing') ?? '{}') as Record<string, unknown>;
    records.set('crossword.crossing', JSON.stringify({ ...kept, hinted: true }));

    const { crossword: again, advance: advanceAgain } = await timed({ records, xp });
    await count(again, advanceAgain, 2);
    for (let i = 1; i < again.puzzle.words.length; i += 1) await solve(again, i);
    expect(awards).toEqual([
      { source: 'daily-crossword', date: '2026-11-04', solveSeconds: 42, hinted: true },
    ]);
  });

  it('records no time with crosswordSolveTime off: a tick changes nothing and the solve carries no seconds', async () => {
    const { xp, awards } = fakeXp();
    const { crossword, advance } = await timed({ xp, on: ['game', 'dailyCrossword'] });
    await count(crossword, advance, 9);
    expect(crossword.state.seconds).toBe(0);
    for (let i = 0; i < crossword.puzzle.words.length; i += 1) await solve(crossword, i);
    expect(awards).toEqual([{ source: 'daily-crossword', date: '2026-11-04' }]);
  });
});

describe('the Daily Crossword of the day', () => {
  it('gives every caller the same crossword until the local day turns, then the next day’s', async () => {
    const { crosswords, time, dayTurned } = await daily();
    const today = await openOf(crosswords.open());
    expect(await openOf(crosswords.open())).toBe(today);
    let told = 0;
    crosswords.subscribe(() => {
      told += 1;
    });

    time.set('2026-11-05T09:00:00Z');
    await dayTurned.publish(parseLocalDate('2026-11-05'));
    expect(told).toBe(1);
    const tomorrow = await openOf(crosswords.open());
    expect(tomorrow).not.toBe(today);
    expect(tomorrow.puzzle.date).toBe('2026-11-05');
  });

  it('keeps its crossword as the eligible Words change while they fill the same one', async () => {
    const { crosswords, eligibility } = await daily();
    const today = await openOf(crosswords.open());
    let told = 0;
    crosswords.subscribe(() => {
      told += 1;
    });

    await eligibility.publish();
    expect(told).toBe(1);
    expect(await openOf(crosswords.open())).toBe(today);
  });

  it('lets an untouched crossword follow the eligible Words once they fill another', async () => {
    const { crosswords, eligibility, words } = await daily();
    const today = await openOf(crosswords.open());

    words.under = [...vocabulary, word('w_newt2', { lemma: 'kiwi' })];
    await eligibility.publish();
    const other = await openOf(crosswords.open());
    expect(other.puzzle).not.toEqual(today.puzzle);
    expect(other.progress).toBe('untouched');
  });

  it('keeps the crossword the reader has begun as the eligible Words change, until the local day turns', async () => {
    const { crosswords, eligibility, words, time, dayTurned } = await daily();
    const today = await openOf(crosswords.open());
    await solve(today, 0);
    const state = today.state;

    words.under = [...vocabulary, word('w_newt2', { lemma: 'kiwi' })];
    await eligibility.publish();
    const after = await openOf(crosswords.open());
    expect(after).toBe(today);
    expect(after.progress).toBe('started');
    expect(after.state).toBe(state);

    time.set('2026-11-05T09:00:00Z');
    await dayTurned.publish(parseLocalDate('2026-11-05'));
    const tomorrow = await openOf(crosswords.open());
    expect(tomorrow.puzzle.date).toBe('2026-11-05');
    expect(tomorrow.progress).toBe('untouched');
  });

  it('keeps a solved crossword as the eligible Words change', async () => {
    const { xp } = fakeXp({ '2026-11-04': { solveSeconds: 30, hinted: false } });
    const { crosswords, eligibility, words } = await daily({ xp });
    const today = await openOf(crosswords.open());
    expect(today.progress).toBe('solved');

    words.under = [...vocabulary, word('w_newt2', { lemma: 'kiwi' })];
    await eligibility.publish();
    expect(await openOf(crosswords.open())).toBe(today);
  });

  it('tells its subscribers at the next local midnight by its clock, with no day turned', async () => {
    // 09:00 UTC is 11:00 in Kyiv: its midnight is 13 hours on.
    const { crosswords, advance } = await daily();
    const today = await openOf(crosswords.open());
    let told = 0;
    const stop = crosswords.subscribe(() => {
      told += 1;
    });

    await advance(13 * 3_600_000 - 1);
    expect(told).toBe(0);
    expect(await openOf(crosswords.open())).toBe(today);
    await advance(1);
    expect(told).toBe(1);
    const tomorrow = await openOf(crosswords.open());
    expect(tomorrow.puzzle.date).toBe('2026-11-05');

    await advance(24 * 3_600_000);
    expect(told).toBe(2);
    stop();
    await advance(24 * 3_600_000);
    expect(told).toBe(2);
  });

  it('keeps telling a subscriber at midnight once another stops, and stops the timer with the last one', async () => {
    const { crosswords, advance } = await daily();
    const told = { first: 0, second: 0 };
    const stopFirst = crosswords.subscribe(() => {
      told.first += 1;
    });
    const stopSecond = crosswords.subscribe(() => {
      told.second += 1;
    });

    stopFirst();
    await advance(13 * 3_600_000);
    expect(told).toEqual({ first: 0, second: 1 });

    stopSecond();
    const again = crosswords.subscribe(() => {
      told.first += 1;
    });
    await advance(24 * 3_600_000);
    expect(told).toEqual({ first: 1, second: 1 });
    again();
  });

  it('tells its subscribers as the reader leaves a crossword they touched, and not one left untouched', async () => {
    const crossword = await opened();
    let told = 0;
    crossword.subscribe(() => {
      told += 1;
    });

    crossword.leave();
    expect(told).toBe(0);

    await crossword.play({ type: 'extend', tile: 0 });
    const before = told;
    crossword.leave();
    expect(told).toBe(before + 1);
  });

  it('tells its subscribers of each move, miss and solve, never of a second counted', async () => {
    const { crossword, advance } = await timed();
    let told = 0;
    crossword.subscribe(() => {
      told += 1;
    });
    crossword.resume();
    await advance(5_000);
    expect(told).toBe(0);

    await crossword.play({ type: 'next' });
    expect(told).toBe(1);
    await solve(crossword, 0);
    expect(told).toBeGreaterThan(1);
  });

  it('holds a miss until the current Word changes by «next», a tap or a solve, and until the reader leaves', async () => {
    const crossword = await opened();
    const miss = async (index: number) => {
      const target = crossword.puzzle.words[index];
      if (target === undefined) throw new Error('No such Word');
      const decoy = target.wheel.find((letter) => !target.letters.includes(letter)) ?? '';
      await trace(crossword, index, [decoy, ...target.letters.slice(1)]);
      expect(crossword.miss?.letters).toEqual([decoy, ...target.letters.slice(1)]);
    };

    await miss(0);
    const first = crossword.miss;
    await crossword.play({ type: 'extend', tile: 0 });
    expect(crossword.miss).toBe(first);
    await crossword.play({ type: 'stepBack' });
    await crossword.play({ type: 'next' });
    expect(crossword.miss).toBeUndefined();

    await miss(1);
    const again = crossword.miss?.key ?? 0;
    await miss(1);
    expect(crossword.miss?.key).toBe(again + 1);
    await crossword.play({
      type: 'select',
      place: crossword.puzzle.words[0]?.start ?? { row: 0, column: 0 },
    });
    expect(crossword.miss).toBeUndefined();

    await miss(0);
    await solve(crossword, 0);
    expect(crossword.miss).toBeUndefined();

    await miss(1);
    crossword.leave();
    expect(crossword.miss).toBeUndefined();
  });

  it('says the reader touched the wheel from the first trace on its screen until they leave it', async () => {
    const crossword = await opened();
    expect(crossword.touched).toBe(false);
    await crossword.play({ type: 'next' });
    expect(crossword.touched).toBe(false);
    await crossword.play({ type: 'extend', tile: 0 });
    expect(crossword.touched).toBe(true);
    crossword.leave();
    expect(crossword.touched).toBe(false);
  });
});

describe('the crossing Daily Crossword of the composition', () => {
  const time = fakeClock('2026-11-04T09:00:00Z');
  const { schedule, advance } = testSchedule(time);

  async function app(on: readonly FeatureSwitch[], records = new Map<string, string>()) {
    return openComposition({
      content: createMemoryContentPort({
        categories: [{ id: 'test', displayName: 'Test', description: 'Test.', tone: 'loud' }],
        words: vocabulary,
      }),
      edition: testEdition({ isFeatureEnabled: (feature) => on.includes(feature) }),
      userState: await openUserState({ port: createMemoryUserStatePort(records) }),
      clock: time.clock,
      schedule,
      random: seededRandom(7),
    });
  }

  it("turns to the next local day's crossword once the composition resumes after midnight", async () => {
    const composition = await app(['game', 'dailyCrossword']);
    const today = await composition.dailyCrossword.open();
    if (today.kind !== 'open') throw new Error(`Expected the puzzle, got ${today.kind}`);
    let told = 0;
    composition.dailyCrossword.subscribe(() => {
      told += 1;
    });

    time.set('2026-11-05T09:00:00Z');
    try {
      await composition.resume();
      const tomorrow = await composition.dailyCrossword.open();
      if (tomorrow.kind !== 'open') throw new Error(`Expected the puzzle, got ${tomorrow.kind}`);
      expect(told).toBeGreaterThan(0);
      expect(tomorrow.crossword.puzzle.date).toBe('2026-11-05');
    } finally {
      time.set('2026-11-04T09:00:00Z');
    }
  });

  it('opens none while the Daily Crossword is off, no older crossword in its place', async () => {
    expect(await (await app(['game'])).dailyCrossword.open()).toEqual({ kind: 'off' });
  });

  it('opens the puzzle of the Words within the Rarity Range, which a solve plays', async () => {
    const composition = await app(['game', 'dailyCrossword']);
    const opening = await composition.dailyCrossword.open();
    if (opening.kind !== 'open') throw new Error(`Expected the puzzle, got ${opening.kind}`);
    const ids = vocabulary.map(({ id }) => id);
    for (const { word: placed } of opening.crossword.puzzle.words) expect(ids).toContain(placed.id);
    const before = opening.crossword.state.words.filter(({ kind }) => kind === 'solved').length;
    await solve(opening.crossword, opening.crossword.state.current);
    expect(opening.crossword.state.words.filter(({ kind }) => kind === 'solved').length).toBe(
      before + 1,
    );
  });

  it('opens over the typed crossword record of an older app and leaves it as it was (ADR 0013)', async () => {
    const typed = '{"date":"2026-11-04","letters":{"0,1":"п"}}';
    const records = new Map([['crossword.progress', typed]]);
    const composition = await app(['game', 'dailyCrossword'], records);
    const opening = await composition.dailyCrossword.open();
    if (opening.kind !== 'open') throw new Error(`Expected the puzzle, got ${opening.kind}`);
    expect(Object.values(opening.crossword.state.cells).some(({ kind }) => kind === 'filled')).toBe(
      false,
    );

    await solve(opening.crossword, opening.crossword.state.current);
    expect(records.has('crossword.crossing')).toBe(true);
    expect(records.get('crossword.progress')).toBe(typed);
  });

  it('reads the Solve time and the hint of a solve back on another device with the synced records', async () => {
    const on: FeatureSwitch[] = ['game', 'dailyCrossword', 'crosswordSolveTime', 'xpLog'];
    const records = new Map<string, string>();
    const first = await app(on, records);
    const opening = await first.dailyCrossword.open();
    if (opening.kind !== 'open') throw new Error(`Expected the puzzle, got ${opening.kind}`);
    await count(opening.crossword, advance, 95);
    for (let i = 0; i < opening.crossword.puzzle.words.length; i += 1)
      await solve(opening.crossword, i);
    expect(first.xpLog.crosswordSolveOn('2026-11-04')).toEqual({ solveSeconds: 95, hinted: false });

    // The XP log record syncs by id; the other device holds none of the device's own progress.
    const synced = new Map([...records].filter(([id]) => id.startsWith('xp.')));
    const other = await app(on, synced);
    expect(other.xpLog.crosswordSolveOn('2026-11-04')).toEqual({ solveSeconds: 95, hinted: false });
    const there = await other.dailyCrossword.open();
    if (there.kind !== 'open') throw new Error(`Expected the puzzle, got ${there.kind}`);
    expect(there.crossword.solve).toEqual({ solveSeconds: 95, hinted: false });
  });
});
