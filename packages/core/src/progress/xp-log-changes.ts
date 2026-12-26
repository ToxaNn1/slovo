import { createSubscribers } from '../in-turn';
import { todayKey } from '../local-date';
import type { Clock } from '../ports';
import type { Analytics } from '../analytics/analytics';
import type { Edition } from '../edition/edition';
import { levelOf, type LevelState } from './levels';
import type { DailyGoalDays } from './daily-goal-days';
import type { WordsSeenToday } from './words-seen-today';
import type { XpLogMilestones } from './xp-log-fold';
import type { XpLogRecords } from './xp-log-records';
import type { XpLogChange, XpLogDays, XpLogState } from './xp-log-state';

/** The log as of today, read off the fold. */
export type DerivedXpLog = XpLogDays & {
  state: XpLogState;
  milestones: XpLogMilestones;
};

/** The XP log derived as of today, and the change told to whoever listens. */
export interface XpLogChanges {
  readonly derived: DerivedXpLog;
  /** Derives the log anew and tells the change, a Level reached and a Daily Goal met. */
  readonly change: (cause?: XpLogChange) => void;
  readonly subscribe: (listener: (cause: XpLogChange) => void) => () => void;
  readonly subscribeGoalMet: (listener: () => void) => () => void;
  readonly onLevelReached: (listener: (level: LevelState) => void) => () => void;
}

export function xpLogChanges({
  levelsOn,
  levels,
  clock,
  analytics,
  log,
  days,
  seenToday,
}: {
  /** Whether the Level's Feature Switch is on. */
  levelsOn: boolean;
  levels: Edition['levels'];
  clock: Clock;
  analytics: Pick<Analytics, 'track'>;
  log: Pick<XpLogRecords, 'folded'>;
  days: Pick<DailyGoalDays, 'dayOf'>;
  seenToday: Pick<WordsSeenToday, 'count' | 'weekCount'>;
}): XpLogChanges {
  const subscribers = createSubscribers<XpLogChange>();
  const goalMetSubscribers = createSubscribers();
  const levelReachedSubscribers = createSubscribers<LevelState>();

  function derive(): DerivedXpLog {
    const date = todayKey(clock);
    const { total, byDate, active, frozen, returned, breaks, paused, milestones } = log.folded;
    const { xp, dailyGoal } = days.dayOf(date);
    const weekGoal = log.folded.weekGoalOf(date);
    const weekSeen = weekGoal === undefined ? 0 : seenToday.weekCount();
    return {
      date,
      state: {
        total,
        today: xp,
        dailyGoal: dailyGoal === null ? null : { ...dailyGoal, seen: seenToday.count() },
        weeklyGoal:
          weekGoal === undefined
            ? null
            : { goal: weekGoal, seen: weekSeen, met: weekSeen >= weekGoal },
        level: levelsOn ? levelOf(levels, total) : undefined,
      },
      byDate,
      active,
      frozen,
      returned,
      breaks,
      paused,
      milestones,
    };
  }
  let derived = derive();

  function change(cause: XpLogChange = 'other'): void {
    const wasMet = derived.state.dailyGoal?.met === true;
    const previousDate = derived.date;
    const before = derived.state.level?.level;
    derived = derive();
    const { state } = derived;
    // What another device reached is no event of this one.
    const celebrates = cause !== 'read-again';
    const reached =
      celebrates && before !== undefined && state.level !== undefined && state.level.level > before
        ? state.level
        : undefined;
    if (reached !== undefined) {
      void analytics.track('levelReached', { level: reached.level }).catch(() => undefined);
    }
    subscribers.tell(cause);
    if (reached !== undefined) levelReachedSubscribers.tell(reached);
    if (celebrates && state.dailyGoal?.met === true && !wasMet && derived.date === previousDate) {
      // Met by setting the goal, today is met but nothing celebrates.
      if (cause !== 'daily-goal-set') goalMetSubscribers.tell();
      void analytics.track('dailyGoalMet', { goal: state.dailyGoal.goal }).catch(() => undefined);
    }
  }

  return {
    get derived() {
      return derived;
    },
    change,
    subscribe: subscribers.subscribe,
    subscribeGoalMet: goalMetSubscribers.subscribe,
    onLevelReached: levelReachedSubscribers.subscribe,
  };
}
