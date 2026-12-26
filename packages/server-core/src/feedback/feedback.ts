import type { Feedback } from '@slovo/contracts';

import type { Session } from '../account/accounts';
import type { EditionRegistry, NotServing } from '../edition/edition-registry';
import type { Clock, FeedbackStore, RateLimits } from '../ports';
import { countRequest, ipSubject, type TooManyRequests } from '../rate-limit';

/** The Feedbacks one IP address may send in a day, fewer than reports: each is a letter. */
const FEEDBACK_PER_IP = { requests: 5, windowSeconds: 24 * 60 * 60 } as const;

/** The Feedbacks readers send the owner from Settings › «Допомога» (ADR 0245). */
export interface FeedbackInbox {
  /**
   * Keeps the Feedback with its time of arrival, when its Edition serves
   * Feedback; an empty reply email is kept as none. A Feedback over the day's
   * limit of its IP address is refused, counted apart from Mistake Reports;
   * one its Edition doesn't take counts nothing. One sent with a Session keeps
   * its Account.
   */
  send(
    feedback: Feedback,
    ip: string,
    session?: Session,
  ): Promise<{ readonly ok: true } | NotServing | TooManyRequests>;
}

export function createFeedbackInbox({
  editions,
  store,
  rateLimits,
  clock,
}: {
  editions: EditionRegistry;
  store: FeedbackStore;
  rateLimits: RateLimits;
  clock: Clock;
}): FeedbackInbox {
  return {
    async send(feedback, ip, session) {
      const serving = await editions.serving(feedback.editionId, 'feedback');
      if (!serving.ok) return serving;
      const refused = await countRequest(
        rateLimits,
        `feedbackPerIp:${ipSubject(ip)}`,
        FEEDBACK_PER_IP,
        clock.now(),
      );
      if (refused !== undefined) return refused;
      const { replyEmail, ...rest } = feedback;
      await store.keep({
        ...rest,
        replyEmail: replyEmail === '' ? null : replyEmail,
        receivedAt: clock.now(),
        accountId: session?.account.id ?? null,
      });
      return { ok: true };
    },
  };
}
