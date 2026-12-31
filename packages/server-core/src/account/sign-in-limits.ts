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
 * The day's limits per email (#649) cap how many guesses one email takes: 100
 * a day at most, against a million codes. 60 are checks from any address, 25
 * from one; the other 40 are one check for each code a day sends the email
 * (`codesPerEmailPerDay`), kept for the address the code was asked from.
 * The codes and the checks of one email count per IP address under a ceiling
 * of the email over them (#2731), so the requests of one address never
 * keep the reader at another from asking for a code or signing in with it.
 */
const SIGN_IN_LIMITS = {
  /** Sign-in codes sent to one email, asked from every IP address together. */
  codesPerEmail: { requests: 20, windowSeconds: HOUR },
  /** Sign-in codes sent to one email in a day, asked from every IP address together. */
  codesPerEmailPerDay: { requests: 40, windowSeconds: DAY },
  /** Checks of the codes waiting for one email in a day, from every IP address together. */
  codeChecksPerEmailPerDay: { requests: 60, windowSeconds: DAY },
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
 * addresses (`ipNetwork`) has `NETWORK_SHARE` times as much, less than the
 * email's own, so it never keeps the reader at another out.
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
 * The one check kept for the address a code was asked from, once every
 * address together has used the email's day: each code it asks for gives it
 * anew, for as long as a code signs in.
 */
const ASKER_CHECK = { requests: 1, windowSeconds: 10 * 60 } as const;
/**
 * The most checks of an email's day, the 60 of every address together and the
 * kept ones, one for each of the 40 codes a day sends the email
 * (`codesPerEmailPerDay`). They have a count of their own, so a kept check
 * takes none of the 60.
 */
const CHECKS_WITH_KEPT = { requests: 100, windowSeconds: DAY } as const;
const askedKey = (email: string, ip: string) => `codeAsked:${ipSubject(ip)} ${email}`;
const askerCheckKey = (email: string, ip: string) => `askerCheck:${ipSubject(ip)} ${email}`;

/** Marks the code of the number as spent for every address, for as long as it would sign in. */
const codeSpentKey = (email: string, number: number) => `codeSpent:${email} ${String(number)}`;
const CODE_SPENT_MARK = { requests: 1, windowSeconds: 10 * 60 } as const;

/**
 * The key that counts the codes sent to the email, so its count names the one
 * waiting. Its limit only bounds the window: the codes of an email never reach it.
 */
const codeNumberKey = (email: string) => `codeNumber:${email}`;
const CODE_NUMBERS = { requests: 1000, windowSeconds: DAY } as const;

/** A try of the waiting code, with how many the address has left, and the code's number. */
export interface CodeTry {
  readonly ok: true;
  readonly triesLeft: number;
  readonly codeNumber: number;
}

/** The waiting code takes no more tries. */
interface CodeSpent {
  readonly ok: false;
  readonly reason: 'too-many-tries';
}
const codeSpent: CodeSpent = { ok: false, reason: 'too-many-tries' };

/** Counts the sign-in requests against their limits. */
export interface SignInLimits {
  /** Counts a Sign-in code request from the IP address for the email; none when it may be sent. */
  codeRequest(email: string, ip: string): Promise<TooManyRequests | undefined>;
  /** Counts a Sign-in code check from the IP address, for any email; none when it may go on. */
  codeCheck(ip: string): Promise<TooManyRequests | undefined>;
  /**
   * Notes that a new code, asked from the IP address, waits for the email:
   * every address has all its tries of it, and this one its own check.
   */
  codeSent(email: string, ip: string): Promise<void>;
  /**
   * Takes a try of the code waiting for the email from the IP address, which
   * counts in the email's day. A code spent for the address or for all is no
   * code waiting, so it counts nothing.
   */
  codeTry(email: string, ip: string): Promise<CodeTry | CodeSpent | TooManyRequests>;
  /** Notes that the code of the try is spent for every address. */
  codeSpent(email: string, codeTry: CodeTry): Promise<void>;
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
  hasAccount,
  clock,
}: {
  rateLimits: RateLimits;
  signInCounts: SignInCounts;
  signInBlocks: SignInBlocks;
  codeEmails: CodeEmails;
  hasAccount: (email: string) => Promise<boolean>;
  clock: Clock;
}): SignInLimits {
  // A refusal adds one to its limit's count of the day, for Безпека, and to
  // the hour's that tells the owner.
  const noteRefusal = async (limit: SignInLimit) => {
    await signInCounts.add({ kind: 'refused', limit }, kyivDateOf(clock.now()));
    await signInBlocks.refused('reader');
  };

  const count = async (
    limit: SignInLimit,
    subject: string,
    requestLimit: RequestLimit = SIGN_IN_LIMITS[limit],
  ) => {
    const key = `${limit}:${subject}`;
    const refused = await countRequest(rateLimits, key, requestLimit, clock.now());
    if (refused !== undefined) await noteRefusal(limit);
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
    const refused = await codeEmails.take(await hasAccount(email));
    if (refused === undefined) return undefined;
    for (const limit of ['codesPerEmail', 'codesPerEmailPerDay'] as const) {
      await rateLimits.giveBack(`${limit}:${ipSubject(ip)} ${email}`, 1);
      await rateLimits.giveBack(`${limit}:network ${ipNetwork(ip)} ${email}`, 1);
      await rateLimits.giveBack(`${limit}:${email}`, 1);
    }
    await signInBlocks.refused('reader');
    return refused;
  };

  /** Takes back a check that was compared with no code, so it counts in no day. */
  const giveBackAll = async (keys: readonly string[]) => {
    for (const key of keys) await rateLimits.giveBack(key, 1);
  };

  /**
   * Counts a check in the email's day, the narrowest limit first, and answers
   * the keys it counted under. Once the checks the address shares with others
   * are used up, it has its own check of a code it asked for; an address that
   * has none left finds the code spent, since a code it asks for brings one.
   * A check that is refused or finds the code spent counts nothing.
   */
  const countCheck = async (
    email: string,
    ip: string,
  ): Promise<
    | { readonly ok: true; readonly counted: readonly string[]; readonly lastOfCode: boolean }
    | CodeSpent
    | TooManyRequests
  > => {
    const limit = 'codeChecksPerEmailPerDay';
    const now = clock.now();
    const counted: string[] = [];
    const take = async (key: string, requestLimit: RequestLimit) => {
      const refused = await countRequest(rateLimits, key, requestLimit, now);
      if (refused === undefined) counted.push(key);
      return refused;
    };
    const refuse = async <Refusal>(refusal: Refusal) => {
      await giveBackAll(counted);
      await noteRefusal(limit);
      return refusal;
    };

    const ownOut = await take(`${limit}:${ipSubject(ip)} ${email}`, PER_EMAIL_PER_IP[limit]);
    if (ownOut !== undefined) return refuse(ownOut);

    const network = networkOf(ip);
    const sharedOut =
      (network === undefined
        ? undefined
        : await take(
            `${limit}:network ${network} ${email}`,
            forNetwork(PER_EMAIL_PER_IP[limit]),
          )) ?? (await take(`${limit}:${email}`, SIGN_IN_LIMITS[limit]));
    if (sharedOut !== undefined) {
      const asked = await rateLimits.peek(askedKey(email, ip), now);
      if (asked === undefined) return refuse(codeSpent);
      const keptOut = await take(askerCheckKey(email, ip), ASKER_CHECK);
      if (keptOut !== undefined) return refuse(codeSpent);
    }

    // Last, so a check with no place of its own never holds one of the 100.
    const dayOut = await take(`${limit}:all ${email}`, CHECKS_WITH_KEPT);
    if (dayOut !== undefined) return refuse(dayOut);
    return { ok: true, counted, lastOfCode: sharedOut !== undefined };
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
    codeCheck: (ip) => count('codeChecksPerIp', ipSubject(ip)),
    async codeSent(email, ip) {
      const now = clock.now();
      await rateLimits.take(codeNumberKey(email), CODE_NUMBERS, now, 1);
      await rateLimits.clear(askerCheckKey(email, ip));
      await rateLimits.clear(askedKey(email, ip));
      await rateLimits.take(askedKey(email, ip), ASKER_CHECK, now, 1);
    },
    async codeTry(email, ip) {
      const now = clock.now();
      const codeNumber = (await rateLimits.peek(codeNumberKey(email), now))?.count ?? 0;
      const spent = await rateLimits.peek(codeSpentKey(email, codeNumber), now);
      if (spent !== undefined) return codeSpent;
      const check = await countCheck(email, ip);
      if (!check.ok) return check;

      const network = networkOf(ip);
      const tries: readonly (readonly [string, RequestLimit])[] = [
        [ipSubject(ip), CODE_TRIES_PER_IP],
        ...(network === undefined
          ? []
          : [[`network ${network}`, forNetwork(CODE_TRIES_PER_IP)] as const]),
      ];
      let triesLeft = check.lastOfCode ? 0 : Infinity;
      for (const [subject, limit] of tries) {
        const key = `codeTries:${subject} ${email} ${String(codeNumber)}`;
        const { taken } = await rateLimits.take(key, limit, now, 1);
        if (!taken) {
          // The code is not compared, so the check counts in no day.
          await giveBackAll(check.counted);
          return codeSpent;
        }
        const taking = (await rateLimits.peek(key, now))?.count ?? 1;
        triesLeft = Math.min(triesLeft, limit.requests - taking);
      }
      return { ok: true, triesLeft, codeNumber };
    },
    async codeSpent(email, { codeNumber }) {
      await rateLimits.take(codeSpentKey(email, codeNumber), CODE_SPENT_MARK, clock.now(), 1);
    },
    googleSignIn: (ip) => count('googleSignInsPerIp', ipSubject(ip)),
    appleSignIn: (ip) => count('appleSignInsPerIp', ipSubject(ip)),
  };
}
