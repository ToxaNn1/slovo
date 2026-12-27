import type { SignInLimit } from '@slovo/contracts/admin-api';

import type { Clock, RateLimits, RequestLimit, SignInCounts } from '../ports';
import { kyivDateOf } from '../kyiv-days';
import { countRequest, ipNetwork, ipSubject, type TooManyRequests } from '../rate-limit';
import type { SignInBlocks } from '../sign-in-blocks';
import type { CodeEmails } from './code-emails';

const HOUR = 60 * 60;
const DAY = 24 * HOUR;

/**
 * The limits of signing in (spec #333): how many requests a window of time
 * takes, per email and per IP address. A request over a limit is refused.
 * The day's limits per email (#649) cap how many guesses one email takes: 25
 * checks a day from one IP address and 100 from all, against a million codes.
 * The codes and the checks of one email count per IP address under a ceiling
 * of the email 4 times higher (#2731), so the requests of one address never
 * keep the reader at another from asking for a code or signing in with it.
 */
const SIGN_IN_LIMITS = {
  /** Sign-in codes sent to one email, asked from every IP address together. */
  codesPerEmail: { requests: 20, windowSeconds: HOUR },
  /** Sign-in codes sent to one email in a day, asked from every IP address together. */
  codesPerEmailPerDay: { requests: 40, windowSeconds: DAY },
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
 * The limits of one IP address for one email, a tighter part of the email's
 * own limits; Безпека counts their refusals with those. One network of IPv6
 * addresses (`ipNetwork`) has `NETWORK_SHARE` times as much, half of the
 * email's own at the most, so it never keeps the reader at another out.
 */
const PER_EMAIL_PER_IP = {
  codesPerEmail: { requests: 5, windowSeconds: HOUR },
  codesPerEmailPerDay: { requests: 10, windowSeconds: DAY },
  codeChecksPerEmailPerDay: { requests: 25, windowSeconds: DAY },
} as const satisfies Partial<Record<SignInLimit, RequestLimit>>;
const NETWORK_SHARE = 2;

/** The limit of one IP address for one email, as an IPv6 network has it. */
const forNetwork = ({ requests, windowSeconds }: RequestLimit): RequestLimit => ({
  requests: requests * NETWORK_SHARE,
  windowSeconds,
});

/** The network of an IPv6 address; none for an IPv4 address, which has no wider one to count. */
function networkOf(ip: string): string | undefined {
  const network = ipNetwork(ip);
  return network === ipSubject(ip) ? undefined : network;
}

/**
 * Sign-in code requests from one IPv6 /48, twice what one address may ask, so
 * no address takes it all; Безпека counts its refusals with the IP address's.
 */
const CODE_REQUESTS_PER_SITE = { requests: 240, windowSeconds: HOUR } as const;

/**
 * Sign-in code requests in a day from one IP address, which a carrier may
 * share among many readers, and from one IPv6 /48: a small part of the total
 * of every reader. Безпека counts their refusals with the IP address's.
 */
const CODE_REQUESTS_PER_IP_PER_DAY = { requests: 300, windowSeconds: DAY } as const;
const CODE_REQUESTS_PER_SITE_PER_DAY = { requests: 600, windowSeconds: DAY } as const;

/**
 * The tries one IP address has of the code waiting for an email, for as long
 * as a code signs in. The code itself takes more before it is spent
 * (`Authenticator.checkCode`), so one address spends it only for itself.
 */
const CODE_TRIES_PER_IP = { requests: 5, windowSeconds: 10 * 60 } as const;

/**
 * The key that counts the codes sent to the email, so its count names the one
 * waiting. Its limit only bounds the window: the codes of an email never reach it.
 */
const codeNumberKey = (email: string) => `codeNumber:${email}`;
const CODE_NUMBERS = { requests: 1000, windowSeconds: DAY } as const;

/** Counts the sign-in requests against their limits. */
export interface SignInLimits {
  /** Counts a Sign-in code request from the IP address for the email; none when it may be sent. */
  codeRequest(email: string, ip: string): Promise<TooManyRequests | undefined>;
  /** Counts a Sign-in code check from the IP address for the email; none when it may be checked. */
  codeCheck(email: string, ip: string): Promise<TooManyRequests | undefined>;
  /** Notes that a new code waits for the email: every IP address has all its tries of it. */
  codeSent(email: string): Promise<void>;
  /**
   * Takes a try of the code waiting for the email from the IP address and
   * answers how many the address has left; none when it had none to take.
   */
  codeTry(email: string, ip: string): Promise<{ readonly triesLeft: number } | undefined>;
  /** Counts a Google sign-in from the IP address; none when its token may be verified. */
  googleSignIn(ip: string): Promise<TooManyRequests | undefined>;
  /** Counts an Apple sign-in from the IP address; none when its token may be verified. */
  appleSignIn(ip: string): Promise<TooManyRequests | undefined>;
}

export function createSignInLimits({
  rateLimits,
  signInCounts,
  signInBlocks,
  codeEmails,
  clock,
}: {
  rateLimits: RateLimits;
  signInCounts: SignInCounts;
  signInBlocks: SignInBlocks;
  codeEmails: CodeEmails;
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

  const countForIp = async (limit: keyof typeof PER_EMAIL_PER_IP, email: string, ip: string) => {
    const refused = await count(limit, `${ipSubject(ip)} ${email}`, PER_EMAIL_PER_IP[limit]);
    const network = networkOf(ip);
    if (refused !== undefined || network === undefined) return refused;
    return count(limit, `network ${network} ${email}`, forNetwork(PER_EMAIL_PER_IP[limit]));
  };

  const countSite = async (ip: string) => {
    const site = networkOf(ip);
    if (site === undefined) return undefined;
    return (
      (await count('codeRequestsPerIp', site, CODE_REQUESTS_PER_SITE)) ??
      count('codeRequestsPerIp', `day ${site}`, CODE_REQUESTS_PER_SITE_PER_DAY)
    );
  };

  // The total has no line of its own in Безпека: the owner has its Alert. A
  // refusal is no fault of the email's, so its own counts get the request back.
  const countEmail = async (email: string, ip: string) => {
    const refused = await codeEmails.take();
    if (refused === undefined) return undefined;
    for (const limit of ['codesPerEmail', 'codesPerEmailPerDay'] as const) {
      await rateLimits.giveBack(`${limit}:${ipSubject(ip)} ${email}`, 1);
      await rateLimits.giveBack(`${limit}:network ${ipNetwork(ip)} ${email}`, 1);
      await rateLimits.giveBack(`${limit}:${email}`, 1);
    }
    await signInBlocks.refused('reader');
    return refused;
  };

  return {
    // The narrowest first: a request the IP address may not make leaves the
    // email's codes uncounted, one the hour refuses leaves the day's, and only
    // an email about to be sent counts in the total of every reader.
    codeRequest: async (email, ip) =>
      (await count('codeRequestsPerIp', ipSubject(ip))) ??
      (await count('codeRequestsPerIp', `day ${ipSubject(ip)}`, CODE_REQUESTS_PER_IP_PER_DAY)) ??
      (await countSite(ip)) ??
      (await countForIp('codesPerEmail', email, ip)) ??
      (await countForIp('codesPerEmailPerDay', email, ip)) ??
      (await count('codesPerEmail', email)) ??
      (await count('codesPerEmailPerDay', email)) ??
      countEmail(email, ip),
    // A check the IP address may not make for the email leaves the email's day uncounted.
    codeCheck: async (email, ip) =>
      (await count('codeChecksPerIp', ipSubject(ip))) ??
      (await countForIp('codeChecksPerEmailPerDay', email, ip)) ??
      count('codeChecksPerEmailPerDay', email),
    async codeSent(email) {
      await rateLimits.take(codeNumberKey(email), CODE_NUMBERS, clock.now(), 1);
    },
    async codeTry(email, ip) {
      const now = clock.now();
      const number = (await rateLimits.peek(codeNumberKey(email), now))?.count ?? 0;
      const network = networkOf(ip);
      const counted: readonly (readonly [string, RequestLimit])[] = [
        [ipSubject(ip), CODE_TRIES_PER_IP],
        ...(network === undefined
          ? []
          : [[`network ${network}`, forNetwork(CODE_TRIES_PER_IP)] as const]),
      ];
      let triesLeft = Infinity;
      for (const [subject, limit] of counted) {
        const key = `codeTries:${subject} ${email} ${String(number)}`;
        const { taken } = await rateLimits.take(key, limit, now, 1);
        if (!taken) return undefined;
        const tries = (await rateLimits.peek(key, now))?.count ?? 1;
        triesLeft = Math.min(triesLeft, limit.requests - tries);
      }
      return { triesLeft };
    },
    googleSignIn: (ip) => count('googleSignInsPerIp', ipSubject(ip)),
    appleSignIn: (ip) => count('appleSignInsPerIp', ipSubject(ip)),
  };
}
