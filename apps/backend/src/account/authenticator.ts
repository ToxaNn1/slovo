import { createHmac } from 'node:crypto';

import { SIGN_IN_CODE_DIGITS } from '@slovo/contracts';
import type {
  AccountRecord,
  Authenticator,
  CodeCheck,
  RecordedSignInMethod,
} from '@slovo/server-core';
import { betterAuth } from 'better-auth';
import { drizzleAdapter } from 'better-auth/adapters/drizzle';
import { APIError } from 'better-auth/api';
import { bearer, emailOTP } from 'better-auth/plugins';
import {
  and,
  count,
  countDistinct,
  desc,
  eq,
  gt,
  gte,
  inArray,
  like,
  lte,
  notExists,
  type SQL,
  type SQLWrapper,
} from 'drizzle-orm';
import type { Logger } from 'pino';

import type { Database } from '../database/database';
import {
  accounts,
  actionLog,
  sessions,
  signInCodeEditions,
  signInCodes,
  signInMethods,
} from '../database/schema';

/**
 * The rules of a Sign-in code (spec #333). better-auth enforces them, so they
 * are the adapter's: the server Core only passes on what checking a code gives.
 * Its digits are the contract's, which the app checks a typed code by too.
 */
const SIGN_IN_CODE = {
  digits: SIGN_IN_CODE_DIGITS,
  /** How long a code signs in after it is sent. */
  validSeconds: 10 * 60,
  /**
   * How many codes may be tried from every IP address together, wrong ones
   * included, before the code is spent. One address has 5, which the server
   * Core counts (`CODE_TRIES_PER_IP`).
   */
  tries: 20,
} as const;

/** How long a Session lasts after its last use: one used now and then never ends. */
const SESSION_SECONDS = 90 * 24 * 60 * 60;

/** How better-auth names Google and Apple among the Sign-in methods. */
const GOOGLE = 'google';
const APPLE = 'apple';
const RECORDED: readonly RecordedSignInMethod[] = [GOOGLE, APPLE];

/** The Google and Apple sign-in methods among an Account's sign-in method rows, in one order. */
function recordedOf(methods: readonly { readonly providerId: string }[]) {
  return RECORDED.filter((method) => methods.some(({ providerId }) => providerId === method));
}

/** The kind of Sign-in code: better-auth's email OTP also has others SLOVO never uses. */
const SIGN_IN = 'sign-in';

/** How better-auth names the Sign-in code of an email in `sign_in_codes`. */
const codeIdentifier = (email: string) => `${SIGN_IN}-otp-${email}`;

/** A code's hash and the tries spent on it, from the value better-auth keeps: `<hash>:<tries>`. */
function readValue(value: string): { readonly hash: string; readonly triesSpent: number } {
  const colon = value.lastIndexOf(':');
  if (colon === -1) return { hash: value, triesSpent: 0 };
  return { hash: value.slice(0, colon), triesSpent: Number(value.slice(colon + 1)) };
}

/**
 * What the database keeps of the Sign-in code waiting for the email, expired
 * or not: its row's id and the code's hash; none when none is kept. For the
 * tests, which see what is kept without knowing how better-auth keeps it.
 */
export async function keptSignInCode(
  { db }: Database,
  email: string,
): Promise<{ readonly id: string; readonly hash: string } | undefined> {
  const [row] = await db
    .select()
    .from(signInCodes)
    .where(eq(signInCodes.identifier, codeIdentifier(email)))
    .orderBy(desc(signInCodes.createdAt))
    .limit(1);
  return row === undefined ? undefined : { id: row.id, hash: readValue(row.value).hash };
}

/**
 * Deletes what is kept of Sign-in codes that no longer sign in: every expired
 * code, then the Edition kept for an email no live code waits for, so no
 * email outlives its code (privacy policy: only an Account's email is kept).
 * Only the email `identifier` names, or every email when none is named.
 * better-auth reads the system clock, so `now` is the system time.
 */
async function deleteDeadCodes(db: Database['db'], now: Date, identifier?: string) {
  const ofIdentifier = (column: SQLWrapper) =>
    identifier === undefined ? undefined : eq(column, identifier);
  const codes = await db
    .delete(signInCodes)
    .where(and(lte(signInCodes.expiresAt, now), ofIdentifier(signInCodes.identifier)))
    .returning({ id: signInCodes.id });
  const editions = await db
    .delete(signInCodeEditions)
    .where(
      and(
        ofIdentifier(signInCodeEditions.identifier),
        notExists(
          db
            .select({ id: signInCodes.id })
            .from(signInCodes)
            .where(
              and(
                eq(signInCodes.identifier, signInCodeEditions.identifier),
                gt(signInCodes.expiresAt, now),
              ),
            ),
        ),
      ),
    )
    .returning({ identifier: signInCodeEditions.identifier });
  return { codes: codes.length, editions: editions.length };
}

/**
 * One run of the cleanup of Sign-in codes, for the hourly Cron: deletes every
 * expired code and every Edition kept for an email no live code waits for,
 * the rows kept before this cleanup existed included. Gives how many of each.
 */
export function cleanUpSignInCodes(
  { db }: Database,
  now: Date,
): Promise<{ readonly codes: number; readonly editions: number }> {
  return deleteDeadCodes(db, now, undefined);
}

/** How long a Session's expiry stays put before a use moves it on (better-auth's default). */
const SESSION_UPDATE_SECONDS = 24 * 60 * 60;

const codeExpired: CodeCheck = { ok: false, reason: 'code-expired' };
const tooManyTries: CodeCheck = { ok: false, reason: 'too-many-tries' };

/**
 * A Session's token in the signed form the bearer plugin gives and demands
 * (ADR 0030): the token, a dot and its HMAC-SHA256 with the secret in
 * base64, as better-auth signs its Session cookie. The tests prove the form
 * by using a token signed here.
 */
const signedToken = (token: string, secret: string) =>
  `${token}.${createHmac('sha256', secret).update(token).digest('base64')}`;

/** The headers that carry a Session's token to better-auth. */
const bearerHeaders = (token: string) => new Headers({ authorization: `Bearer ${token}` });

/** An Account as the server Core sees it, from better-auth's user. */
const accountRecord = ({ id, email, createdAt }: AccountRecord): AccountRecord => ({
  id,
  email,
  createdAt,
});

/**
 * better-auth configured for SLOVO: Sign-in codes by email (its email OTP
 * plugin, codes kept hashed) and Sessions carried as bearer tokens. Its tables
 * are renamed to the glossary (ADR 0030). Nothing reaches its own HTTP
 * endpoints: the backend calls its server API only.
 */
function createAuth({
  database: { db },
  secret,
  logger,
}: {
  database: Database;
  secret: string;
  logger: Logger;
}) {
  return betterAuth({
    secret,
    // Nothing reaches better-auth's endpoints or redirects, so its own
    // address is never used; it only quiets its warning.
    baseURL: 'http://localhost',
    database: drizzleAdapter(db, {
      provider: 'pg',
      schema: { accounts, signInMethods, sessions, signInCodes },
    }),
    user: { modelName: 'accounts' },
    account: {
      modelName: 'signInMethods',
      fields: { userId: 'accountId', accountId: 'providerAccountId' },
    },
    session: {
      modelName: 'sessions',
      fields: { userId: 'accountId' },
      expiresIn: SESSION_SECONDS,
      updateAge: SESSION_UPDATE_SECONDS,
    },
    verification: { modelName: 'signInCodes' },
    advanced: {
      database: { generateId: 'uuid' },
      // The backend keeps only the email (spec #333).
      ipAddress: { disableIpTracking: true },
    },
    // The sign-in limits are the server Core's, per email and per IP. better-auth's
    // own counts only requests to its HTTP endpoints, which nothing reaches.
    rateLimit: { enabled: false },
    telemetry: { enabled: false },
    // Only better-auth's message reaches the log: what it adds may hold an email.
    logger: {
      log: (level, message) => {
        logger[level]({ source: 'better-auth' }, message);
      },
    },
    plugins: [
      emailOTP({
        otpLength: SIGN_IN_CODE.digits,
        expiresIn: SIGN_IN_CODE.validSeconds,
        allowedAttempts: SIGN_IN_CODE.tries,
        storeOTP: 'hashed',
        // The server Core sends the email itself (createCode).
        sendVerificationOTP: () => Promise.resolve(),
      }),
      // A token must carry better-auth's signature, so the tokens in the
      // database alone sign nobody in (ADR 0030).
      bearer({ requireSignature: true }),
    ],
  });
}

/** The Authenticator on better-auth, over the backend's database. */
export function createAuthenticator(
  database: Database,
  { secret, logger }: { secret: string; logger: Logger },
): Authenticator {
  const auth = createAuth({ database, secret, logger });

  /** The Account the condition picks, with its Google and Apple sign-in methods; none when none matches. */
  async function readerAccountWhere(picks: SQL) {
    const [account] = await database.db.select().from(accounts).where(picks);
    if (account === undefined) return undefined;
    const methods = await database.db
      .select({ providerId: signInMethods.providerId })
      .from(signInMethods)
      .where(eq(signInMethods.accountId, account.id));
    return { account: accountRecord(account), signInMethods: recordedOf(methods) };
  }

  /**
   * The tries spent on the code waiting for the email: `expired` for a code
   * kept past its time, `out` for no row, which is also what a check sent at
   * the same moment sees while better-auth has the row out to spend a try.
   */
  async function triesSpent(email: string): Promise<number | 'expired' | 'out'> {
    const { internalAdapter } = await auth.$context;
    const code = await internalAdapter.findVerificationValue(codeIdentifier(email));
    if (code === null) return 'out';
    // better-auth reads the system clock, not the server Core's, so this does too.
    if (code.expiresAt.getTime() <= Date.now()) return 'expired';
    return readValue(code.value).triesSpent;
  }

  /**
   * better-auth's own social sign-in verifies the token itself, with no way
   * in for the server Core's verifiers, so the adapter does what it would:
   * finds or creates the Account, records the identity of the provider
   * (Google, Apple) as its Sign-in method and starts a Session (ADR 0047).
   * An identity that may open only its own Account (`opensAny` false) opens
   * one that exists only when recorded with it: none otherwise.
   */
  async function signInWith(
    providerId: typeof GOOGLE | typeof APPLE,
    { subject, email }: { readonly subject: string; readonly email: string },
    opensAny: boolean,
  ) {
    const { internalAdapter, secret } = await auth.$context;
    // By the tables, in one transaction with `on conflict`, so two first
    // sign-ins with one email meet on one Account and one Sign-in method:
    // with the renamed fields (ADR 0030) better-auth reads a Sign-in method
    // back with the Account's id where the subject should be. SLOVO asks for
    // no name; the email is the provider's, kept as better-auth keeps it.
    const user = await database.db.transaction(async (tx) => {
      const now = new Date();
      const kept = email.toLowerCase();
      const made = await tx
        .insert(accounts)
        .values({ email: kept, name: '', emailVerified: true, createdAt: now, updatedAt: now })
        .onConflictDoNothing({ target: accounts.email })
        .returning({ id: accounts.id });
      const [account] = await tx
        .select({ id: accounts.id, email: accounts.email, createdAt: accounts.createdAt })
        .from(accounts)
        .where(eq(accounts.email, kept));
      if (account === undefined) throw new Error('the Account of the sign-in was not written');
      if (!opensAny && made.length === 0) {
        const [recorded] = await tx
          .select({ id: signInMethods.id })
          .from(signInMethods)
          .where(
            and(
              eq(signInMethods.accountId, account.id),
              eq(signInMethods.providerId, providerId),
              eq(signInMethods.providerAccountId, subject),
            ),
          );
        if (recorded === undefined) return undefined;
      }
      await tx
        .insert(signInMethods)
        .values({
          accountId: account.id,
          providerId,
          providerAccountId: subject,
          createdAt: now,
          updatedAt: now,
        })
        // An identity already linked to another Account reached it by an
        // email the provider no longer gives: it moves to this one.
        .onConflictDoUpdate({
          target: [signInMethods.providerId, signInMethods.providerAccountId],
          set: { accountId: account.id, updatedAt: now },
        });
      return account;
    });
    if (user === undefined) return undefined;
    const session = await internalAdapter.createSession(user.id);
    return { token: signedToken(session.token, secret), account: accountRecord(user) };
  }

  /**
   * Checks the code against the one waiting for the email, as better-auth
   * does; `waitsNoMore` when the code signed in or expired, so nothing of its
   * email is kept any longer.
   */
  async function checkWaitingCode(
    email: string,
    code: string,
  ): Promise<{ readonly check: CodeCheck; readonly waitsNoMore: boolean }> {
    // A spent code stays spent, even for the right code, until a new one is sent.
    const spent = await triesSpent(email);
    if (spent === 'expired') return { check: codeExpired, waitsNoMore: true };
    if (spent !== 'out' && spent >= SIGN_IN_CODE.tries) {
      return { check: tooManyTries, waitsNoMore: false };
    }
    try {
      const { headers, response } = await auth.api.signInEmailOTP({
        body: { email, otp: code },
        returnHeaders: true,
      });
      // The bearer plugin gives the signed token here.
      const token = headers.get('set-auth-token');
      if (token === null) throw new Error('better-auth gave no Session token');
      return {
        check: { ok: true, token, account: accountRecord(response.user) },
        waitsNoMore: true,
      };
    } catch (error) {
      if (!(error instanceof APIError)) throw error;
      switch (error.body?.code) {
        case 'OTP_EXPIRED':
          return { check: codeExpired, waitsNoMore: true };
        case 'TOO_MANY_ATTEMPTS':
          return { check: tooManyTries, waitsNoMore: false };
        case 'INVALID_OTP': {
          const spentNow = await triesSpent(email);
          if (spentNow === 'expired') return { check: codeExpired, waitsNoMore: true };
          // With the row out, another check is spending a try (bug hunt 25.12,
          // finding 1): the code still waits, so this one counts as wrong.
          const known = spentNow === 'out' ? (spent === 'out' ? 0 : spent) + 1 : spentNow;
          const triesLeft = SIGN_IN_CODE.tries - known;
          const check: CodeCheck =
            triesLeft > 0 ? { ok: false, reason: 'wrong-code', triesLeft } : tooManyTries;
          return { check, waitsNoMore: false };
        }
        default:
          throw error;
      }
    }
  }

  return {
    async createCode(email, editionId) {
      const { internalAdapter } = await auth.$context;
      await internalAdapter.deleteVerificationByIdentifier(codeIdentifier(email));
      const code = await auth.api.createVerificationOTP({ body: { email, type: SIGN_IN } });
      const identifier = codeIdentifier(email);
      await database.db
        .insert(signInCodeEditions)
        .values({ identifier, editionId })
        .onConflictDoUpdate({ target: signInCodeEditions.identifier, set: { editionId } });
      return code;
    },

    async codeEdition(email) {
      const [row] = await database.db
        .select({ editionId: signInCodeEditions.editionId })
        .from(signInCodeEditions)
        .where(eq(signInCodeEditions.identifier, codeIdentifier(email)));
      return row?.editionId;
    },

    async checkCode(email, code) {
      const { check, waitsNoMore } = await checkWaitingCode(email, code);
      // A code that signed in or expired waits no more, so nothing of its
      // email is kept (the hourly cleanup takes the spent ones once expired).
      if (waitsNoMore) await deleteDeadCodes(database.db, new Date(), codeIdentifier(email));
      return check;
    },

    signInWithGoogle: (identity) => signInWith(GOOGLE, identity, identity.emailHosted),

    async signInWithApple(identity) {
      const signedIn = await signInWith(APPLE, identity, true);
      if (signedIn === undefined) throw new Error('an Apple identity opened no Account');
      return signedIn;
    },

    async sessionOf(token) {
      const session = await auth.api.getSession({ headers: bearerHeaders(token) });
      if (session === null) return undefined;
      return { id: session.session.id, account: accountRecord(session.user) };
    },

    async revoke(token) {
      // The signature checked, better-auth names the Session by the token it keeps.
      const session = await auth.api.getSession({
        headers: bearerHeaders(token),
        query: { disableRefresh: true },
      });
      if (session === null) return;
      const { internalAdapter } = await auth.$context;
      await internalAdapter.deleteSession(session.session.token);
    },

    async revokeAll(accountId) {
      const { internalAdapter } = await auth.$context;
      await internalAdapter.deleteUserSessions(accountId);
    },

    // better-auth's own deleteUser runs its deletes one by one, outside a
    // transaction, so the adapter deletes in one: the database's cascade takes
    // the Sessions, sign-in methods and Sync's records with the Account
    // (ADR 0030, 0041).
    async delete({ id, email }, logged) {
      await database.db.transaction(async (tx) => {
        await tx.delete(signInCodes).where(eq(signInCodes.identifier, codeIdentifier(email)));
        await tx
          .delete(signInCodeEditions)
          .where(eq(signInCodeEditions.identifier, codeIdentifier(email)));
        await tx.delete(accounts).where(eq(accounts.id, id));
        if (logged !== undefined) await tx.insert(actionLog).values(logged);
      });
    },

    accountOf: (email) => readerAccountWhere(eq(accounts.email, email)),

    accountById: (accountId) => readerAccountWhere(eq(accounts.id, accountId)),

    // better-auth moves `updated_at` with `expires_at` each day a Session is used.
    sessionTimesOf: (accountId) =>
      database.db
        .select({ startedAt: sessions.createdAt, lastUsedAt: sessions.updatedAt })
        .from(sessions)
        .where(eq(sessions.accountId, accountId))
        .orderBy(desc(sessions.createdAt)),

    async accounts({ search, offset, limit }) {
      // The search is text: LIKE's wildcards and its escape character match only themselves.
      const holds = like(accounts.email, `%${search.replace(/[\\%_]/g, '\\$&')}%`);
      const [rows, [counted]] = await Promise.all([
        database.db
          .select()
          .from(accounts)
          .where(holds)
          .orderBy(desc(accounts.createdAt), desc(accounts.id))
          .offset(offset)
          .limit(limit),
        database.db.select({ total: count() }).from(accounts).where(holds),
      ]);
      const methods =
        rows.length === 0
          ? []
          : await database.db
              .select({ accountId: signInMethods.accountId, providerId: signInMethods.providerId })
              .from(signInMethods)
              .where(
                inArray(
                  signInMethods.accountId,
                  rows.map(({ id }) => id),
                ),
              );
      return {
        accounts: rows.map((account) => ({
          account: accountRecord(account),
          signInMethods: recordedOf(methods.filter(({ accountId }) => accountId === account.id)),
        })),
        total: counted?.total ?? 0,
      };
    },

    async accountCount() {
      const [counted] = await database.db.select({ total: count() }).from(accounts);
      return counted?.total ?? 0;
    },

    async accountsMadeSince(since) {
      const rows = await database.db
        .select({ createdAt: accounts.createdAt })
        .from(accounts)
        .where(gte(accounts.createdAt, since));
      return rows.map(({ createdAt }) => createdAt);
    },

    async recordedSignInMethodCounts() {
      const rows = await database.db
        .select({
          providerId: signInMethods.providerId,
          total: countDistinct(signInMethods.accountId),
        })
        .from(signInMethods)
        .groupBy(signInMethods.providerId);
      const of = (method: RecordedSignInMethod) =>
        rows.find(({ providerId }) => providerId === method)?.total ?? 0;
      return { apple: of('apple'), google: of('google') };
    },
  };
}
