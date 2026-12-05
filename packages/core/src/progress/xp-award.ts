import type { XpTable } from '@slovo/contracts';

import { todayKey } from '../local-date';
import type { Clock } from '../ports';
import type { CrosswordSolve } from '../game/crossword-ports';
import type { XpAction, XpAward } from '../game/game-xp';
import { NOTHING_STAGED } from '../user-state/staged-write';
import { xpEntryOf } from './xp-entry';
import type { XpLogRecords } from './xp-log-records';
import type { XpLogWrites } from './xp-log-writes';

/** The award of an action that earns nothing: no change to write, nothing to make in memory. */
export const NOTHING_EARNED: XpAward = { ...NOTHING_STAGED, amount: 0 };

/**
 * The XP an action earns by the Edition's XP table, with the Review XP
 * already earned today, which the table's daily cap bounds.
 */
function amountOf(table: XpTable, action: XpAction, reviewToday: number): number {
  switch (action.source) {
    case 'game-round':
      return table.round;
    case 'game-finished':
      return action.played > 0 && action.right / action.played >= table.finishedGameShare
        ? table.finishedGame
        : 0;
    case 'game-best':
      return table.bestResult;
    case 'daily-crossword':
      return table.dailyCrossword;
    case 'review-answer':
      return Math.max(0, Math.min(table.reviewAnswer, table.reviewDailyCap - reviewToday));
    case 'quick-question':
      return table.quickQuestion;
  }
}

/** The id of the Daily Crossword's record of a date: one solve a day. */
const crosswordIdOf = (date: string) => `daily-crossword-${date}`;

/**
 * The id of the action's record. The Daily Crossword of a date has one, and
 * so has the Review answer of an Entry on `today`, so a second award is
 * refused, after a restart too, and two devices' awards merge into one
 * record; any other action's id is new, made by `newId`. The Review answer's
 * is `scoped`, so the answer earns again after a Progress reset the same day.
 * The Daily Crossword's is not: a reset leaves the crossword solved, and it
 * stays one solve a day.
 */
function fixedIdOf(
  action: XpAction,
  today: string,
  scoped: (id: string) => string,
): string | undefined {
  if (action.source === 'daily-crossword') return crosswordIdOf(action.date);
  if (action.source === 'review-answer') return scoped(`review-answer-${today}-${action.entryId}`);
  return undefined;
}

/** The XP the learning actions earn into the log, and what the XP records tell back. */
export interface XpAwards {
  award(action: XpAction): XpAward;
  crosswordSolveOn(date: string): CrosswordSolve | undefined;
  reachedOn(total: number): string | undefined;
}

export function xpAwards({
  on,
  table,
  clock,
  log,
  writes,
}: {
  /** Whether the XP log's Feature Switch is on: off, an action earns nothing. */
  on: boolean;
  table: XpTable;
  clock: Clock;
  log: XpLogRecords;
  writes: Pick<XpLogWrites, 'stage'>;
}): XpAwards {
  function award(action: XpAction): XpAward {
    // One reading of the clock: the fixed id and the record name the local date of the record's instant.
    const at = clock.now();
    const today = todayKey({ now: () => at, timeZone: () => clock.timeZone() });
    const fixedId = fixedIdOf(action, today, log.scoped);
    if (!on || (fixedId !== undefined && log.records.has(fixedId))) return NOTHING_EARNED;
    // The Review XP of the record's own day, not of the day the log was last derived on.
    const amount = amountOf(table, action, log.folded.reviewXpOf(today));
    if (amount === 0) return NOTHING_EARNED;
    const id = fixedId ?? log.newId(at);
    const record = xpEntryOf({
      ...action,
      kind: 'xp',
      date: today,
      at: at.toISOString(),
      amount,
    });
    return { ...writes.stage(new Map([[id, record]])), amount };
  }

  function crosswordSolveOn(date: string): CrosswordSolve | undefined {
    const record = log.records.get(crosswordIdOf(date));
    if (record?.kind !== 'xp' || record.source !== 'daily-crossword') return undefined;
    return { solveSeconds: record.solveSeconds, hinted: record.hinted ?? false };
  }

  function reachedOn(total: number): string | undefined {
    let sum = 0;
    const { folded } = log;
    // Each record counts what `derive` counts it, so a Review answer past the cap reaches nothing.
    const { count } = folded.counter();
    const inTime = [...log.records.values()].sort((a, b) => a.at.localeCompare(b.at));
    for (const record of inTime) {
      if (record.kind !== 'xp' || !folded.counts(record)) continue;
      sum += count(record);
      if (sum >= total) return record.date;
    }
    return undefined;
  }

  return { award, crosswordSolveOn, reachedOn };
}
