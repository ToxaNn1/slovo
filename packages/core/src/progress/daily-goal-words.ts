import type { DailyGoal } from '@slovo/contracts';

import { parseLocalDate, todayKey } from '../local-date';
import type { Clock } from '../ports';
import type { Analytics } from '../analytics/analytics';
import type { Edition } from '../edition/edition';
import type { EntryRows } from '../entries/entry-row';
import type { History, Seen } from '../saved/history';
import type { StagedPiece } from '../user-state/staged-write';
import type { XpRecord } from './records';
import type { DailyGoalDays } from './daily-goal-days';
import { ACTIVE_DAY_XP } from './streak';
import { weekDatesUpTo, type WordsSeenToday } from './words-seen-today';
import type { XpLogRecords } from './xp-log-records';
import type { XpLogWrites } from './xp-log-writes';

/** The Daily Goal in Words: the Words Seen that earn Seen-Word XP and meet the day's goal. */
export interface DailyGoalWords {
  seen(seen: Pick<Seen, 'entryId' | 'seenAt'>): Promise<StagedPiece>;
  setDailyGoal(goal: DailyGoal | null): Promise<void>;
  setWeeklyGoal(goal: DailyGoal): Promise<void>;
}

/** The goal in force on a local date: a Daily Goal, a Weekly Goal (ADR 0244) or none. */
type GoalInForce =
  | { readonly per: 'day'; readonly goal: DailyGoal }
  | { readonly per: 'week'; readonly goal: DailyGoal }
  | undefined;

export function dailyGoalWords({
  goalOn,
  seenWordOn,
  xp,
  clock,
  analytics,
  history,
  rows,
  isFirstCycle,
  log,
  days,
  wordsToday,
  writes,
  change,
}: {
  /** Whether the Daily Goal's Feature Switch is on. */
  goalOn: boolean;
  /** Whether the Seen-Word XP's Feature Switch is on. */
  seenWordOn: boolean;
  xp: Pick<Edition['xp'], 'seenWord'>;
  clock: Clock;
  analytics: Pick<Analytics, 'track'>;
  history: Pick<History, 'list' | 'cleared'>;
  rows: Pick<EntryRows, 'row'>;
  isFirstCycle: () => boolean;
  log: Pick<XpLogRecords, 'records' | 'folded' | 'keep' | 'newId'>;
  days: Pick<DailyGoalDays, 'metId'>;
  wordsToday: WordsSeenToday;
  writes: XpLogWrites;
  change: () => void;
}): DailyGoalWords {
  const goalOf = (date: string, at?: string) => log.folded.goalOf(date, at);
  function inForceOn(date: string, at?: string): GoalInForce {
    const daily = goalOf(date, at);
    if (daily !== undefined) return { per: 'day', goal: daily };
    const weekly = log.folded.weekGoalOf(date, at);
    return weekly === undefined ? undefined : { per: 'week', goal: weekly };
  }

  /** The goal-met record of today, when the `seen` Words Seen today reach `goal` and today is not met yet. */
  // A Weekly Goal writes no `goal-met`: its days are Active at 5 XP, as with no goal (ADR 0244).
  function metToday(goal: DailyGoal | undefined, seen = wordsToday.count()): Map<string, XpRecord> {
    const date = todayKey(clock);
    if (goal === undefined || log.records.has(days.metId(date)) || seen < goal) return new Map();
    return new Map([[days.metId(date), { kind: 'goal-met', date, at: clock.now().toISOString() }]]);
  }

  /** The Entries in History so far, also those cleared since: a Word among them is not Seen for the first time. */
  const inHistory = new Set(history.list.map(({ entryId }) => entryId));
  const seenWordId = (entryId: string) => `seen-word-${entryId}`;

  /**
   * The Seen-Word records of the Words Seen today, each Seen for the first
   * time: in the first Cycle, never earned on any device, while today's
   * Seen-Word records are fewer than a Daily Goal in Words; under a Weekly
   * Goal, while the week's are fewer than it or today's fewer than the Words
   * that make 5 XP, so a day of a few new Words keeps the Streak (ADR 0244).
   */
  function seenWordXp(goal: GoalInForce, entryIds: readonly string[]): Map<string, XpRecord> {
    const added = new Map<string, XpRecord>();
    if (!seenWordOn || goal === undefined || !isFirstCycle()) return added;
    const at = clock.now();
    const today = todayKey({ now: () => at, timeZone: () => clock.timeZone() });
    // Today's Seen-Word records, not those of the day the log was last derived on.
    let counted = log.folded.seenWordsOf(today);
    let inWeek = weekDatesUpTo(parseLocalDate(today)).reduce(
      (sum, date) => sum + log.folded.seenWordsOf(date),
      0,
    );
    const dayWords = Math.ceil(ACTIVE_DAY_XP / Math.max(1, xp.seenWord));
    const earns = () =>
      goal.per === 'day' ? counted < goal.goal : inWeek < goal.goal || counted < dayWords;
    for (const entryId of entryIds) {
      if (log.records.has(seenWordId(entryId)) || !earns()) continue;
      counted += 1;
      inWeek += 1;
      added.set(seenWordId(entryId), {
        kind: 'xp',
        date: today,
        at: at.toISOString(),
        source: 'seen-word',
        amount: xp.seenWord,
      });
    }
    return added;
  }

  async function seen({ entryId, seenAt }: Pick<Seen, 'entryId' | 'seenAt'>): Promise<StagedPiece> {
    const goal = inForceOn(todayKey(clock));
    // Without a goal a Word earns nothing and meets nothing, so its row is not read.
    const row = goal === undefined ? undefined : await rows.row(entryId);
    const wordToday = row !== undefined && wordsToday.rule()({ seenAt, row });
    // The Word may be in History already, Seen today in an earlier Cycle: it counts once.
    const others = wordsToday.list().filter((entry) => entry.entryId !== entryId).length;
    const seenWith = history.cleared(todayKey(clock)).words + others + (wordToday ? 1 : 0);
    const added = new Map([
      ...seenWordXp(goal, wordToday && !inHistory.has(entryId) ? [entryId] : []),
      ...metToday(goal?.per === 'day' ? goal.goal : undefined, seenWith),
    ]);
    return {
      changes: writes.changesOf(added),
      commit() {
        inHistory.add(entryId);
        for (const [id, record] of added) log.keep(id, record);
        // The Words Seen changed also when nothing was earned.
        change();
      },
    };
  }

  async function setDailyGoal(goal: DailyGoal | null): Promise<void> {
    if (!goalOn) return;
    const at = clock.now();
    const date = todayKey(clock);
    const record: XpRecord = { kind: 'word-goal', date, at: at.toISOString(), goal };
    // The Words Seen today while no goal was in force earn their XP with the goal (CONTEXT.md, XP).
    const seenWithNoGoal = seenWordXp(
      goal === null ? undefined : { per: 'day', goal },
      wordsSeenWithNoGoal(date),
    );
    await writes.write(
      new Map([[log.newId(at), record], ...seenWithNoGoal, ...metToday(goal ?? undefined)]),
      'daily-goal-set',
    );
    await analytics.track('dailyGoalChanged', { goal }).catch(() => undefined);
  }

  /** The Words Seen today while no goal, daily or weekly, was in force. */
  const wordsSeenWithNoGoal = (date: string) =>
    wordsToday
      .list()
      .filter(({ seenAt }) => inForceOn(date, seenAt.toISOString()) === undefined)
      .map(({ entryId }) => entryId);

  /**
   * Sets a Weekly Goal from today on (ADR 0244): a `word-goal` of none and a
   * `week-goal` at one instant, so an app that knows no Weekly Goal reads a
   * day with no goal, as this one counts its Active Days.
   */
  async function setWeeklyGoal(goal: DailyGoal): Promise<void> {
    if (!goalOn) return;
    const at = clock.now();
    const date = todayKey(clock);
    const instant = at.toISOString();
    const seenWithNoGoal = seenWordXp({ per: 'week', goal }, wordsSeenWithNoGoal(date));
    await writes.write(
      new Map<string, XpRecord>([
        [log.newId(at), { kind: 'word-goal', date, at: instant, goal: null }],
        [log.newId(at), { kind: 'week-goal', date, at: instant, goal }],
        ...seenWithNoGoal,
      ]),
      'daily-goal-set',
    );
  }

  return { seen, setDailyGoal, setWeeklyGoal };
}
