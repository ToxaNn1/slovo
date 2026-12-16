import type { ActiveDays } from '../progress/active-days';
import type { Edition } from '../edition/edition';
import { localDateOf, dateKeyOf, todayKey } from '../local-date';
import type { Clock } from '../ports';
import type { UserState } from '../user-state/user-state';
import { userStateRecords } from '../user-state-schema';

/** The days after an ask in which the app asks for a rating no more. */
export const STORE_REVIEW_PAUSE_DAYS = 120;

/** The Streak whose day the app asks on. */
const STREAK_TO_ASK_ON = 5;

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * A moment of success the app may ask for a rating at: the Daily Crossword
 * just solved, or the app on screen on a day that may be the fifth Active Day
 * in a row.
 */
export type StoreReviewMoment = 'crosswordSolved' | 'fifthStreakDay';

/**
 * The system request for a rating in the App Store (Office card seo-004). The
 * Core says whether to show it; the app shows it.
 */
export interface StoreReview {
  /**
   * Whether the app shows the system request now, at the moment: the
   * `storeReview` Feature Switch is on in effect, the onboarding was finished
   * on a local day before today (never on the first launch), `errorMet` is
   * false (never after an error the reader met in this app run), no ask was
   * kept in the last `STORE_REVIEW_PAUSE_DAYS` days, and for `fifthStreakDay`
   * today is an Active Day and the Streak's fifth. A yes keeps the ask.
   */
  ask(moment: StoreReviewMoment, context: { readonly errorMet: boolean }): Promise<boolean>;
}

const { storeReviewAskedAt, onboardingFinished } = userStateRecords;

export function openStoreReview({
  edition,
  clock,
  userState,
  activeDays,
}: {
  edition: Pick<Edition, 'isFeatureEnabled'>;
  clock: Clock;
  userState: Pick<UserState, 'read' | 'write'>;
  activeDays: Pick<ActiveDays, 'days' | 'streak'>;
}): StoreReview {
  const momentHolds = (moment: StoreReviewMoment) =>
    moment === 'crosswordSolved' ||
    (activeDays.days.has(todayKey(clock)) && activeDays.streak.streak === STREAK_TO_ASK_ON);

  const pastFirstDay = async () => {
    const finished = await userState.read(onboardingFinished);
    return (
      finished !== undefined && dateKeyOf(localDateOf(new Date(finished), clock)) < todayKey(clock)
    );
  };

  const pauseOver = async () => {
    const asked = await userState.read(storeReviewAskedAt);
    return (
      asked === undefined ||
      clock.now().getTime() - Date.parse(asked) >= STORE_REVIEW_PAUSE_DAYS * DAY_MS
    );
  };

  return {
    async ask(moment, { errorMet }) {
      if (!edition.isFeatureEnabled('storeReview') || errorMet || !momentHolds(moment)) {
        return false;
      }
      if (!(await pastFirstDay()) || !(await pauseOver())) return false;
      await userState.write(storeReviewAskedAt.change(clock.now().toISOString()));
      return true;
    },
  };
}
