import type { Alerts } from './admin/alerts';
import type { Clock, RateLimits, RequestLimit } from './ports';

/** Whose sign-in a limit refused: an Admin user's or a reader's. */
export type SignInBlockOf = 'admin' | 'reader';

const HOUR = 60 * 60;

/**
 * How many refusals of the sign-in limits an hour holds before the owner is
 * told (#2731): a guesser or someone keeping a person out, never a reader who
 * mistyped a code.
 */
export const SIGN_IN_BLOCK_THRESHOLDS: Readonly<Record<SignInBlockOf, number>> = {
  admin: 10,
  reader: 100,
};

/** Tells the owner when the sign-in limits refuse more than an hour should hold. */
export interface SignInBlocks {
  /** Counts a request a sign-in limit refused. */
  refused(of: SignInBlockOf): Promise<void>;
}

/**
 * Counts the refusals of an hour, and past the threshold sends one Alert for
 * that hour; an Alert that fails is handed to `onAlertFailed` and never fails
 * the sign-in.
 */
export function createSignInBlocks({
  rateLimits,
  clock,
  alerts,
  onAlertFailed,
}: {
  rateLimits: RateLimits;
  clock: Clock;
  alerts: Alerts;
  onAlertFailed: (error: unknown) => void;
}): SignInBlocks {
  return {
    async refused(of) {
      const now = clock.now();
      const threshold = SIGN_IN_BLOCK_THRESHOLDS[of];
      const counted: RequestLimit = { requests: threshold, windowSeconds: HOUR };
      const { taken } = await rateLimits.take(`signInBlocks:${of}`, counted, now, 1);
      if (taken) return;
      // Past the threshold: the first refusal of the hour after it tells.
      const once: RequestLimit = { requests: 1, windowSeconds: HOUR };
      const first = await rateLimits.take(`signInBlocksAlerted:${of}`, once, now, 1);
      if (!first.taken) return;
      try {
        await alerts.send({ kind: 'sign-in-blocks', of, threshold });
      } catch (error) {
        onAlertFailed(error);
      }
    },
  };
}
