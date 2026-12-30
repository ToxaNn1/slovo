import { FeedbackSchema } from '@slovo/contracts';
import { z } from 'zod';

import { queuedSchemaOf } from '../send-queue-record';
import { declareRecord } from '../user-state/user-state-record';

/** How many unsent Feedbacks the device keeps at most. */
export const FEEDBACK_QUEUE_SIZE = 5;

/** The records of Feedback (ADR 0245). */
export const feedbackRecords = {
  /**
   * The Feedbacks not yet sent, oldest first, at most `FEEDBACK_QUEUE_SIZE`.
   * They stay on the device, with no Sync, so an app that knows no Feedback
   * never meets them. A new key, so no migration.
   */
  feedbackQueue: declareRecord(
    'feedback.queue',
    z.array(queuedSchemaOf(FeedbackSchema)).max(FEEDBACK_QUEUE_SIZE),
    {
      sync: 'device-only',
    },
  ),
};
