import { todayKey } from '../local-date';
import type { Clock } from '../ports';
import type { XpRecord } from './records';
import type { KeptRecord, XpLogFold } from './xp-log-fold';
import type { XpLogRecords } from './xp-log-records';
import type { DailyGoalState, XpDay } from './xp-log-state';

/** Each local day's XP and Daily Goal, read off the XP log. */
export interface DailyGoalDays {
  readonly dayOf: (date: string) => XpDay;
  /** The id of the `goal-met` record of a local date. */
  readonly metId: (date: string) => string;
}

export function dailyGoalDays({
  goalOn,
  clock,
  log,
}: {
  /** Whether the Daily Goal's Feature Switch is on. */
  goalOn: boolean;
  clock: Clock;
  log: Pick<XpLogRecords, 'records' | 'folded' | 'scoped'>;
}): DailyGoalDays {
  const metId = (date: string) => log.scoped(`goal-met-${date}`);

  function dailyGoalOf(date: string): DailyGoalState | null {
    const goal = log.folded.goalOf(date);
    return goal === undefined ? null : { goal, met: log.records.has(metId(date)) };
  }

  /** Whether a `word-goal` record, «Без цілі» included, was set on or before the local date. */
  const wordGoalSetBy = (date: string) => {
    const first = log.folded.wordGoals[0];
    return first !== undefined && first.date <= date;
  };

  /**
   * A past day with no goal in Words but a goal in XP from before Words
   * counted: met, as it was then, once the day's XP reached the
   * goal in force at that moment, the last `daily-goal` set before the day
   * or that day. `undefined` without such a goal.
   */
  function xpGoalOf(
    date: string,
    ofDay: readonly KeptRecord[],
    count: (record: Extract<XpRecord, { kind: 'xp' }>) => number,
  ): DailyGoalState | undefined {
    let before: XpLogFold['xpGoals'][number] | undefined;
    for (const record of log.folded.xpGoals) {
      if (
        record.date < date &&
        (before === undefined ||
          record.date > before.date ||
          (record.date === before.date && record.at > before.at))
      )
        before = record;
    }
    let goal = before?.goal;
    let xp = 0;
    let met = false;
    for (const { record } of ofDay) {
      if (record.kind === 'xp') xp += count(record);
      else if (record.kind === 'daily-goal') goal = record.goal;
      if (goal !== undefined && xp >= goal) met = true;
    }
    return goal === undefined ? undefined : { goal, met };
  }

  function dayOf(date: string): XpDay {
    const { folded } = log;
    const { count } = folded.counter();
    const ofDay = folded.ofDate.get(date) ?? [];
    const dailyGoal =
      goalOn && date < todayKey(clock) && !wordGoalSetBy(date)
        ? (xpGoalOf(date, ofDay, folded.counter().count) ?? null)
        : dailyGoalOf(date);
    let xp = 0;
    for (const { record } of ofDay) if (record.kind === 'xp') xp += count(record);
    return { xp, dailyGoal };
  }

  return { dayOf, metId };
}
