import { ANALYTICS_EVENT as E, ANALYTICS_PROPERTY as P } from '@slovo/contracts';
import type { AnalyticsHabits } from '@slovo/contracts/admin-api';

import type { AnalyticsRow } from '../../ports';
import { eventsBy, eventsByDay, figure, readersBy, type Tab, type TabFigures } from './figure';
import { everyDay, mostFirstOf, sumOf } from './rows';

type DailyCrosswordTime = NonNullable<AnalyticsHabits['dailyCrosswordTime']>;

/** The rows by their number key, the smallest first; a key that is no number (`none`) before them. */
function byNumber(rows: readonly AnalyticsRow[]): AnalyticsRow[] {
  const numberOf = (key: string) => {
    const value = Number(key);
    return key === '' || Number.isNaN(value) ? -Infinity : value;
  };
  return [...rows].sort((a, b) => numberOf(a.key) - numberOf(b.key) || a.key.localeCompare(b.key));
}

/** The Quick Question answers and the share right, from the rows of `true` and `false`. */
function quickQuestionsOf(
  rows: readonly AnalyticsRow[],
): { answered: number; rightPercent: number } | null {
  const answered = sumOf(rows);
  if (answered === 0) return null;
  const right = rows.find(({ key }) => key === 'true')?.count ?? 0;
  return { answered, rightPercent: Math.round((right / answered) * 100) };
}

/** The Solve time of the rows of the `dailyCrosswordSeconds` read, rounded to whole seconds. */
function dailyCrosswordTimeOf(rows: readonly AnalyticsRow[]): DailyCrosswordTime | null {
  const of = (key: string) => rows.find((row) => row.key === key)?.count;
  const [solves, median, lower, upper] = ['solves', 'median', 'lower', 'upper'].map(of);
  if (!solves || median === undefined || lower === undefined || upper === undefined) return null;
  return {
    solves,
    medianSeconds: Math.round(median),
    lowerSeconds: Math.round(lower),
    upperSeconds: Math.round(upper),
  };
}

/** «Звички й поступ»; Badges and Moods by their ids. */
export const HABITS: TabFigures<Tab<AnalyticsHabits>> = {
  dailyGoalsChosen: figure(
    readersBy('dailyGoalsChosen', E.dailyGoalChanged, { property: P.goal, absent: 'none' }),
    byNumber,
  ),
  dailyGoalsMetByDay: figure(eventsByDay('dailyGoalsMetByDay', E.dailyGoalMet), everyDay),
  streaksBrokenByDay: figure(eventsByDay('streaksBrokenByDay', E.streakBroken), everyDay),
  freezesUsedByDay: figure(eventsByDay('freezesUsedByDay', E.freezeUsed), everyDay),
  breaksStartedByDay: figure(eventsByDay('breaksStartedByDay', E.breakStarted), everyDay),
  levelsReached: figure(readersBy('levelsReached', E.levelReached, P.level), byNumber),
  badgesEarned: figure(readersBy('badgesEarned', E.badgeEarned, P.badge), mostFirstOf),
  dailyCrosswordsByDay: figure(
    eventsByDay('dailyCrosswordsByDay', E.dailyCrosswordSolved),
    everyDay,
  ),
  dailyCrosswordTime: figure({ kind: 'dailyCrosswordSeconds' }, dailyCrosswordTimeOf),
  reviewAnswers: figure(eventsBy('reviewAnswers', E.reviewAnswered, P.mark), (rows) =>
    [...rows].sort((a, b) => a.key.localeCompare(b.key)),
  ),
  quickQuestions: figure(
    eventsBy('quickQuestionAnswers', E.quickQuestionAnswered, P.right),
    quickQuestionsOf,
  ),
  moodsChosen: figure(eventsBy('moodsChosen', E.moodChosen, P.mood), mostFirstOf),
  moodsUnpickedByDay: figure(eventsByDay('moodsUnpickedByDay', E.moodUnpicked), everyDay),
  moodsSkippedByDay: figure(eventsByDay('moodsSkippedByDay', E.moodSkipped), everyDay),
};
