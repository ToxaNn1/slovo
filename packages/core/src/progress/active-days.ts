import type { Analytics } from '../analytics/analytics';
import { createInTurn, createSubscribers } from '../in-turn';
import { dateKeyOf, localDateAfter, todayDate, todayKey } from '../local-date';
import type { Clock } from '../ports';
import type { Edition } from '../edition/edition';
import { staged, stagedTogether, writeStaged, type StagedPiece } from '../user-state/staged-write';
import type { UserState } from '../user-state/user-state';
import { userStateRecords } from '../user-state-schema';
import { deriveStreak, type DerivedStreak, type StreakState } from './streak';
import type { ReadsAgain } from '../read-again';
import type { XpLog, XpLogChange } from './xp-log';
import { activeDaysOf } from './xp-log-fold';

const { activeDays: activeDayRecords, streakBrokenReported } = userStateRecords;

/** Lets an Analytics event go; a failure is lost, since Analytics never stands in the reader's way. */
const emit = (event: Promise<void>) => void event.catch(() => undefined);

/**
 * The Active Days, the local dates `YYYY-MM-DD` with at least 5 XP from
 * learning actions in the XP log, and the days recorded before it, when
 * opening the app made one (ADR 0066), with the Streak derived from them.
 * With the XP log off, opening the app still records the day, as before 1.0.
 */
export interface ActiveDays {
  /** The Active Days as they stand, in memory for the session. */
  readonly days: ReadonlySet<string>;
  /** The missed days a Streak freeze covered, from the XP log. */
  readonly frozen: ReadonlySet<string>;
  /**
   * The days the Breaks pause the Streak on, from the XP log: the length in
   * days by the local date each pause starts.
   */
  readonly paused: ReadonlyMap<string, number>;
  /** The Streak, the Best Streak, the freezes held and those used, derived on today's local date. */
  readonly streak: StreakState;
  /**
   * The Streak as it stands on tomorrow's local date, before tomorrow is
   * kept: today's when today is kept, else what today's miss makes of it, a
   * held freeze aside (ADR 0066).
   */
  readonly streakTomorrow: number;
  /**
   * The Streak a run of missed days up to yesterday broke today: its last
   * kept day and its length; none while the Streak runs.
   */
  readonly broken: DerivedStreak['broken'];
  /**
   * Makes today's change, then makes it in memory: covers the missed days up
   * to yesterday with held freezes, and with the XP log off records today. The
   * subscribers hear of it even when the write fails, so Progress counts back
   * from yesterday until today is kept.
   */
  recordToday(): Promise<void>;
  /** Today's change for another write; none once there is nothing to write. */
  todayChange(): StagedPiece;
  /**
   * Calls `listener` after each change of the days, with what it came from:
   * the XP log's change, or `other` for today's own. Returns the call that stops it.
   */
  subscribe(listener: (change: XpLogChange) => void): () => void;
}

/** Opens the Active Days over the user state and the XP log, for the Core composition. */
export async function openActiveDays({
  edition,
  userState,
  clock,
  xpLog,
  analytics,
}: {
  edition: Pick<Edition, 'isFeatureEnabled'>;
  userState: UserState;
  clock: Clock;
  xpLog: Pick<XpLog, 'days' | 'freeze' | 'subscribe' | 'resetMarker'>;
  analytics: Pick<Analytics, 'track'>;
}): Promise<ActiveDays & ReadsAgain> {
  const xpOn = edition.isFeatureEnabled('xpLog');
  const recorded = new Set((await userState.list(activeDayRecords)).keys());
  let reported = await userState.read(streakBrokenReported);
  const subscribers = createSubscribers<XpLogChange>();
  const inTurn = createInTurn();

  const daysOf = (): ReadonlySet<string> =>
    activeDaysOf(recorded, { marker: xpLog.resetMarker, active: xpLog.days.active });
  let days = daysOf();

  const derive = (today = todayKey(clock)): DerivedStreak =>
    deriveStreak({
      activeDays: days,
      frozen: xpLog.days.frozen,
      breaks: xpLog.days.paused,
      today,
      freezes: edition.isFeatureEnabled('streakFreezes'),
    });

  function tell(change: XpLogChange = 'other'): void {
    days = daysOf();
    subscribers.tell(change);
  }
  xpLog.subscribe(tell);

  function todayChange(): StagedPiece {
    const today = todayKey(clock);
    const record = !xpOn && !recorded.has(today);
    const { toFreeze, broken, freezesHeld } = derive();
    const freeze = xpLog.freeze(toFreeze);
    const report = broken !== undefined && broken.lastDay !== reported ? broken : undefined;
    return stagedTogether([
      record
        ? staged(activeDayRecords.record(today).change(true), () => void recorded.add(today))
        : undefined,
      freeze,
      staged(report === undefined ? new Map() : streakBrokenReported.change(report.lastDay), () => {
        // Each event carries the freezes held once its own freeze was used.
        toFreeze.forEach((_, used) => {
          emit(
            analytics.track('freezeUsed', {
              freezesHeld: freezesHeld + (toFreeze.length - 1 - used),
            }),
          );
        });
        if (report !== undefined) {
          reported = report.lastDay;
          emit(analytics.track('streakBroken', { streak: report.streak }));
        }
        tell();
      }),
    ]);
  }

  async function recordToday(): Promise<void> {
    const change = todayChange();
    try {
      await writeStaged(userState, [change]);
    } catch (error) {
      subscribers.tell('other');
      throw error;
    }
  }

  return {
    get days() {
      return days;
    },
    get frozen() {
      return xpLog.days.frozen;
    },
    get paused() {
      return xpLog.days.paused;
    },
    get streak() {
      const { streak, bestStreak, freezesHeld, freezesUsed } = derive();
      return { streak, bestStreak, freezesHeld, freezesUsed };
    },
    get broken() {
      return derive().broken;
    },
    get streakTomorrow() {
      return derive(dateKeyOf(localDateAfter(todayDate(clock), 1))).streak;
    },
    recordToday: () => inTurn(recordToday),
    todayChange,
    /**
     * Reads the recorded days again (ADR 0237), beside those kept: a day is
     * only ever recorded, so today's change staged meanwhile is never undone.
     * The Streak break reported is this device's alone and is not read.
     */
    async readAgain() {
      const read = await userState.list(activeDayRecords);
      const added = [...read.keys()].filter((day) => !recorded.has(day));
      for (const day of added) recorded.add(day);
      if (added.length === 0) return false;
      tell('read-again');
      return true;
    },
    subscribe: subscribers.subscribe,
  };
}
