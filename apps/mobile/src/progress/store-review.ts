import type { StoreReviewMoment } from '@slovo/core';
import * as StoreReview from 'expo-store-review';
import { useEffect } from 'react';

import { useComposition } from '@/composition';
import { useSubscribed } from '@/opening';
import { errorLoggedThisRun, logWarning } from '@/diagnostics/log';

/** How long the success stays on screen before the system request covers it. */
const ASK_AFTER_MS = 1500;

/**
 * Asks the Core whether the moment of success may show the system request for
 * an App Store rating (seo-004) each time `at` comes to a new value, and shows
 * it on a yes; none while `at` is undefined. The Core holds the whole rule:
 * the `storeReview` switch, not the first day, no error met in this app run,
 * no ask in the last 120 days, the moment itself. A device that cannot show
 * the request keeps no ask.
 */
export function useStoreReviewAt(moment: StoreReviewMoment, at: string | number | undefined): void {
  const { storeReview } = useComposition();
  useEffect(() => {
    if (at === undefined) return;
    const timer = setTimeout(() => {
      void (async () => {
        try {
          if (!(await StoreReview.isAvailableAsync())) return;
          if (!(await storeReview.ask(moment, { errorMet: errorLoggedThisRun() }))) return;
          await StoreReview.requestReview();
        } catch (error) {
          logWarning('Could not ask for an App Store rating', error);
        }
      })();
    }, ASK_AFTER_MS);
    return () => {
      clearTimeout(timer);
    };
  }, [at, moment, storeReview]);
}

/**
 * Asks at each change of the Streak whether it is the fifth Active Day in a
 * row; mounted once, on the Dashboard, the root of «Стрічка», which stays
 * under every screen opened from it.
 */
export function useStoreReviewOnStreak(): void {
  useStoreReviewAt(
    'fifthStreakDay',
    useSubscribed(useComposition().progress, ({ state }) => state.streak),
  );
}
