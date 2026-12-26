import { FeedbackSchema, type FeedbackKind } from '@slovo/contracts';

import type { Account } from '../account/account';
import type { Edition } from '../edition/edition';
import type { Backend, Clock, Random, Schedule } from '../ports';
import { openSendQueue, reportedVersionOf } from '../send-queue';
import type { UserState } from '../user-state/user-state';
import { userStateRecords } from '../user-state-schema';
import { FEEDBACK_QUEUE_SIZE } from './records';

/** What the reader wrote in the form «Побажання». */
export interface FeedbackDraft {
  readonly kind: FeedbackKind;
  /** The text as typed; the Feedback carries it trimmed. */
  readonly text: string;
  /** The reply email as typed, or empty for none. */
  readonly replyEmail: string;
}

/**
 * What a Feedback comes to, for the form: `thanked` when the backend took it
 * or it waits in the queue, `too-many-requests` over the daily limit,
 * `switched-off` while `feedback` is off, and `invalid` for a draft that is no
 * Feedback, such as an empty text or an email that is no address.
 */
export type FeedbackAnswer = 'thanked' | 'too-many-requests' | 'switched-off' | 'invalid';

/**
 * Feedback (ADR 0245): what a reader sends the owner from the form
 * «Побажання», through the one Send queue, as Mistake Reports go. It adds
 * the Edition, the app version, the phone model and the Support code; the
 * reply email is the reader's to leave. Nothing it does rejects.
 */
export interface FeedbackModule {
  /** Whether «Допомога» shows «Написати нам»: `feedback` is on in effect. */
  available(): boolean;
  /** Puts the Feedback of the draft in the queue and sends it at once, as Mistake Reports do. */
  send(draft: FeedbackDraft): Promise<FeedbackAnswer>;
  /** The app is in the foreground, at launch or on a return: sends the queue. */
  foreground(): void;
}

const { feedbackQueue } = userStateRecords;

/** Opens Feedback apart from the composition, like Mistake Reports: it needs no Language Pack. */
export function openFeedback({
  userState,
  backend,
  edition,
  appVersion,
  deviceModel,
  supportCode,
  clock,
  schedule,
  random,
  account,
}: {
  userState: Pick<UserState, 'read' | 'write'>;
  backend: Pick<Backend, 'feedback'>;
  /** The Edition as the app runs it, with each Feature Switch at its effective value. */
  edition: Pick<Edition, 'id' | 'isFeatureEnabled'>;
  /** The app version, the release it belongs to (ADR 0044). */
  appVersion: string;
  /** The phone's model as the device names it; empty when it names none. */
  deviceModel: string;
  /** The device's Support code, from its Install id (ADR 0245). */
  supportCode: string;
  clock: Clock;
  schedule: Schedule;
  random: Random;
  /** The device's Account, whose Session a Feedback goes out with while the reader is signed in. */
  account?: Pick<Account, 'withSession'> | undefined;
}): FeedbackModule {
  const available = () => edition.isFeatureEnabled('feedback');
  const queue = openSendQueue({
    userState,
    record: feedbackQueue,
    size: FEEDBACK_QUEUE_SIZE,
    call: (feedback, options) => backend.feedback.send(feedback, options),
    available,
    clock,
    schedule,
    random,
    account,
  });
  return {
    available,
    send(draft) {
      if (!available()) return Promise.resolve('switched-off');
      const parsed = FeedbackSchema.safeParse({
        ...draft,
        editionId: edition.id,
        appVersion: reportedVersionOf(appVersion),
        deviceModel,
        supportCode,
      });
      if (!parsed.success) return Promise.resolve('invalid');
      return queue.add(parsed.data);
    },
    foreground: () => {
      queue.foreground();
    },
  };
}
