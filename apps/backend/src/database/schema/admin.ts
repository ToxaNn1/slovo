import type { ActionKey } from '@slovo/contracts';
import type { Actor, Alert, CiJob, Json } from '@slovo/server-core';
import { sql } from 'drizzle-orm';
import {
  bigint,
  bigserial,
  boolean,
  check,
  date,
  doublePrecision,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uuid,
} from 'drizzle-orm/pg-core';

import { time } from './columns';

/*
 * The admin's identities, apart from the Account tables (ADR 0088): Admin
 * users, their admin sessions and recovery codes, the Агент tokens, and the
 * Action log.
 */

/** The Admin users: a Власник (`owner`) or an Адмін (`admin`). */
export const adminUsers = pgTable('admin_users', {
  id: uuid('id').primaryKey().defaultRandom(),
  /** The email, trimmed and lower case. */
  email: text('email').notNull().unique(),
  role: text('role').$type<'owner' | 'admin'>().notNull(),
  /** The TOTP secret, sealed with a key of the backend's secret, set when the Admin user enrols at the first sign-in. */
  totpSecret: text('totp_secret'),
  /** When the TOTP first signed in; until then the secret is pending and set anew at each enrolment. */
  totpConfirmedAt: timestamp('totp_confirmed_at', { withTimezone: true }),
  /** The 30-second step of the last TOTP that signed in: a TOTP of this step or before is refused. */
  totpLastStep: bigint('totp_last_step', { mode: 'number' }),
  /**
   * Whether the recovery codes are random ones drawn at enrolment; `false` for
   * the ones derived from the TOTP secret before #2737, which no longer sign in.
   */
  recoveryCodesRandom: boolean('recovery_codes_random').notNull().default(false),
  /**
   * The random codes that replaced the derived ones, sealed like the TOTP
   * secret and shown at each sign-in until the Admin user saves them; then null.
   */
  unsavedRecoveryCodes: text('unsaved_recovery_codes'),
  state: text('state').$type<'active' | 'removed'>().notNull(),
  createdAt: time('created_at'),
});

/** The signed-in admin sessions, by the hash of the cookie's token. */
export const adminSessions = pgTable('admin_sessions', {
  tokenHash: text('token_hash').primaryKey(),
  adminUserId: uuid('admin_user_id')
    .notNull()
    .references(() => adminUsers.id, { onDelete: 'cascade' }),
  createdAt: time('created_at'),
  /** The last request of the session: 8 idle hours end it. */
  lastSeenAt: time('last_seen_at'),
  expiresAt: time('expires_at'),
});

/** The one emailed code of an Admin user's email waiting to sign in, by hash; it lives 10 minutes. */
export const adminSignInCodes = pgTable('admin_sign_in_codes', {
  email: text('email').primaryKey(),
  codeHash: text('code_hash').notNull(),
  expiresAt: time('expires_at'),
});

/** The Admin user's one-time recovery codes, by hash; a used code keeps its `used_at`. */
export const recoveryCodes = pgTable('recovery_codes', {
  codeHash: text('code_hash').primaryKey(),
  adminUserId: uuid('admin_user_id')
    .notNull()
    .references(() => adminUsers.id, { onDelete: 'cascade' }),
  usedAt: timestamp('used_at', { withTimezone: true }),
});

/** The Агент tokens, one per named agent, kept as the token's SHA-256 only. */
export const agentTokens = pgTable('agent_tokens', {
  name: text('name').primaryKey(),
  tokenHash: text('token_hash').notNull().unique(),
  createdAt: time('created_at'),
  revokedAt: timestamp('revoked_at', { withTimezone: true }),
});

/**
 * How many authenticated API requests each Агент token made on one Kyiv day:
 * a counter per name and day, bumped where the token is resolved, never a row
 * per request.
 */
export const agentRequests = pgTable(
  'agent_requests',
  {
    name: text('name')
      .notNull()
      .references(() => agentTokens.name, { onDelete: 'cascade' }),
    day: date('day', { mode: 'string' }).notNull(),
    count: integer('count').notNull().default(0),
  },
  (table) => [primaryKey({ columns: [table.name, table.day] })],
);

/** The Action log: one row per change, appended and never updated or deleted. */
export const actionLog = pgTable(
  'action_log',
  {
    id: bigserial('id', { mode: 'number' }).primaryKey(),
    /** Who: an Admin user, an Агент or a server command. */
    who: jsonb('who').$type<Actor>().notNull(),
    at: time('at'),
    /**
     * A key of the Action log catalogue as written; a row kept from before may
     * hold a key it no longer has, so a read takes it as a text.
     */
    what: text('what').$type<ActionKey>().notNull(),
    before: jsonb('before').$type<Json>(),
    after: jsonb('after').$type<Json>(),
    reason: text('reason'),
    editionId: text('edition_id'),
    batchId: text('batch_id'),
  },
  (table) => [index('action_log_edition_id_idx').on(table.editionId)],
);

/** The Owner checks per version, ticked in Розробка without a reason (ADR 0088). */
export const ownerChecks = pgTable(
  'owner_checks',
  {
    id: bigserial('id', { mode: 'number' }).primaryKey(),
    version: text('version').notNull(),
    text: text('text').notNull(),
    addedBy: jsonb('added_by').$type<Actor>().notNull(),
    addedAt: time('added_at'),
    tickedAt: timestamp('ticked_at', { withTimezone: true }),
    tickedBy: jsonb('ticked_by').$type<Actor>(),
  },
  (table) => [
    index('owner_checks_version_idx').on(table.version),
    check('owner_checks_tick', sql`(${table.tickedAt} is null) = (${table.tickedBy} is null)`),
  ],
);

/** The CI runs on `main` CI pushed after each, for Якість (#1728): one row per run. */
export const ciRuns = pgTable(
  'ci_runs',
  {
    /** GitHub's id of the workflow run. */
    runId: bigint('run_id', { mode: 'number' }).primaryKey(),
    at: time('at'),
    sha: text('sha').notNull(),
    tests: integer('tests').notNull(),
    failedTests: jsonb('failed_tests').$type<string[]>().notNull(),
    coverage: jsonb('coverage')
      .$type<{ package: string; lines: number; branches: number }[]>()
      .notNull(),
    jobs: jsonb('jobs').$type<CiJob[]>().notNull(),
  },
  (table) => [index('ci_runs_at_idx').on(table.at)],
);

/** The alert thresholds the owner changed from their defaults (Round 14, 5A). */
export const alertThresholds = pgTable('alert_thresholds', {
  key: text('key').primaryKey(),
  value: doublePrecision('value').notNull(),
});

/** The alerts fired, kept for Огляд; a key fires once, a Kill switch has none. */
export const alerts = pgTable(
  'alerts',
  {
    id: bigserial('id', { mode: 'number' }).primaryKey(),
    at: time('at'),
    key: text('key').unique(),
    alert: jsonb('alert').$type<Alert>().notNull(),
    sentAt: timestamp('sent_at', { withTimezone: true }),
  },
  (table) => [index('alerts_at_idx').on(table.at)],
);

/** The daily digests sent, one per Kyiv day. */
export const alertDigests = pgTable('alert_digests', {
  day: date('day', { mode: 'string' }).primaryKey(),
  sentAt: time('sent_at'),
});
