import type { Edition } from '../edition/edition';
import { createInTurn, createSubscribers } from '../in-turn';
import { dateKeyOf, dayNumber, localDateAfter, parseLocalDate, todayDate } from '../local-date';
import type { Clock } from '../ports';
import { writeStaged } from '../user-state/staged-write';
import type { UserState } from '../user-state/user-state';
import type { ActiveDays } from './active-days';
import { progressRecords } from './records';
import type { XpLog } from './xp-log';

const { streakReturnOffered } = progressRecords;

/** The shortest broken Streak a Streak return is offered for (ADR 0244). */
export const STREAK_RETURN_AT_LEAST = 3;

/** A Streak return is offered at most once in this many days in a row (ADR 0244). */
export const STREAK_RETURN_INTERVAL_DAYS = 30;

/** The Streak a return would bring back: its length and the one missed day it covers, `YYYY-MM-DD`. */
export interface StreakReturnOffer {
  readonly streak: number;
  readonly missed: string;
}

/**
 * The Streak return (ADR 0244): a Streak of 3 days or more that one missed
 * day, yesterday, broke may be returned today, at most once in any 30 days.
 * The return appends a freeze record of the missed day under a return's id,
 * which keeps the Streak and adds nothing to it: the missed day earns no XP
 * and is no Active Day. Derived from the XP log, so every device agrees.
 */
export interface StreakReturn {
  /** The Streak that can be returned today; none when it cannot. */
  readonly available: StreakReturnOffer | undefined;
  /**
   * The Streak to offer on this device: the one available, while its sheet
   * was not shown here for this missed day yet.
   */
  readonly offer: StreakReturnOffer | undefined;
  /** Keeps on this device that the offer of the missed day was shown, so it shows once. */
  shown(missed: string): Promise<void>;
  /** Returns the Streak available today; refused, with nothing written, when none is. */
  accept(): Promise<'returned' | 'refused'>;
  /** Calls `listener` after each change of what is offered. Returns the call that stops it. */
  subscribe(listener: () => void): () => void;
}

/** Opens the Streak return over the Active Days and the XP log, for the Core composition. */
export async function openStreakReturn({
  edition,
  userState,
  clock,
  xpLog,
  activeDays,
}: {
  edition: Pick<Edition, 'isFeatureEnabled'>;
  userState: Pick<UserState, 'read' | 'write'>;
  clock: Clock;
  xpLog: Pick<XpLog, 'days' | 'returnStreak'>;
  activeDays: Pick<ActiveDays, 'broken' | 'subscribe'>;
}): Promise<StreakReturn> {
  const inTurn = createInTurn();
  const subscribers = createSubscribers();
  let shownFor = await userState.read(streakReturnOffered);
  activeDays.subscribe(() => {
    subscribers.tell();
  });

  function available(): StreakReturnOffer | undefined {
    if (!edition.isFeatureEnabled('xpLog')) return undefined;
    const today = todayDate(clock);
    const missed = dateKeyOf(localDateAfter(today, -1));
    const { broken } = activeDays;
    // Exactly one missed day, yesterday: the day before it kept the Streak.
    if (broken?.lastDay !== dateKeyOf(localDateAfter(today, -2))) return undefined;
    if (broken.streak < STREAK_RETURN_AT_LEAST) return undefined;
    const missedNumber = dayNumber(today) - 1;
    const recent = [...xpLog.days.returned].some((date) => {
      const ago = missedNumber - dayNumber(parseLocalDate(date));
      return ago >= 0 && ago < STREAK_RETURN_INTERVAL_DAYS;
    });
    return recent ? undefined : { streak: broken.streak, missed };
  }

  return {
    get available() {
      return available();
    },
    get offer() {
      const offer = available();
      return offer === undefined || offer.missed === shownFor ? undefined : offer;
    },
    shown: (missed) =>
      inTurn(async () => {
        if (shownFor === missed) return;
        await userState.write(streakReturnOffered.change(missed));
        shownFor = missed;
        subscribers.tell();
      }),
    accept: () =>
      inTurn(async () => {
        const offer = available();
        if (offer === undefined) return 'refused';
        await writeStaged(userState, [xpLog.returnStreak(offer.missed)]);
        return 'returned';
      }),
    subscribe: subscribers.subscribe,
  };
}
