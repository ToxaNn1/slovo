import { AccountEmailSchema, fill } from '@slovo/contracts';
import { ACCOUNTS_PAGE_SIZE, SIGN_IN_LIMITS, type SignInLimit } from '@slovo/contracts/admin-api';

import type { ActionEntry } from '../admin/admin-access';
import type { EditionRegistry, NotServing } from '../edition/edition-registry';
import type {
  AccountRecord,
  AccountsPage,
  AppleRevocation,
  AppleRevoker,
  RecordedSignInMethod,
  AppleVerifier,
  Authenticator,
  Clock,
  CodeCheck,
  GoogleVerifier,
  Mailer,
  RateLimits,
  RequestLimit,
  SignInCounts,
  SignInEvent,
  ReaderAccount,
  SessionTimes,
  RecordChange,
  SignedIn,
  UserRecords,
} from '../ports';
import type { TooManyRequests } from '../rate-limit';
import {
  countPerKyivDay,
  kyivDateOf,
  kyivDaysSince,
  lastKyivDays,
  type DayCount,
} from '../kyiv-days';
import { createSignInLimits, type CodeTry } from './sign-in-limits';
import type { SignInBlocks } from '../sign-in-blocks';
import type { CodeEmails } from './code-emails';

/** The Kyiv days the count of new Accounts covers, today included. */
const SIGNUP_DAYS = 7;

/** What an email that is not an email gets. */
interface InvalidEmail {
  readonly ok: false;
  readonly reason: 'invalid-email';
}

/** Why a Google identity token signs nobody in. */
interface GoogleRefused {
  readonly ok: false;
  readonly reason: 'invalid-token' | 'foreign-audience' | 'unverified-email';
}

/** Why an Apple identity token signs nobody in. */
interface AppleRefused {
  readonly ok: false;
  readonly reason: 'invalid-token' | 'foreign-audience';
}

/** What a token that carries no Session that is on gets. */
interface Unauthorized {
  readonly ok: false;
  readonly reason: 'unauthorized';
}

declare const opened: unique symbol;

/**
 * A Session that is on, with its Account. Only `Accounts.session` opens one,
 * from the token the request carries, so an action on a Session acts on its
 * own Account, never on one a request names.
 */
export interface Session {
  /** Names the Session, as its token does, but signs nothing in. */
  readonly id: string;
  readonly token: string;
  readonly account: AccountRecord;
  readonly [opened]: true;
}

/** The Account rules of the backend: the Sign-in methods and Sessions. */
export interface Accounts {
  /**
   * Sends a new Sign-in code to the email in the language of the Edition. The
   * answer is the same whether or not the email has an Account, but for the
   * part of the emails' total kept for the Accounts (`CODE_EMAIL_LIMITS`). An
   * Edition that doesn't serve the Account is refused, and so is an email that
   * is not an email, or a request from the IP address `ip` or for the email
   * over its limit; nothing is sent then. A request within 60 s of a code sent to the
   * email is a repeat: it answers as sent, sends nothing and counts against
   * no limit, until that code signs in or its tries are spent (ADR 0227), or
   * when only the address that asked for it can still sign in with it.
   */
  requestCode(
    email: string,
    editionId: string,
    ip: string,
  ): Promise<{ readonly ok: true } | InvalidEmail | NotServing | TooManyRequests>;
  /**
   * Signs in with the code last sent to the email; the first right code
   * creates the Account. A check from the IP address `ip` over its limit, or
   * of a code waiting for the email over the email's, is refused, and so is a
   * code whose Edition no longer serves the Account, as after a Kill of it. The code counts only in the
   * Edition kept with it when it was asked (ticket #2223); one kept with
   * none is no code waiting.
   */
  verifyCode(
    email: string,
    code: string,
    ip: string,
  ): Promise<CodeCheck | InvalidEmail | NotServing | TooManyRequests>;
  /**
   * Signs in with a Google identity token (ADR 0047): the token must check
   * against Google's keys, be for SLOVO and carry an email Google verified.
   * The email's Account is the one any Sign-in method reaches; the first
   * sign-in of an email creates it. An email Google doesn't host opens an
   * Account that exists only for a Google identity recorded with it already:
   * another is refused as an unverified email. An Edition that doesn't serve Google
   * sign-in, or a backend with no Google client id, refuses as switched off,
   * and so does a request from the IP address `ip` over its limit.
   */
  signInWithGoogle(
    idToken: string,
    editionId: string,
    ip: string,
  ): Promise<({ readonly ok: true } & SignedIn) | GoogleRefused | NotServing | TooManyRequests>;
  /**
   * Signs in with an Apple identity token (ADR 0047): the token must check
   * against Apple's keys and be for the Edition's app, by its bundle id. Its
   * email claim, a private relay address included, names the Account any
   * Sign-in method reaches; the first sign-in of an email creates it. An
   * Edition that doesn't serve Sign in with Apple refuses as switched off,
   * and so does a request from the IP address `ip` over its limit. With the
   * raw `nonce` the app sent, the token must carry its hash (#2736).
   */
  signInWithApple(
    idToken: string,
    editionId: string,
    ip: string,
    nonce?: string,
  ): Promise<({ readonly ok: true } & SignedIn) | AppleRefused | NotServing | TooManyRequests>;
  /**
   * The Session the token carries, the one way to act on an Account; using a
   * Session extends it. Without a token, or with one that carries no Session
   * that is on, it is unauthorized.
   */
  session(
    token: string | undefined,
  ): Promise<{ readonly ok: true; readonly session: Session } | Unauthorized>;
  /** The Google and Apple sign-in methods recorded for the Session's Account. */
  signInMethodsOf(session: Session): Promise<readonly RecordedSignInMethod[]>;
  /** Ends the Session; the Account's other Sessions go on. */
  signOut(session: Session): Promise<void>;
  /** Ends every Session of the Session's Account, its own included. */
  signOutEverywhere(session: Session): Promise<void>;
  /**
   * Deletes the Session's Account at once and for good, with its Sessions,
   * sign-in methods, the records Sync keeps of it in every Edition and the
   * Sign-in codes waiting for its email. The email may then sign in to a
   * new, empty Account. With Apple's fresh authorization code it first
   * revokes SLOVO at Apple and answers how that went; a revocation that
   * fails holds back no deletion. Without a code it answers none.
   */
  delete(session: Session, appleAuthorizationCode?: string): Promise<AppleRevocation | undefined>;
  /**
   * One page from 1 of every Account, newest first, for the owner admin alone,
   * which names Accounts other than the Session's own; a `search`
   * keeps those whose email holds it, in any case. Past the last page it
   * lists none.
   */
  list(query: { readonly page: number; readonly search: string }): Promise<AccountsPage>;
  /** The Accounts made on each of the last SIGNUP_DAYS Kyiv days, oldest first, for the owner admin alone. */
  signupsPerDay(): Promise<readonly DayCount[]>;
  /**
   * The Accounts of each Sign-in method, for the owner admin alone: a Sign-in
   * code reaches every Account, Apple and Google those with one recorded.
   */
  signInMethodCounts(): Promise<SignInMethodCounts>;
  /**
   * The Sign-in codes sent and the refusals of each sign-in limit on each of
   * the last `days` Kyiv days, oldest first, for the owner admin alone.
   */
  signInCountsOver(days: number): Promise<SignInCountsByDay>;
  /**
   * The Account of the id with, for every Edition it syncs, the records Sync
   * keeps of it in the order they were kept, tombstones left out, up to
   * `ACCOUNT_NODES` of JSON, more than the app ever writes; for the
   * owner admin alone, which reads them and never changes them.
   * None when no Account has the id.
   */
  get(accountId: string): Promise<AccountWithRecords | undefined>;
  /**
   * Deletes the email's Account as `delete` does a Session's, for the owner
   * admin alone, with the Action log's entry of the Account deleted in the
   * same write, and answers the Account deleted; none, and nothing changes,
   * when the email has no Account.
   */
  deleteByEmail(
    email: string,
    entryOf: (deleted: AccountRecord) => ActionEntry,
  ): Promise<AccountRecord | undefined>;
}

/** An Account as the owner admin opens it, with the records Sync keeps of it per Edition. */
/** The Accounts of each Sign-in method; a Sign-in code reaches every Account. */
export type SignInMethodCounts = Readonly<Record<'code' | RecordedSignInMethod, number>>;

export interface AccountWithRecords extends ReaderAccount {
  readonly sessions: readonly SessionTimes[];
  readonly editions: readonly {
    readonly editionId: string;
    readonly records: readonly RecordChange[];
  }[];
}

/** The email as the backend keeps it, by `AccountEmailSchema`; none when it is not an email. */
function normalised(email: string): string | undefined {
  return AccountEmailSchema.safeParse(email).data;
}

const invalidEmail: InvalidEmail = { ok: false, reason: 'invalid-email' };
const invalidToken = { ok: false, reason: 'invalid-token' } as const;
const switchedOff: NotServing = { ok: false, reason: 'switched-off' };
const unauthorized: Unauthorized = { ok: false, reason: 'unauthorized' };

/** The Sign-in counts of a period, every Kyiv day of it named, oldest first. */
export interface SignInCountsByDay {
  readonly codesSent: readonly DayCount[];
  /** Every sign-in limit, in `SIGN_IN_LIMITS` order. */
  readonly refusals: readonly {
    readonly limit: SignInLimit;
    readonly perDay: readonly DayCount[];
  }[];
  /** The refusals of the Words not found by Search, of `COUNTER_LIMITS`. */
  readonly counterRefusals: { readonly searchNotFoundPerIp: readonly DayCount[] };
}

/** No code waits for the email, or none kept with its Edition. */
const codeExpired = { ok: false, reason: 'code-expired' } as const;
const codeSpent = { ok: false, reason: 'too-many-tries' } as const;

/** The check as the address with `ownTriesLeft` sees it: a wrong code leaves no more tries than its own. */
function withTriesOf(ownTriesLeft: number, check: CodeCheck): CodeCheck {
  if (check.ok || check.reason !== 'wrong-code') return check;
  const triesLeft = Math.min(ownTriesLeft, check.triesLeft);
  return triesLeft > 0 ? { ...check, triesLeft } : codeSpent;
}

/**
 * The most JSON the owner admin reads of one Account, in nodes: a record, an
 * array, an object and each value after a comma counts one. A record of the
 * app has about four, so the 120 000 an Edition keeps take half of it.
 */
const ACCOUNT_NODES = 1_000_000;

/**
 * How long after a Sign-in code was sent to an email a request for another is
 * taken as a repeat of the same request, in seconds: the app's own wait
 * before «Надіслати ще раз» (ADR 0227).
 */
const REPEAT_WINDOW: RequestLimit = { requests: 1, windowSeconds: 60 };

/** The key that holds when a Sign-in code was last sent to the email. */
const codeSentKey = (email: string) => `codeSent:${email}`;

export function createAccounts({
  editions,
  authenticator,
  google,
  apple,
  appleRevoker,
  bundleId,
  mailer,
  rateLimits,
  signInCounts,
  signInBlocks,
  codeEmails,
  records,
  clock,
}: {
  editions: EditionRegistry;
  authenticator: Authenticator;
  google: GoogleVerifier;
  apple: AppleVerifier;
  /** Revokes SLOVO at Apple when an Account with Sign in with Apple is deleted. */
  appleRevoker: AppleRevoker;
  /** The app's bundle id, SLOVO's client id at Apple (ADR 0047), from the AppConfig. */
  bundleId: string;
  mailer: Mailer;
  rateLimits: RateLimits;
  /** The Sign-in codes sent and the refusals of the sign-in limits, for Безпека. */
  signInCounts: SignInCounts;
  /** Tells the owner when the sign-in limits refuse more than an hour should hold. */
  signInBlocks: SignInBlocks;
  /** The total of emails with a Sign-in code, which every reader shares. */
  codeEmails: CodeEmails;
  records: UserRecords;
  clock: Clock;
}): Accounts {
  const limits = createSignInLimits({
    rateLimits,
    signInCounts,
    signInBlocks,
    codeEmails,
    hasAccount: async (email) => (await authenticator.accountOf(email)) !== undefined,
    clock,
  });
  /** Checks the code as the address with the try sees it, and notes what came of it. */
  const checkTry = async (email: string, code: string, ownTry: CodeTry): Promise<CodeCheck> => {
    const check = await authenticator.checkCode(email, code);
    await limits.codeTried(email, ownTry, check);
    return withTriesOf(ownTry.triesLeft, check);
  };
  return {
    async requestCode(typedEmail, editionId, ip) {
      const email = normalised(typedEmail);
      if (email === undefined) return invalidEmail;
      const serving = await editions.serving(editionId, 'account');
      if (!serving.ok) return serving;
      const { edition } = serving;
      // A repeat of a request whose code was just sent, as an app's try again
      // of an answer that came late, sends nothing and counts nothing: the
      // first code stays the one that signs in (ADR 0227). The minute is
      // claimed before the code is made, so a repeat that comes while the
      // first email is on its way is one too (bug hunt 25.12, finding 7).
      const claimed = await rateLimits.take(codeSentKey(email), REPEAT_WINDOW, clock.now(), 1);
      // Another address may have asked for that code when only the address that
      // asked can still sign in with it: then this one gets a code of its own.
      if (!claimed.taken && !(await limits.needsOwnCode(email, ip))) return { ok: true };
      try {
        const overLimit = await limits.codeRequest(email, ip);
        if (overLimit !== undefined) {
          await rateLimits.clear(codeSentKey(email));
          return overLimit;
        }
        const code = await authenticator.createCode(email, editionId);
        await limits.codeSent(email, ip);
        const values = { code, name: edition.config.accountName };
        await mailer.send({
          to: email,
          senderName: edition.config.displayName,
          subject: fill(edition.strings.email.subject, values),
          text: fill(edition.strings.email.body, values),
        });
      } catch (error) {
        // No email left, so the next request sends one.
        await rateLimits.clear(codeSentKey(email));
        throw error;
      }
      await signInCounts.add({ kind: 'code-sent' }, kyivDateOf(clock.now()));
      return { ok: true };
    },

    async verifyCode(typedEmail, code, ip) {
      const email = normalised(typedEmail);
      if (email === undefined) return invalidEmail;
      const overLimit = await limits.codeCheck(ip);
      if (overLimit !== undefined) return overLimit;
      // The code counts only in the Edition kept with it when it was asked
      // (ticket #2223): a code kept with none is no code waiting.
      const editionId = await authenticator.codeEdition(email);
      if (editionId === undefined) return codeExpired;
      const serving = await editions.serving(editionId, 'account');
      if (!serving.ok) return serving;
      // Only a try of a code that waits counts in the email's day. An address
      // out of its own tries has spent the code for itself alone: it waits on
      // for the reader at another.
      const ownTry = await limits.codeTry(email, ip);
      if (!ownTry.ok && ownTry.reason === 'too-many-requests') return ownTry;
      const check = ownTry.ok ? await checkTry(email, code, ownTry) : codeSpent;
      // A code that signed in or is spent waits no more: the next request sends a new one.
      if (check.ok || check.reason === 'too-many-tries') await rateLimits.clear(codeSentKey(email));
      return check;
    },

    async signInWithGoogle(idToken, editionId, ip) {
      const serving = await editions.serving(editionId, 'googleSignIn');
      if (!serving.ok) return serving;
      const overLimit = await limits.googleSignIn(ip);
      if (overLimit !== undefined) return overLimit;

      const check = await google.verify(idToken);
      if (!check.ok) return check.reason === 'not-configured' ? switchedOff : check;
      const { identity } = check;
      if (!identity.emailVerified) return { ok: false, reason: 'unverified-email' };
      // Google gives emails, so one that is not an email is no token of Google's.
      const email = normalised(identity.email);
      if (email === undefined) return invalidToken;
      const signedIn = await authenticator.signInWithGoogle({ ...identity, email });
      // The reader is told to sign in with a code, which the mailbox itself proves.
      if (signedIn === undefined) return { ok: false, reason: 'unverified-email' };
      return { ok: true, ...signedIn };
    },

    async signInWithApple(idToken, editionId, ip, nonce) {
      const serving = await editions.serving(editionId, 'signInWithApple');
      if (!serving.ok) return serving;
      const overLimit = await limits.appleSignIn(ip);
      if (overLimit !== undefined) return overLimit;

      // The app's bundle id is SLOVO's client id at Apple (ADR 0047).
      const check = await apple.verify(idToken, bundleId, nonce);
      if (!check.ok) return check;
      // Apple gives emails, so one that is not an email is no token of Apple's.
      const email = normalised(check.identity.email);
      if (email === undefined) return invalidToken;
      const signedIn = await authenticator.signInWithApple({ ...check.identity, email });
      return { ok: true, ...signedIn };
    },

    async session(token) {
      if (token === undefined) return unauthorized;
      const found = await authenticator.sessionOf(token);
      if (found === undefined) return unauthorized;
      return { ok: true, session: { ...found, token } as Session };
    },

    signInMethodsOf: async ({ account }) =>
      (await authenticator.accountById(account.id))?.signInMethods ?? [],

    signOut: ({ token }) => authenticator.revoke(token),

    signOutEverywhere: ({ account }) => authenticator.revokeAll(account.id),

    async delete({ account }, appleAuthorizationCode) {
      const revocation =
        appleAuthorizationCode === undefined
          ? undefined
          : await appleRevoker
              .revoke(appleAuthorizationCode, bundleId)
              .catch((error: unknown): AppleRevocation => ({
                ok: false,
                reason: 'failed',
                error: error instanceof Error ? error : new Error('The Apple revocation failed'),
              }));
      await authenticator.delete(account);
      return revocation;
    },

    list: ({ page, search }) =>
      authenticator.accounts({
        search: search.trim().toLowerCase(),
        offset: (page - 1) * ACCOUNTS_PAGE_SIZE,
        limit: ACCOUNTS_PAGE_SIZE,
      }),

    async signupsPerDay() {
      const now = clock.now();
      const made = await authenticator.accountsMadeSince(kyivDaysSince(now, SIGNUP_DAYS));
      return countPerKyivDay(made, now, SIGNUP_DAYS);
    },

    async signInCountsOver(days) {
      const dates = lastKyivDays(clock.now(), days);
      const counted = await signInCounts.since(dates[0] ?? kyivDateOf(clock.now()));
      const perDay = (matches: (event: SignInEvent) => boolean) =>
        dates.map((date) => ({
          date,
          count: counted
            .filter((kept) => kept.date === date && matches(kept.event))
            .reduce((sum, kept) => sum + kept.count, 0),
        }));
      return {
        codesSent: perDay((event) => event.kind === 'code-sent'),
        refusals: SIGN_IN_LIMITS.map((limit) => ({
          limit,
          perDay: perDay((event) => event.kind === 'refused' && event.limit === limit),
        })),
        counterRefusals: {
          searchNotFoundPerIp: perDay(
            (event) => event.kind === 'refused' && event.limit === 'searchNotFoundPerIp',
          ),
        },
      };
    },

    async signInMethodCounts() {
      const [code, recorded] = await Promise.all([
        authenticator.accountCount(),
        authenticator.recordedSignInMethodCounts(),
      ]);
      return { code, ...recorded };
    },

    async get(accountId) {
      // An unknown id reads no records.
      const found = await authenticator.accountById(accountId);
      if (found === undefined) return undefined;
      const [kept, sessions] = await Promise.all([
        records.ofAccount(accountId, ACCOUNT_NODES),
        authenticator.sessionTimesOf(accountId),
      ]);
      const byEdition = new Map<string, RecordChange[]>();
      for (const { editionId, key, value, changedAt } of kept) {
        const edition = byEdition.get(editionId) ?? [];
        edition.push({ key, value, changedAt });
        byEdition.set(editionId, edition);
      }
      return {
        ...found,
        sessions,
        editions: [...byEdition].map(([editionId, changes]) => ({ editionId, records: changes })),
      };
    },

    async deleteByEmail(typedEmail, entryOf) {
      const email = normalised(typedEmail);
      if (email === undefined) return undefined;
      const found = await authenticator.accountOf(email);
      if (found === undefined) return undefined;
      await authenticator.delete(found.account, { ...entryOf(found.account), at: clock.now() });
      return found.account;
    },
  };
}
