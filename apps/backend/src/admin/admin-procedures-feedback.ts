import type { Clock } from '@slovo/server-core';

import type { FeedbackList } from '../feedback/feedback-store';
import { adminImplementer } from './admin-procedures-parts';

/**
 * «Побажання» (ADR 0245): the Feedbacks for the Власник alone, as they may
 * carry a reply email. Never logged, and marking one read writes no Action
 * log: it changes nothing a reader sees.
 */
export function feedbackProcedures({
  feedback,
  clock,
}: {
  readonly feedback: FeedbackList;
  readonly clock: Clock;
}) {
  const procedures = adminImplementer().feedback;
  return {
    list: procedures.list.handler(({ input }) =>
      feedback.list({ editionId: input.editionId, unread: input.unread }, input.page ?? 1),
    ),
    markRead: procedures.markRead.handler(async ({ input, errors }) => {
      const marked = await feedback.mark(input.id, input.read ? clock.now() : null);
      if (marked === undefined) throw errors.NOT_FOUND();
      return { readAt: marked.readAt?.toISOString() ?? null };
    }),
  };
}
