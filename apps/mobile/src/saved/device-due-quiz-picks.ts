import type { DueQuizPicksPort } from '@slovo/core';

import type { AppStore } from '../edition/active-edition';
import { deviceAppStore } from '../edition/device-app-store';

/** The key of the Due Quiz's picks not yet marked, which picks held by an earlier version stand under too. */
const HELD = 'dueQuiz.held';

/** The Due Quiz's picks not yet marked, kept in the app-level store. */
export function dueQuizPicksIn(store: AppStore): DueQuizPicksPort {
  return {
    get: () => store.get(HELD),
    set: (picks) => {
      store.set(HELD, picks);
    },
  };
}

/** Those of this device, one port for the app run. */
export const deviceDueQuizPicks = dueQuizPicksIn(deviceAppStore);
