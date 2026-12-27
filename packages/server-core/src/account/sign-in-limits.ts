import type { SignInLimit } from '@slovo/contracts/admin-api';

import type { Clock, RateLimits, RequestLimit, SignInCounts } from '../ports';
import { kyivDateOf } from '../kyiv-days';
import { countRequest, ipNetwork, ipSubject, type TooManyRequests } from '../rate-limit';
import type { SignInBlocks } from '../sign-in-blocks';

const HOUR = 60 * 60;
const DAY = 24 * HOUR;

/**
 * The limits of signing in (spec #333): how many requests a window of time
 * takes, per email and per IP address. A request over a limit is refused.
 * The day's limits per email (#649) cap how many guesses one email takes:
 * each code has 5 tries, so 10 codes and 25 checks a day from one IP address
 * leave a guesser 25 tries a day against a million codes. The checks of one
 * email count per IP address under a ceiling 4 times higher (#2731), so
 * wrong codes from one address never keep the reader's right code out.
 */
const SIGN_IN_LIMITS = {
  /** Sign-in codes sent to one email. */
  codesPerEmail: { requests: 5, windowSeconds: HOUR },
  /** Sign-in codes sent to one email in a day. */
  codesPerEmailPerDay: { requests: 10, windowSeconds: DAY },
  /** Sign-in code checks for one email in a day, from every IP address together. */
  codeChecksPerEmailPerDay: { requests: 100, windowSeconds: DAY },
  /** Sign-in code requests from one IP address. */
  codeRequestsPerIp: { requests: 20, windowSeconds: 10 * 60 },
  /** Sign-in code checks from one IP address. */
  codeChecksPerIp: { requests: 30, windowSeconds: 10 * 60 },
  /** Google sign-ins from one IP address: each costs a check of the token against Google's keys. */
  googleSignInsPerIp: { requests: 30, windowSeconds: 10 * 60 },
  /** Apple sign-ins from one IP address: each costs a check of the token against Apple's keys. */
  appleSignInsPerIp: { requests: 30, windowSeconds: 10 * 60 },
} as const satisfies Record<SignInLimit, RequestLimit>;

/**
 * Sign-in code checks for one email from one IP address in a day; Безпека
 * counts its refusals with the email's own day.
 */
const CODE_CHECKS_PER_EMAIL_PER_IP_PER_DAY = { requests: 25, windowSeconds: DAY } as const;

/**
 * The same checks from one network of IPv6 addresses (`ipNetwork`): more than
 * one address may make, and half of the email's day, so one network never
 * keeps the reader's right code out.
 */
const CODE_CHECKS_PER_EMAIL_PER_NETWORK_PER_DAY = { requests: 50, windowSeconds: DAY } as const;

/** Counts the sign-in requests against their limits. */
export interface SignInLimits {
  /** Counts a Sign-in code request from the IP address for the email; none when it may be sent. */
  codeRequest(email: string, ip: string): Promise<TooManyRequests | undefined>;
  /** Counts a Sign-in code check from the IP address for the email; none when it may be checked. */
  codeCheck(email: string, ip: string): Promise<TooManyRequests | undefined>;
  /** Counts a Google sign-in from the IP address; none when its token may be verified. */
  googleSignIn(ip: string): Promise<TooManyRequests | undefined>;
  /** Counts an Apple sign-in from the IP address; none when its token may be verified. */
  appleSignIn(ip: string): Promise<TooManyRequests | undefined>;
}

export function createSignInLimits({
  rateLimits,
  signInCounts,
  signInBlocks,
  clock,
}: {
  rateLimits: RateLimits;
  signInCounts: SignInCounts;
  signInBlocks: SignInBlocks;
  clock: Clock;
}): SignInLimits {
  // A refusal adds one to its limit's count of the day, for Безпека, and to
  // the hour's that tells the owner.
  const count = async (
    limit: SignInLimit,
    subject: string,
    requestLimit: RequestLimit = SIGN_IN_LIMITS[limit],
  ) => {
    const now = clock.now();
    const refused = await countRequest(rateLimits, `${limit}:${subject}`, requestLimit, now);
    if (refused !== undefined) {
      await signInCounts.add({ kind: 'refused', limit }, kyivDateOf(now));
      await signInBlocks.refused('reader');
    }
    return refused;
  };

  return {
    // A request the IP address may not make leaves the email's codes uncounted,
    // and one the hour refuses leaves the day's uncounted.
    codeRequest: async (email, ip) =>
      (await count('codeRequestsPerIp', ipSubject(ip))) ??
      (await count('codesPerEmail', email)) ??
      count('codesPerEmailPerDay', email),
    // A check the IP address may not make for the email leaves the email's day uncounted.
    codeCheck: async (email, ip) =>
      (await count('codeChecksPerIp', ipSubject(ip))) ??
      (await count(
        'codeChecksPerEmailPerDay',
        `${ipSubject(ip)} ${email}`,
        CODE_CHECKS_PER_EMAIL_PER_IP_PER_DAY,
      )) ??
      (await count(
        'codeChecksPerEmailPerDay',
        `network ${ipNetwork(ip)} ${email}`,
        CODE_CHECKS_PER_EMAIL_PER_NETWORK_PER_DAY,
      )) ??
      count('codeChecksPerEmailPerDay', email),
    googleSignIn: (ip) => count('googleSignInsPerIp', ipSubject(ip)),
    appleSignIn: (ip) => count('appleSignInsPerIp', ipSubject(ip)),
  };
}
