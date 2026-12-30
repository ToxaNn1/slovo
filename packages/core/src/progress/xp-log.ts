import type { DailyGoal } from '@slovo/contracts';

import { todayKey } from '../local-date';
import type { Clock, Random } from '../ports';
import type { Analytics } from '../analytics/analytics';
import type { Edition } from '../edition/edition';
import type { EntryRows } from '../entries/entry-row';
import type { History, Seen } from '../saved/history';
import type { CrosswordSolve } from '../game/crossword-ports';
import type { XpAction, XpAward } from '../game/game-xp';
import type { LocalDate } from '../local-date';
import type { Subject } from '../subject';
import type { StagedPiece } from '../user-state/staged-write';
import type { ReadsAgain } from '../read-again';
import type { UserState } from '../user-state/user-state';
import type { LevelState } from './levels';
import { dailyGoalDays } from './daily-goal-days';
import { dailyGoalWords } from './daily-goal-words';
import { progressReset } from './progress-reset';
import { streakAndBadgeRecords } from './streak-and-badge-records';
import { wordsSeenToday } from './words-seen-today';
import { xpAwards } from './xp-award';
import { readXpLog } from './xp-days';
import type { ResetMarker, XpLogMilestones, XpLogRules } from './xp-log-fold';
import { xpLogChanges } from './xp-log-changes';
import { xpLogRecords } from './xp-log-records';
import type { XpDay, XpLogChange, XpLogDays, XpLogState } from './xp-log-state';
import { xpLogWrites } from './xp-log-writes';

export type { XpDay, XpLogChange, XpLogDays, XpLogState } from './xp-log-state';

export type { ResetMarker, XpLogMilestones };
export type { CrosswordSolve };

/**
 * The XP log (ADR 0066): an append-only log of the XP each learning action
 * earned and of the Daily Goals set, kept per Edition, which the total,
 * today's XP and each day's goal state are derived from.
 * The amounts and the Review cap come from the Edition's XP table; the log
 * syncs as a union by record id, so two devices agree and no record doubles.
 * The Daily Crossword of a date earns once, Review answers count up to
 * the cap a day, and a Word Seen for the first time earns once, up to the
 * day's Daily Goal, however many devices' records merge.
 */
export interface XpLog {
  /** The XP as it stands, in memory for the session. */
  readonly state: XpLogState;
  /** The XP and the freezes by local date, in memory for the session. */
  readonly days: XpLogDays;
  /** The record the action appends, for another write; empty when it earns nothing. */
  award(action: XpAction): XpAward;
  /**
   * The freeze-consumed records that cover the missed local dates, for another
   * write. A date has one such record by its id, so two devices that cover the
   * same day merge into one.
   */
  freeze(dates: readonly string[]): StagedPiece;
  /**
   * The record of a Streak return that covers the missed local date, for
   * another write (ADR 0244): a freeze record under a return's id made of that
   * date, so two devices that return the same Streak merge into one record.
   */
  returnStreak(missed: string): StagedPiece;
  /**
   * The Break-started record of a Break of `days` from today, for another
   * write. A date has one such record by its id, so two devices that start a
   * Break on the same day merge into one.
   */
  startBreak(days: number): StagedPiece;
  /**
   * The record that ends the Break starting on `start` today, for another
   * write: the Break covers the days before today only. A Break has
   * one such record by its id; of two from two devices the earlier day holds.
   */
  endBreak(start: string): StagedPiece;
  /** What the Badges are evaluated against, in memory for the session. */
  readonly milestones: XpLogMilestones;
  /**
   * The Badge-earned records of the Badges, for another write. A Badge has one
   * such record by its id, so two devices that earn it merge into one, and an
   * earned Badge is never earned again or removed.
   */
  earn(badges: readonly string[]): StagedPiece;
  /** The record of a Game Round answered wrong in `mode`, for another write; it earns no XP. */
  answeredWrong(mode: string): StagedPiece;
  /**
   * The Badge-opened record of a Badge, for another write. A Badge
   * has one such record by its id, so two devices that open it merge into one.
   */
  open(badge: string): StagedPiece;
  /** The local date (`YYYY-MM-DD`) the total XP first reached `total`, if it has. */
  reachedOn(total: number): string | undefined;
  /**
   * The Daily Crossword solve of a local date `YYYY-MM-DD`, if it is solved:
   * its Solve time in seconds, if one was kept, and whether the Crossword
   * Hint was used. A solve recorded before them reads as no time and no
   * hint.
   */
  crosswordSolveOn(date: string): CrosswordSolve | undefined;
  /**
   * An Entry becoming Seen, for the write that keeps its Seen mark and its
   * History entry: the Seen-Word XP of a Word Seen for the first time, up to
   * the day's Daily Goal, and today's goal met once the Words Seen reach it.
   * No state keeps the Entry Seen without them.
   */
  seen(seen: Pick<Seen, 'entryId' | 'seenAt'>): Promise<StagedPiece>;
  /**
   * Calls `listener` after each change of the XP, with what it came from, and
   * once for each Entry that became Seen. Returns the call that stops it.
   */
  subscribe(listener: (change: XpLogChange) => void): () => void;
  /** The XP and the Daily Goal of a local date `YYYY-MM-DD`: a past day keeps the goal it had. */
  dayOf(date: string): XpDay;
  /**
   * Sets the Daily Goal from today on, or turns it off with `null` («Без
   * цілі»): today's goal changes, a day already met stays met, and the
   * earlier days keep theirs. The Words Seen today while no goal was in force
   * earn their Seen-Word XP with it, up to the goal (CONTEXT.md, XP). Nothing while
   * the Daily Goal is off.
   */
  setDailyGoal(goal: DailyGoal | null): Promise<void>;
  /**
   * Sets a Weekly Goal of `goal` Words a week from today on (ADR 0244): the
   * Daily Goal turns to none, so every day is an Active Day at 5 XP, and the
   * Words Seen this week count toward it. Nothing while the Daily Goal is off.
   */
  setWeeklyGoal(goal: DailyGoal): Promise<void>;
  /**
   * Whether the reader ever chose a Daily Goal, «Без цілі» included: a
   * `word-goal` record is in the log, whatever its date (CONTEXT.md, XP).
   */
  readonly dailyGoalChosen: boolean;
  /**
   * Calls `listener` once when a learning action makes today's Daily Goal
   * met: the celebration's trigger. A goal set to what today has already met
   * calls nothing. Returns the call that stops it.
   */
  subscribeGoalMet(listener: () => void): () => void;
  /**
   * Calls `listener` once when a learning action reaches a new Level, with
   * the Level reached: the celebration's trigger. A log opened over a Level
   * already reached, as after a sync, calls nothing. Returns the call that
   * stops it.
   */
  onLevelReached(listener: (level: LevelState) => void): () => void;
  /** The latest reset marker, after which every progress value counts; none before the first Progress reset. */
  readonly resetMarker: ResetMarker | undefined;
  /**
   * The Progress reset: writes a reset marker and the Daily Goal in
   * force after it, so every progress value counts from zero and the goal
   * stays. Nothing with the `progressReset` switch off.
   */
  reset(): Promise<void>;
}

/** Opens the XP log over the user state, for the Core composition. */
export async function openXpLog({
  edition,
  userState,
  clock,
  random,
  dayTurned,
  analytics,
  history,
  rows,
  isFirstCycle,
  reportError,
}: {
  edition: Pick<Edition, 'isFeatureEnabled' | 'xp' | 'levels'>;
  userState: Pick<UserState, 'list' | 'write'>;
  /** The Entries Seen, whose Words today count toward the Daily Goal. */
  history: Pick<History, 'list' | 'cleared'>;
  /** The Entry rows, which tell whether an Entry becoming Seen is a Word. */
  rows: Pick<EntryRows, 'row'>;
  /** Whether a Word Seen now may be Seen for the first time: only in the first Cycle. */
  isFirstCycle: () => boolean;
  clock: Clock;
  random: Random;
  dayTurned: Pick<Subject<LocalDate>, 'subscribe'>;
  /** Where the Level's and the Daily Goal's events go (ADR 0068). */
  analytics: Pick<Analytics, 'track'>;
  /** Where the error of a fold that failed to be written goes. */
  reportError: (error: unknown) => void;
}): Promise<XpLog & ReadsAgain> {
  const on = edition.isFeatureEnabled('xpLog');
  const levelsOn = edition.isFeatureEnabled('levels');
  const goalOn = edition.isFeatureEnabled('dailyGoal');
  const seenWordOn = edition.isFeatureEnabled('seenWordXp');
  const kept = on ? await readXpLog(userState) : undefined;
  // The days past 30 fold into XP days (ADR 0205); a fold that fails is reported and is the next launch's.
  const toFold = kept?.foldChanges(todayKey(clock)) ?? new Map<string, string | undefined>();
  if (toFold.size > 0) await userState.write(toFold).catch(reportError);
  const rules: XpLogRules = { reviewDailyCap: edition.xp.reviewDailyCap, dailyGoal: goalOn };
  const log = xpLogRecords({ kept: kept?.records, rules, random });
  const days = dailyGoalDays({ goalOn, clock, log });
  const wordsToday = wordsSeenToday({ clock, history });
  const changes = xpLogChanges({
    levelsOn,
    levels: edition.levels,
    clock,
    analytics,
    log,
    days,
    seenToday: wordsToday,
  });
  const writes = xpLogWrites({ userState, log, change: changes.change });
  const awards = xpAwards({ on, table: edition.xp, clock, log, writes });
  const marks = streakAndBadgeRecords({ on, clock, log, writes });
  const goalWords = dailyGoalWords({
    goalOn,
    seenWordOn,
    xp: edition.xp,
    clock,
    analytics,
    history,
    rows,
    isFirstCycle,
    log,
    days,
    wordsToday,
    writes,
    change: changes.change,
  });
  const reset = progressReset({ edition, goalOn, clock, log, writes });

  dayTurned.subscribe(() => {
    changes.change();
  });

  // Every getter comes before the spreads: Babel's object spread, as the app
  // builds it, reads a getter written after a spread once and keeps its value.
  return {
    get state() {
      return changes.derived.state;
    },
    get days() {
      return changes.derived;
    },
    get milestones() {
      return changes.derived.milestones;
    },
    get dailyGoalChosen() {
      return log.folded.wordGoals.length > 0;
    },
    get resetMarker() {
      return log.folded.marker;
    },
    ...awards,
    ...marks,
    ...goalWords,
    subscribe: changes.subscribe,
    dayOf: days.dayOf,
    subscribeGoalMet: changes.subscribeGoalMet,
    onLevelReached: changes.onLevelReached,
    reset,
    /**
     * Reads the records and the XP days again (ADR 0237) and keeps those new
     * by id or later beside those kept, so no XP is lost or doubled; told as
     * `read-again`, which celebrates nothing.
     */
    async readAgain() {
      if (!on) return false;
      const { records } = await readXpLog(userState);
      if (!log.merge(records)) return false;
      changes.change('read-again');
      return true;
    },
  };
}
