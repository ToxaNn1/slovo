import type { Alerts, CodeEmailWindow } from '../admin/alerts';
import type { Clock, RateLimits, RequestLimit } from '../ports';
import { countRequest, type TooManyRequests } from '../rate-limit';

const HOUR = 60 * 60;

/**
 * How many emails with a Sign-in code the backend sends to every reader
 * together, and the count that tells the owner first. All of them share one
 * mail service, so the total is bounded; both numbers are far above a launch
 * day (`GROWTH_THRESHOLDS.newAccounts` holds 300 new Accounts a day for a
 * flood). The admin's own codes are not among them, so the owner signs in
 * whatever the readers' total is. An email with no Account is sent a code
 * only while the window holds fewer than `newEmails`; the rest of it is kept
 * for the emails with an Account, so existing readers sign in however many
 * new emails ask.
 */
export const CODE_EMAIL_LIMITS: Readonly<
  Record<CodeEmailWindow, RequestLimit & { readonly alertAt: number; readonly newEmails: number }>
> = {
  hour: { requests: 1000, windowSeconds: HOUR, alertAt: 200, newEmails: 800 },
  day: { requests: 5000, windowSeconds: 24 * HOUR, alertAt: 1000, newEmails: 4000 },
};

/** Counts the emails with a Sign-in code sent to every reader together. */
export interface CodeEmails {
  /** Counts one more email, to an address with an Account or without; none when it may be sent. */
  take(hasAccount: boolean): Promise<TooManyRequests | undefined>;
}

/**
 * Counts each email in the hour, then in the day, and sends one Alert a
 * window once its count reaches `alertAt`; an Alert that fails is handed to
 * `onAlertFailed` and never fails the sign-in.
 */
export function createCodeEmails({
  rateLimits,
  clock,
  alerts,
  onAlertFailed,
}: {
  rateLimits: RateLimits;
  clock: Clock;
  alerts: Alerts;
  onAlertFailed: (error: unknown) => void;
}): CodeEmails {
  const count = async (window: CodeEmailWindow, hasAccount: boolean) => {
    const now = clock.now();
    const { requests, windowSeconds, alertAt, newEmails } = CODE_EMAIL_LIMITS[window];
    const key = `codeEmails:${window}`;
    // One count with two ceilings, so the part kept apart is never sold twice.
    const most = hasAccount ? requests : newEmails;
    const refused = await countRequest(rateLimits, key, { requests: most, windowSeconds }, now);
    if (refused !== undefined) return refused;
    const counted = await rateLimits.peek(key, now);
    if (counted === undefined || counted.count < alertAt) return undefined;
    // Told until the counted window ends, so the next one tells anew.
    const left = Math.ceil((counted.windowEnds.getTime() - now.getTime()) / 1000);
    const once: RequestLimit = { requests: 1, windowSeconds: Math.max(1, left) };
    const first = await rateLimits.take(`codeEmailsAlerted:${window}`, once, now, 1);
    if (!first.taken) return undefined;
    try {
      await alerts.send({ kind: 'code-emails', window, threshold: alertAt, limit: requests });
    } catch (error) {
      onAlertFailed(error);
    }
    return undefined;
  };
  return {
    async take(hasAccount) {
      const refused = await count('hour', hasAccount);
      if (refused !== undefined) return refused;
      const refusedForDay = await count('day', hasAccount);
      // An email the day refuses is not sent, so the hour gets it back.
      if (refusedForDay !== undefined) await rateLimits.giveBack('codeEmails:hour', 1);
      return refusedForDay;
    },
  };
}
