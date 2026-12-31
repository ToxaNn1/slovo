import { COUNTER_LIMITS, SIGN_IN_LIMITS } from '@slovo/contracts/admin-api';
import { sql } from 'drizzle-orm';
import {
  bigint,
  boolean,
  check,
  date,
  index,
  integer,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';

import { time } from './columns';

/*
 * The Account's tables are better-auth's, renamed to the glossary through its
 * model names (ADR 0030): its `user` is `accounts`, its `account` is
 * `sign_in_methods`, its `session` is `sessions` and its `verification` is
 * `sign_in_codes` (src/account/authenticator.ts). A column better-auth needs
 * but SLOVO never fills says so.
 */

/** Every Account: one per email, shared by every Edition. */
export const accounts = pgTable('accounts', {
  id: uuid('id').primaryKey().defaultRandom(),
  /** Trimmed and lower-cased. */
  email: text('email').notNull().unique(),
  /** better-auth's; SLOVO asks for no name, so it stays empty. */
  name: text('name').notNull(),
  /** better-auth's; an Account's email is proven by its first Sign-in code. */
  emailVerified: boolean('email_verified').notNull(),
  /** better-auth's; SLOVO asks for no image, so it stays empty. */
  image: text('image'),
  createdAt: time('created_at'),
  updatedAt: time('updated_at'),
  /**
   * The bytes of the values the Account keeps in Sync in every Edition, as
   * Postgres writes their JSON, kept by each push (#2733); null until its
   * first push counts them.
   */
  syncBytes: bigint('sync_bytes', { mode: 'number' }),
});

/**
 * How an Account signs in other than by a Sign-in code, which needs no row:
 * Sign in with Apple and Google arrive in 0.9. better-auth's tokens and
 * password columns come with the table; SLOVO has no passwords, so
 * `password` stays empty.
 */
export const signInMethods = pgTable(
  'sign_in_methods',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    accountId: uuid('account_id')
      .notNull()
      .references(() => accounts.id, { onDelete: 'cascade' }),
    /** The provider, such as `apple`. */
    providerId: text('provider_id').notNull(),
    /** The Account's id at the provider. */
    providerAccountId: text('provider_account_id').notNull(),
    accessToken: text('access_token'),
    refreshToken: text('refresh_token'),
    idToken: text('id_token'),
    accessTokenExpiresAt: timestamp('access_token_expires_at', { withTimezone: true }),
    refreshTokenExpiresAt: timestamp('refresh_token_expires_at', { withTimezone: true }),
    scope: text('scope'),
    password: text('password'),
    createdAt: time('created_at'),
    updatedAt: time('updated_at'),
  },
  (table) => [
    index().on(table.accountId),
    // One Sign-in method per identity at a provider.
    uniqueIndex('sign_in_methods_provider_identity').on(table.providerId, table.providerAccountId),
  ],
);

/** Every Session: one device's sign-in to an Account. Ending a Session deletes its row. */
export const sessions = pgTable(
  'sessions',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    accountId: uuid('account_id')
      .notNull()
      .references(() => accounts.id, { onDelete: 'cascade' }),
    /** The token the device sends as `Authorization: Bearer`; kept as it is (ADR 0030). */
    token: text('token').notNull().unique(),
    /** Moves on each day the Session is used. */
    expiresAt: time('expires_at'),
    /** better-auth's; the backend keeps no IP address, so it stays empty. */
    ipAddress: text('ip_address'),
    /** better-auth's; the backend keeps no user agent, so it stays empty. */
    userAgent: text('user_agent'),
    createdAt: time('created_at'),
    updatedAt: time('updated_at'),
  },
  (table) => [index().on(table.accountId)],
);

/**
 * The Sign-in codes waiting for their email, hashed. They hang off the email,
 * not the Account, which may not exist yet. Only the Authenticator
 * (src/account/authenticator.ts) knows the forms better-auth keeps them in.
 */
export const signInCodes = pgTable(
  'sign_in_codes',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    /** The email the code was sent to, in better-auth's form. */
    identifier: text('identifier').notNull(),
    /** The code's SHA-256 and the tries spent, in better-auth's form. */
    value: text('value').notNull(),
    expiresAt: time('expires_at'),
    createdAt: time('created_at'),
    updatedAt: time('updated_at'),
  },
  (table) => [index().on(table.identifier)],
);

/**
 * The Edition each email's last Sign-in code was requested in, so the code
 * counts only there and a Kill of its Account stops the code too (ticket
 * #2223). Apart from `sign_in_codes`, which better-auth deletes and writes
 * again on every try; only the Authenticator writes it.
 */
export const signInCodeEditions = pgTable('sign_in_code_editions', {
  /** The email the code was sent to, as `sign_in_codes.identifier` names it. */
  identifier: text('identifier').primaryKey(),
  editionId: text('edition_id').notNull(),
});

/**
 * The windows the sign-in limits and Sync's limit of requests count requests
 * in (src/rate-limits.ts), one row per key: the HMAC of the limit with the
 * email, IP address or Session id it counts, so the table names none of them.
 * A row whose window has ended is deleted, so none is kept longer than its
 * limit needs.
 */
export const rateLimits = pgTable(
  'rate_limits',
  {
    /** The HMAC of the limit and what it counts (`codesPerEmail:<email>`), so no email or IP address is kept. */
    key: text('key').primaryKey(),
    /** The requests the window holds. */
    count: integer('count').notNull(),
    windowEnds: time('window_ends'),
  },
  (table) => [index().on(table.windowEnds)],
);

/**
 * The Sign-in codes sent and the requests each sign-in limit refused, totals
 * per Kyiv day for Безпека: no key, hash, email, address or Account. What was
 * counted is `code-sent`, or the name of the limit that refused.
 */
export const signInCounts = pgTable(
  'sign_in_counts',
  {
    /** The Kyiv day the events happened on. */
    day: date('day', { mode: 'string' }).notNull(),
    /** `code-sent`, or the name of a sign-in limit, such as `codesPerEmail`. */
    counted: text('counted').notNull(),
    count: integer('count').notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.day, table.counted] }),
    check(
      'sign_in_counts_counted',
      sql.raw(
        `"counted" in (${['code-sent', ...SIGN_IN_LIMITS, ...COUNTER_LIMITS].map((name) => `'${name}'`).join(', ')})`,
      ),
    ),
  ],
);
