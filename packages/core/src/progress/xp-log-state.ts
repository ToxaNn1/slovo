import type { DailyGoal } from '@slovo/contracts';

import type { LevelState } from './levels';

/** The Daily Goal of a local day and whether the day met it. */
export interface DailyGoalState {
  /**
   * The Words to See on the day: the last goal set on or before it. A past
   * day before any goal in Words holds the goal in XP of ADR 0066 instead.
   */
  readonly goal: DailyGoal;
  /** Whether the day's Words Seen reached the goal in force at some moment of the day: a day met stays met. */
  readonly met: boolean;
}

/** Today's Daily Goal, with the Words Seen today. */
export interface TodaysDailyGoal extends DailyGoalState {
  /** The Words Seen today, in the clock's time zone. */
  readonly seen: number;
}

/**
 * This week's Weekly Goal (ADR 0244): the Words to See from Monday to Sunday,
 * the Words Seen so far this week, and whether they reached it.
 */
export interface WeeklyGoalState {
  readonly goal: DailyGoal;
  readonly seen: number;
  readonly met: boolean;
}

/** One local day as the XP log derives it. */
export interface XpDay {
  /** The XP earned on the day. */
  readonly xp: number;
  /** The day's Daily Goal; `null` before the reader set one, or while the Daily Goal is off. */
  readonly dailyGoal: DailyGoalState | null;
}

/** What the XP log hands over: the XP derived from its records, never stored. */
export interface XpLogState {
  /** All XP ever earned in this Edition. */
  readonly total: number;
  /** The XP earned today, in the clock's time zone. */
  readonly today: number;
  /** The Level the total reaches, while the Edition's `levels` Feature Switch is on (ADR 0066). */
  readonly level: LevelState | undefined;
  /** Today's Daily Goal and whether it is met; `null` before the reader set one, or while the Daily Goal is off. */
  readonly dailyGoal: TodaysDailyGoal | null;
  /**
   * This week's Weekly Goal; `null` while none is in force, or while the
   * Daily Goal is off. A Weekly Goal in force leaves `dailyGoal` `null`, as
   * its record sets the Daily Goal to none (ADR 0244).
   */
  readonly weeklyGoal: WeeklyGoalState | null;
}

/** What the XP log holds by local date `YYYY-MM-DD`, for the Active Days and the Streak. */
export interface XpLogDays {
  /** The local date the log was last derived for as today: the date of `state`'s today, till the day change reaches it. */
  readonly date: string;
  /** The XP earned on each local date that has any. */
  readonly byDate: ReadonlyMap<string, number>;
  /**
   * The Active Days the log makes: a day with a Daily Goal once
   * it is met, a day without one with at least 5 XP.
   */
  readonly active: ReadonlySet<string>;
  /** The missed local dates a consumed Streak freeze covers, the Streak returns' included. */
  readonly frozen: ReadonlySet<string>;
  /** The missed local dates a Streak return covers (ADR 0244). */
  readonly returned: ReadonlySet<string>;
  /**
   * The Breaks: the days each covers by the local date it starts on, cut at
   * the day a Break ended early; a Break ended on its first day
   * covers none and is left out.
   */
  readonly breaks: ReadonlyMap<string, number>;
  /**
   * The days the Breaks pause the Streak on, by the local date each pause
   * starts: a Break started on a day already an Active Day pauses its days
   * from the day after, so that day keeps counting.
   */
  readonly paused: ReadonlyMap<string, number>;
}

/**
 * What a change of the XP log came from: the reader setting the Daily Goal
 * (`daily-goal-set`), which may make today an Active Day but is no learning
 * action, the records read again after a change outside the composition
 * (`read-again`, ADR 0237), which celebrates nothing another device reached,
 * or anything else (`other`).
 */
export type XpLogChange = 'daily-goal-set' | 'progress-reset' | 'read-again' | 'other';
