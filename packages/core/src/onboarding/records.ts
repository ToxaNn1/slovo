import { ONBOARDING_STEPS } from '@slovo/contracts';
import { z } from 'zod';

import { declareRecord, InstantSchema, LocalDateKeySchema } from '../user-state/user-state-record';

/** The records of the onboarding. */
export const onboardingRecords = {
  /**
   * That the onboarding was finished or skipped, and the instant it was;
   * without the record, it opens. It stays on the device: the onboarding asks
   * this device for permission to notify.
   */
  onboardingFinished: declareRecord('onboarding.finished', InstantSchema, { sync: 'device-only' }),
  /**
   * The kind of the step last viewed while the onboarding is open, so a
   * reopen of the composition on that same step does not count it again
   * (ticket #2213); finishing removes it. It stays on the device.
   */
  onboardingStepViewed: declareRecord(
    'onboarding.stepViewed',
    z.enum([...ONBOARDING_STEPS, 'rarityTest']),
    { sync: 'device-only' },
  ),
  /**
   * The local date `YYYY-MM-DD` a reader finished or skipped the onboarding
   * with 0.8.13 or later, from which their first week counts its Active Days;
   * without the record, as for a reader who finished it before, there is no
   * first week. It stays on the device, like the onboarding finished.
   */
  firstWeekFrom: declareRecord('firstWeek.from', LocalDateKeySchema, { sync: 'device-only' }),
  /**
   * That a reader finished the onboarding before ADR 0210 with no choice of
   * «Ділитися анонімною статистикою» kept, so the onboarding settles it once
   * on its next opening (ADR 0212): the schema migration of version 10 sets
   * it, the onboarding removes it. It stays on the device.
   */
  statisticsConsentDue: declareRecord('statisticsConsent.due', z.literal(true), {
    sync: 'device-only',
  }),
};
