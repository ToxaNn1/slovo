/**
 * The backend's tables, from which drizzle-kit generates the migrations
 * (`pnpm db:generate`). Tables are plural and snake_case, every time is a
 * `timestamptz` and every id a UUID (spec #333, Data model). The tables come
 * with the tickets that need them.
 */
import type {
  FeedbackKind,
  ActionKey,
  ContentRecordKind,
  Correction,
  CrosswordDay,
  CuratedCollection,
  Idiom,
  MistakeType,
  ReportedRound,
  Platform,
  RecordingKind,
  RuleTargets,
  RuleVerdict,
  SynonymRow,
  Tip,
  Word,
} from '@slovo/contracts';
import type {
  FreestyleRequest,
  GenerationRequest,
  GroupPostState,
  Overlay,
  PostItem,
  Reading,
  Scenario,
  WordPostCarousel,
} from '@slovo/contracts/studio';
import { COUNTER_LIMITS, SIGN_IN_LIMITS } from '@slovo/contracts/admin-api';
import type { Actor, Alert, CiJob, Json } from '@slovo/server-core';
import { sql } from 'drizzle-orm';
import {
  bigint,
  bigserial,
  boolean,
  check,
  customType,
  date,
  doublePrecision,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';

/** A time, as every table keeps it. */
const time = (name: string) => timestamp(name, { withTimezone: true }).notNull();

/**
 * A `jsonb` column whose value reads back as it was kept. Drizzle's own
 * `jsonb` parses a text the driver has already read once more, so the text
 * `"123"` would come back as the number 123.
 */
const syncedJson = customType<{ data: Json; driverData: unknown }>({
  dataType: () => 'jsonb',
  toDriver: (value) => JSON.stringify(value),
});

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

/**
 * The remote Feature Switch Rules the owner sets (ADR 0089), one row per
 * Rule: for one Edition and one feature, tried in `order`. A feature's Rules
 * are replaced together; the Action log keeps the ones before.
 */
export const switchRules = pgTable(
  'switch_rules',
  {
    editionId: text('edition_id').notNull(),
    /** The name of the Feature Switch, such as `game`. */
    feature: text('feature').notNull(),
    order: integer('order').notNull(),
    /** The Rule's id, which salts the Rollout on the device. */
    ruleId: text('rule_id').notNull(),
    verdict: jsonb('verdict').$type<RuleVerdict>().notNull(),
    targets: jsonb('targets').$type<RuleTargets>().notNull(),
    setAt: time('set_at'),
  },
  (table) => [primaryKey({ columns: [table.editionId, table.feature, table.order] })],
);

/**
 * The force-update minimums of an Edition (ADR 0089), one row per platform:
 * below `soft` the app asks the reader to update, below `hard` it waits for it.
 */
export const forceUpdateMinimums = pgTable(
  'force_update_minimums',
  {
    editionId: text('edition_id').notNull(),
    platform: text('platform').$type<Platform>().notNull(),
    soft: text('soft'),
    hard: text('hard'),
    setAt: time('set_at'),
  },
  (table) => [primaryKey({ columns: [table.editionId, table.platform] })],
);

/**
 * The records of every Account's user state, per Edition, that Sync keeps
 * (ADR 0041): one row per Account, Edition and key, kept as the device sent
 * it and never read. A deleted record stays as a tombstone, its `value` null,
 * so the deletion reaches every device, the latest 20 000 tombstones of an
 * Account in an Edition (ADR 0205); the Account's rows go with it.
 */
export const userRecords = pgTable(
  'user_records',
  {
    accountId: uuid('account_id')
      .notNull()
      .references(() => accounts.id, { onDelete: 'cascade' }),
    editionId: text('edition_id').notNull(),
    /** The record's key in the user state, such as `favorites.<id>`. */
    key: text('key').notNull(),
    /** The record's value as JSON; null for a tombstone. */
    value: syncedJson('value'),
    /** When the device wrote the change, cut down to the server's time when later. */
    changedAt: time('changed_at'),
    /**
     * The next value of one sequence for every kept change, so a device pulls
     * what was kept after the last sequence it saw (its cursor).
     */
    sequence: bigserial('sequence', { mode: 'number' }).notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.accountId, table.editionId, table.key] }),
    index().on(table.accountId, table.editionId, table.sequence),
  ],
);

/**
 * The Mistake Reports still to check: one row per report, with
 * its time of arrival. It holds no IP address, no device id and no Account.
 * The owner deletes a report once it is checked, so the table keeps only
 * those still to check.
 */
export const mistakeReports = pgTable(
  'mistake_reports',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    editionId: text('edition_id').notNull(),
    /** The id of the Entry reported, of any kind. */
    entryId: text('entry_id').notNull(),
    /** What is wrong: `typo`, `stress`, `definition`, `other`, or `options` of a pick Round. */
    type: text('type').$type<MistakeType>().notNull(),
    /** The reader's comment, trimmed; empty when there is none. */
    comment: text('comment').notNull(),
    /** For a report of type `options`, the pick Round as the reader saw it; none for another type. */
    round: jsonb('round').$type<ReportedRound>(),
    /** The app version the report came from (ADR 0044). */
    appVersion: text('app_version').notNull(),
    /** The content version of the Language Pack the reader had open. */
    contentVersion: integer('content_version').notNull(),
    receivedAt: time('received_at'),
    /**
     * The Account of the Session a signed-in reader sent the report with, so
     * the owner can thank them; none for an anonymous report. Deleting the
     * Account empties it and keeps the report.
     */
    accountId: uuid('account_id').references(() => accounts.id, { onDelete: 'set null' }),
  },
  // By Edition for `reports list --edition`, by time alone for every Edition,
  // by Account for the deletion of an Account.
  (table) => [
    index().on(table.editionId, table.receivedAt),
    index().on(table.receivedAt),
    index().on(table.accountId),
  ],
);

/**
 * The Feedbacks readers send the owner from Settings › «Допомога» (ADR 0245),
 * for «Побажання». A row keeps no IP address, no device id and no Install
 * id: the reader is found by the Support code they carry. As a row may hold
 * a reply email, deleting the Account deletes its rows.
 */
export const feedback = pgTable(
  'feedback',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    editionId: text('edition_id').notNull(),
    /** What it is about: `idea`, `bug` or `other`. */
    kind: text('kind').$type<FeedbackKind>().notNull(),
    /** The reader's text, trimmed; never empty. */
    text: text('text').notNull(),
    /** The address the reader asked to be answered at; none when they left none. Never logged. */
    replyEmail: text('reply_email'),
    /** The app version the Feedback came from (ADR 0044). */
    appVersion: text('app_version').notNull(),
    /** The phone model; empty when the device named none. */
    deviceModel: text('device_model').notNull(),
    /** The reader's Support code, derived from the Install id. */
    supportCode: text('support_code').notNull(),
    receivedAt: time('received_at'),
    /** When the owner marked it read; none while it is unread. */
    readAt: timestamp('read_at', { withTimezone: true }),
    /** The Account of the Session a signed-in reader sent it with; none for an anonymous one. */
    accountId: uuid('account_id').references(() => accounts.id, { onDelete: 'cascade' }),
  },
  // By Edition and time for the list, by time alone for every Edition, by
  // Account for the deletion of an Account.
  (table) => [
    index().on(table.editionId, table.receivedAt),
    index().on(table.receivedAt),
    index().on(table.accountId),
  ],
);

/**
 * The Community Counters: one row per Edition and Entry with its
 * totals, each never below zero. A row holds no reader, IP address, device id
 * or Account, and there is no per-reader row, so nothing links two changes to
 * one reader.
 */
export const communityCounters = pgTable(
  'community_counters',
  {
    editionId: text('edition_id').notNull(),
    /** The id of the Entry counted, of any kind. */
    entryId: text('entry_id').notNull(),
    /** The readers who marked the Entry Known. */
    known: integer('known').notNull().default(0),
    /** The readers who marked the Entry Unknown. */
    unknown: integer('unknown').notNull().default(0),
    /** The readers who keep the Entry in their Favorites. */
    saved: integer('saved').notNull().default(0),
    /** The times the Entry was seen, of every reader. */
    seen: integer('seen').notNull().default(0),
    /** The times its Pronunciation was listened to. */
    listened: integer('listened').notNull().default(0),
    /** The times it was shared. */
    shared: integer('shared').notNull().default(0),
    /** The right answers about it in a Game. */
    gameRight: integer('game_right').notNull().default(0),
    /** The wrong answers about it in a Game. */
    gameWrong: integer('game_wrong').notNull().default(0),
  },
  (table) => [primaryKey({ columns: [table.editionId, table.entryId] })],
);

/**
 * The Favorites adds of each Edition, Entry and ISO week (UTC), for the
 * Community Word: a week's adds only grow, since a Favorite removed
 * takes nothing from the week it was added in. Like the Community Counters, a
 * row holds no reader.
 */
export const favoritesAdds = pgTable(
  'favorites_adds',
  {
    editionId: text('edition_id').notNull(),
    /** The ISO week the adds arrived in, by its Monday (UTC). */
    week: date('week', { mode: 'string' }).notNull(),
    /** The id of the Entry added, of any kind. */
    entryId: text('entry_id').notNull(),
    /** The Favorites adds of the Entry in the week. */
    adds: integer('adds').notNull(),
  },
  (table) => [primaryKey({ columns: [table.editionId, table.week, table.entryId] })],
);

/**
 * The count of each answer to the onboarding questionnaire of each Edition
 * (ADR 0068): totals only, with no row and no column that names a reader.
 */
export const questionnaireCounters = pgTable(
  'questionnaire_counters',
  {
    editionId: text('edition_id').notNull(),
    /** The question answered: `level`, `why` or `source` (the rows of `who`, its name before, are kept). */
    question: text('question').notNull(),
    /** The id of the option chosen. */
    answer: text('answer').notNull(),
    /** The readers who chose it. */
    count: integer('count').notNull(),
  },
  (table) => [primaryKey({ columns: [table.editionId, table.question, table.answer] })],
);

/**
 * The Community Counters deltas of each Edition, Kyiv day and Entry, beside
 * the totals of all time in `community_counters`, so Аналітика reads them over
 * a period. A day's delta may be below zero: a mark taken off. Totals only,
 * with no row and no column that names a reader (ADR 0068, 0163).
 */
export const communityCounterDays = pgTable(
  'community_counter_days',
  {
    editionId: text('edition_id').notNull(),
    /** The Kyiv day the deltas arrived on. */
    day: date('day', { mode: 'string' }).notNull(),
    /** The id of the Entry counted, of any kind. */
    entryId: text('entry_id').notNull(),
    known: integer('known').notNull().default(0),
    unknown: integer('unknown').notNull().default(0),
    saved: integer('saved').notNull().default(0),
    seen: integer('seen').notNull().default(0),
    listened: integer('listened').notNull().default(0),
    shared: integer('shared').notNull().default(0),
    gameRight: integer('game_right').notNull().default(0),
    gameWrong: integer('game_wrong').notNull().default(0),
  },
  (table) => [primaryKey({ columns: [table.editionId, table.day, table.entryId] })],
);

/**
 * The questionnaire answers of each Edition and Kyiv day, beside the totals
 * of all time in `questionnaire_counters`, so Аналітика reads them over a
 * period. Totals only, with no row and no column that names a reader (ADR 0068).
 */
export const questionnaireAnswerDays = pgTable(
  'questionnaire_answer_days',
  {
    editionId: text('edition_id').notNull(),
    /** The Kyiv day the answers arrived on. */
    day: date('day', { mode: 'string' }).notNull(),
    question: text('question').notNull(),
    /** The id of the option chosen. */
    answer: text('answer').notNull(),
    /** The readers who chose it on the day. */
    count: integer('count').notNull(),
  },
  (table) => [primaryKey({ columns: [table.editionId, table.day, table.question, table.answer] })],
);

/**
 * The switch-offs of «Ділитися анонімною статистикою» of each Edition and day
 * (UTC), one for each unit the app sends when the reader turns it off (ADR
 * 0163): counts only, with no row and no column that names a reader.
 */
export const statisticsOffCounters = pgTable(
  'statistics_off_counters',
  {
    editionId: text('edition_id').notNull(),
    /** The Kyiv day the switch-offs arrived on. */
    day: date('day', { mode: 'string' }).notNull(),
    /** The switch-offs of the day. */
    count: integer('count').notNull(),
  },
  (table) => [primaryKey({ columns: [table.editionId, table.day] })],
);

/**
 * The queries Search found nothing for, of each Edition, Kyiv day and word,
 * lower-cased: counts only, with no row and no column that names a reader.
 */
export const searchNotFoundCounters = pgTable(
  'search_not_found_counters',
  {
    editionId: text('edition_id').notNull(),
    /** The Kyiv day the queries arrived on. */
    day: date('day', { mode: 'string' }).notNull(),
    /** The query, one word of the Edition's letters, lower-cased. */
    word: text('word').notNull(),
    /** The queries of the day. */
    count: integer('count').notNull(),
  },
  (table) => [primaryKey({ columns: [table.editionId, table.day, table.word] })],
);

/**
 * The Collection Links: one row per link with the Collection as it
 * was shared. A row is never updated, and holds no IP address, device id or
 * Account; only the owner's script deletes one.
 */
export const collectionLinks = pgTable('collection_links', {
  /** The link's 10 random letters and digits, the `<id>` of `c/<id>`. */
  id: text('id').primaryKey(),
  editionId: text('edition_id').notNull(),
  /** The Collection's name, trimmed. */
  name: text('name').notNull(),
  /** The Collection's Entry ids, in its order. */
  entryIds: text('entry_ids').array().notNull(),
  createdAt: time('created_at'),
});

/*
 * The content of every Edition (ADR 0090): one table per kind, the record's
 * fields as the contract's schema shapes them, with what each save keeps
 * beside them. Records are retired, never deleted.
 */

/** Who changed a record: the import, an Admin user (`admin:<Admin user email>`) or an Агент token (`agent:<name>`). */
export type ContentAuthor = 'import' | `admin:${string}` | `agent:${string}`;

/**
 * The batches of content writes: one import, one CLI run or one admin save
 * each, so a batch can be reviewed and rolled back as one.
 */
export const contentBatches = pgTable('content_batches', {
  id: uuid('id').primaryKey().defaultRandom(),
  editionId: text('edition_id').notNull(),
  changedBy: text('changed_by').$type<ContentAuthor>().notNull(),
  createdAt: time('created_at'),
  /**
   * When the Content queue closed the batch: reviewed or rolled back, or a held
   * one published or rejected; none while it is open.
   */
  reviewedAt: timestamp('reviewed_at', { withTimezone: true }),
  /**
   * Whether its writes are held as Drafts until the owner publishes them
   * (ADR 0220): an Агент's batch opened since; one before published at once.
   */
  held: boolean('held').notNull().default(false),
  /** What the Агент said the batch is about; none when it said nothing. */
  description: text('description'),
});

/** What became of a Draft once its Batch closed: none while it is held. */
export type DraftOutcome = 'published' | 'skipped' | 'returned';

/**
 * The Drafts of the held batches (ADR 0220): one per record a batch wrote,
 * its latest write, checked but not published. A Draft stays once its batch
 * closes, with what became of it, for the Агент to redo a returned one.
 */
export const contentDrafts = pgTable(
  'content_drafts',
  {
    batchId: uuid('batch_id')
      .notNull()
      .references(() => contentBatches.id),
    kind: text('kind').$type<ContentRecordKind>().notNull(),
    /** The record's id, issued by the first write of a record the batch creates. */
    id: text('id').notNull(),
    /** The order the batch first wrote its records in, which the publish keeps. */
    position: integer('position').notNull(),
    /** `create` for a record the batch creates, else its latest write's. */
    op: text('op').$type<'create' | 'edit' | 'retire'>().notNull(),
    fields: jsonb('fields').$type<Record<string, unknown>>().notNull(),
    /** The live record version the Draft was written from; none for a record the batch creates. */
    baseVersion: integer('base_version'),
    outcome: text('outcome').$type<DraftOutcome>(),
    changedAt: time('changed_at'),
  },
  (table) => [primaryKey({ columns: [table.batchId, table.kind, table.id] })],
);

/** The columns every content table has, with the record's fields typed by its contract. */
function contentColumns<Fields>() {
  return {
    editionId: text('edition_id').notNull(),
    id: text('id').notNull(),
    fields: jsonb('fields').$type<Fields>().notNull(),
    /** Raised by one on every change of the record. */
    recordVersion: integer('record_version').notNull(),
    /** The Edition's content version the record last changed at. */
    contentVersion: integer('content_version').notNull(),
    retired: boolean('retired').notNull(),
    /**
     * The record version an Admin user last marked checked in «Перегляд»; none
     * while never checked. The record is checked while it equals `recordVersion`,
     * so any later write leaves it unchecked again.
     */
    checkedVersion: integer('checked_version'),
    changedBy: text('changed_by').$type<ContentAuthor>().notNull(),
    changedAt: time('changed_at'),
    batchId: uuid('batch_id')
      .notNull()
      .references(() => contentBatches.id),
  };
}

const contentTable = <Fields>(name: string) =>
  pgTable(name, contentColumns<Fields>(), (table) => [
    primaryKey({ columns: [table.editionId, table.id] }),
    index().on(table.editionId, table.contentVersion),
  ]);

export const contentWords = pgTable(
  'content_words',
  {
    ...contentColumns<Word>(),
    /** Set when the Word's text changed after its Recordings were made. */
    needsNewRecording: boolean('needs_new_recording').notNull(),
    /** When the Recordings job last failed for the Word; the job tries such Words last. */
    recordingFailedAt: timestamp('recording_failed_at', { withTimezone: true }),
  },
  (table) => [
    primaryKey({ columns: [table.editionId, table.id] }),
    index().on(table.editionId, table.contentVersion),
    /** The studio's fuzzy Word search (pg_trgm) over the UA Edition's lemmas. */
    index('content_words_uk_lemma_trgm')
      .using('gin', sql`lower(${table.fields}->>'lemma') gin_trgm_ops`)
      .where(sql`${table.editionId} = 'uk'`),
  ],
);
export const contentIdioms = contentTable<Idiom>('content_idioms');
export const contentCorrections = contentTable<Correction>('content_corrections');
export const contentTips = contentTable<Tip>('content_tips');
export const contentSynonymRows = contentTable<SynonymRow>('content_synonym_rows');
export const contentCuratedCollections = pgTable(
  'content_curated_collections',
  {
    ...contentColumns<CuratedCollection>(),
    /**
     * When the collection appeared on the rail: the save moment of one
     * published by the Edition's today, else the start of its date in Kyiv.
     * Once it has passed, the publish date stays.
     */
    appearedAt: time('appeared_at'),
  },
  (table) => [
    primaryKey({ columns: [table.editionId, table.id] }),
    index().on(table.editionId, table.contentVersion),
  ],
);
/** A Crossword day's id is its date. */
export const contentCrosswordDays = contentTable<CrosswordDay>('content_crossword_days');

/**
 * Every id an Edition ever gave, with its kind prefix in the id itself:
 * append-only, so an id never comes back with another meaning (ADR 0010).
 */
export const contentIds = pgTable(
  'content_ids',
  {
    editionId: text('edition_id').notNull(),
    id: text('id').notNull(),
    registeredAt: time('registered_at'),
  },
  (table) => [primaryKey({ columns: [table.editionId, table.id] })],
);

/**
 * The content version of each imported Edition: one integer that only grows,
 * raised on every publish. No row means the Edition is not imported, and its
 * content takes no writes.
 */
export const contentVersions = pgTable('content_versions', {
  editionId: text('edition_id').primaryKey(),
  contentVersion: integer('content_version').notNull(),
  importedAt: time('imported_at'),
  updatedAt: time('updated_at'),
});

/**
 * The Edition's media files (ADR 0099): one row per file in the Media Store,
 * which keeps the file under a name that carries its hash. A row is retired,
 * never deleted, when its Word changes or a new file replaces it; at most one
 * row of a Word's slot is live. Every media write raises the Edition's
 * content version in its transaction, and the row keeps the version it last
 * changed at, so a Patch carries it.
 */
function mediaColumns() {
  return {
    editionId: text('edition_id').notNull(),
    wordId: text('word_id').notNull(),
    /** The SHA-256 of the file, in lowercase hex. */
    hash: text('hash').notNull(),
    /** The file's size in bytes. */
    size: integer('size').notNull(),
    createdAt: time('created_at'),
    /** When the row left the live set; none while it is live. */
    retiredAt: timestamp('retired_at', { withTimezone: true }),
    /** When the Recordings job deleted the retired row's file from the Media Store; none while it is kept. */
    fileDeletedAt: timestamp('file_deleted_at', { withTimezone: true }),
    /** The Edition's content version the row last changed at. */
    contentVersion: integer('content_version').notNull(),
  };
}

/**
 * The Recordings job's lease per Edition: the run that holds it records the
 * Edition's batch, and an expired lease can be taken by the next run. A row,
 * not a session advisory lock, because the database URL is a pooled one.
 */
export const recordingLeases = pgTable('recording_leases', {
  editionId: text('edition_id').primaryKey(),
  holder: uuid('holder').notNull(),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
});

/**
 * The Recordings job's runs in a row whose generator made no file of the
 * Words it had, per Edition, with the job's deployment and the Edition's content
 * version they ran at; a row stops the job for the Edition once it reached
 * the limit, until either changes.
 */
export const recordingStalls = pgTable('recording_stalls', {
  editionId: text('edition_id').primaryKey(),
  emptyRuns: integer('empty_runs').notNull(),
  deployment: text('deployment').notNull(),
  contentVersion: integer('content_version').notNull(),
});

/**
 * The Edition's Words in all voices (ADR 0195): the Recordings job records
 * these in every declared Narrator Voice, the others in the default one only.
 * An Admin user adds a Word from the admin; the request stays, so a later
 * change of its Lemma or Stress records it again in every voice. Kept by the
 * backend, not content: no Patch carries it.
 */
export const wordsInAllVoices = pgTable(
  'words_in_all_voices',
  {
    editionId: text('edition_id').notNull(),
    wordId: text('word_id').notNull(),
    addedAt: timestamp('added_at', { withTimezone: true }).notNull(),
  },
  (table) => [primaryKey({ columns: [table.editionId, table.wordId] })],
);

/** A Recording per Word, Narrator Voice and Recording Kind. */
export const mediaRecordings = pgTable(
  'media_recordings',
  {
    ...mediaColumns(),
    narratorVoice: text('narrator_voice').notNull(),
    recordingKind: text('recording_kind').$type<RecordingKind>().notNull(),
    durationMs: integer('duration_ms').notNull(),
  },
  (table) => [
    primaryKey({
      columns: [
        table.editionId,
        table.wordId,
        table.narratorVoice,
        table.recordingKind,
        table.hash,
      ],
    }),
    uniqueIndex('media_recordings_live')
      .on(table.editionId, table.wordId, table.narratorVoice, table.recordingKind)
      .where(sql`${table.retiredAt} is null`),
    index().on(table.editionId, table.contentVersion),
  ],
);

/** An Illustration per Word. */
export const mediaIllustrations = pgTable('media_illustrations', mediaColumns(), (table) => [
  primaryKey({ columns: [table.editionId, table.wordId, table.hash] }),
  uniqueIndex('media_illustrations_live')
    .on(table.editionId, table.wordId)
    .where(sql`${table.retiredAt} is null`),
  index().on(table.editionId, table.contentVersion),
]);

/**
 * The quote check's last finding per quoted record, at the record
 * version it checked. A record changed since, by any write other than an
 * import, has no row at its version: it is unverified.
 */
export const quoteChecks = pgTable(
  'quote_checks',
  {
    editionId: text('edition_id').notNull(),
    kind: text('kind').$type<'word' | 'correction' | 'idiom' | 'synonymRow' | 'tip'>().notNull(),
    id: text('id').notNull(),
    recordVersion: integer('record_version').notNull(),
    outcome: text('outcome').$type<'verified' | 'not-found'>().notNull(),
    /** What the check found when the quote is not on the page; none when verified. */
    finding: text('finding'),
    checkedAt: time('checked_at'),
  },
  (table) => [primaryKey({ columns: [table.editionId, table.kind, table.id] })],
);

/**
 * The sourcing cache: the source pages the quote check fetched, each with
 * when, and the NBU's rates of the dollar, one a Kyiv day under a key that is
 * no web address.
 */
export const sourcingCache = pgTable('sourcing_cache', {
  pageUrl: text('page_url').primaryKey(),
  /**
   * The page's HTTP status: 200, 404 for no such page, or the refusal (403,
   * 429, 5xx) the quote check asks again a day later; an NBU read that found
   * no rate is 0.
   */
  httpStatus: integer('http_status').notNull(),
  body: text('body').notNull(),
  fetchedAt: time('fetched_at'),
});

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

/** A link of a Service as the table keeps it: the other Service by its name. */
export interface StoredServiceLink {
  readonly to: string;
  readonly kind: 'constant' | 'scheduled';
}

/** A limit of a Service's plan as the table keeps it. */
export interface StoredServiceLimit {
  readonly name: string;
  readonly unit: string;
  readonly limit: number;
}

/**
 * The Services of «Сервіси», seeded with the eleven known ones.
 * A block's place on the canvas is fixed data; a link names the other Service.
 */
export const services = pgTable(
  'services',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    name: text('name').notNull().unique(),
    /** `railway`, `cron` or `metered`: what the block shows. */
    kind: text('kind').notNull(),
    plan: text('plan'),
    monthlyPriceUsdCents: integer('monthly_price_usd_cents'),
    billingDay: integer('billing_day'),
    limits: jsonb('limits').$type<StoredServiceLimit[]>().notNull().default([]),
    x: integer('x').notNull(),
    y: integer('y').notNull(),
    links: jsonb('links').$type<StoredServiceLink[]>().notNull().default([]),
  },
  (table) => [
    check('services_kind', sql`${table.kind} in ('railway', 'cron', 'metered')`),
    check('services_price', sql`${table.monthlyPriceUsdCents} >= 0`),
    check('services_billing_day', sql`${table.billingDay} between 1 and 31`),
  ],
);

/**
 * The Service entries of «Сервіси»: a login or a link keeps its
 * value in the open, a password, token or recovery codes only sealed in the
 * Vault under `VAULT_KEY`. An entry goes with its Service.
 */
export const serviceEntries = pgTable(
  'service_entries',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    serviceId: uuid('service_id')
      .notNull()
      .references(() => services.id, { onDelete: 'cascade' }),
    /** `login`, `link`, `password`, `token` or `recovery-codes`. */
    type: text('type').notNull(),
    label: text('label').notNull(),
    /** «Де використовується». */
    note: text('note'),
    /** The value of a login or a link. */
    openValue: text('open_value'),
    /** The sealed value of a password, a token or recovery codes. */
    sealedValue: text('sealed_value'),
  },
  (table) => [
    index('service_entries_service_id_idx').on(table.serviceId),
    check(
      'service_entries_type',
      sql`${table.type} in ('login', 'link', 'password', 'token', 'recovery-codes')`,
    ),
    check(
      'service_entries_value',
      sql`(${table.type} in ('login', 'link')) = (${table.openValue} is not null and ${table.sealedValue} is null) and (${table.openValue} is null) <> (${table.sealedValue} is null)`,
    ),
  ],
);

/*
 * Студія Рупора (spec #2242): the private video studio's tables. The Word
 * database is read, never written; the files sit in R2 under `studio/`.
 */

/** The studio's switches: one row, id 1, made on first use. */
export const studioSettings = pgTable('studio_settings', {
  id: integer('id').primaryKey(),
  /** The shared password once the owner changed it in the admin; null keeps `STUDIO_PASSWORD_HASH`. */
  passwordHash: text('password_hash'),
  /** Off after 3 failed server renders in a row, until the owner turns it on in the admin. */
  serverRender: boolean('server_render').notNull().default(true),
  renderFailuresInRow: integer('render_failures_in_row').notNull().default(0),
  dailyGenerations: integer('daily_generations').notNull().default(30),
  /** The in-app monthly cap, in dollars; only the owner changes it. */
  monthlyUsd: doublePrecision('monthly_usd').notNull().default(30),
});

/** A signed-in device: the hash of its cookie's token, kept 90 days. */
export const studioSessions = pgTable(
  'studio_sessions',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tokenHash: text('token_hash').notNull(),
    createdAt: time('created_at'),
    expiresAt: time('expires_at'),
  },
  (table) => [
    uniqueIndex('studio_sessions_token_hash_idx').on(table.tokenHash),
    index('studio_sessions_expires_at_idx').on(table.expiresAt),
  ],
);

/** A wrong studio password from an IP address: the studio's own sign-in limit. */
export const studioSignInFailures = pgTable(
  'studio_sign_in_failures',
  {
    id: bigserial('id', { mode: 'number' }).primaryKey(),
    ip: text('ip').notNull(),
    at: time('at'),
  },
  (table) => [index('studio_sign_in_failures_ip_at_idx').on(table.ip, table.at)],
);

/** One Generation: the request, its three Scenarios (edited in place) and what the model cost. */
export const studioGenerations = pgTable(
  'studio_generations',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    createdAt: time('created_at'),
    request: jsonb('request').$type<GenerationRequest>().notNull(),
    /** The Word of our database it is about; null for a free word or idea. */
    wordId: text('word_id'),
    /** `generating`, `ready` or `failed`. */
    status: text('status').notNull(),
    error: text('error'),
    /** The Scenarios of a Generation about a Word; an idea's are in `readings`. */
    scenarios: jsonb('scenarios').$type<Scenario[]>().notNull().default([]),
    /** The Readings of a Generation about an idea. */
    readings: jsonb('readings').$type<Reading[]>().notNull().default([]),
    inputTokens: integer('input_tokens').notNull().default(0),
    outputTokens: integer('output_tokens').notNull().default(0),
    cacheReadTokens: integer('cache_read_tokens').notNull().default(0),
    cacheWriteTokens: integer('cache_write_tokens').notNull().default(0),
    /** Every model call of the Generation, rewrites included, in dollars. */
    costUsd: doublePrecision('cost_usd').notNull().default(0),
  },
  (table) => [
    index('studio_generations_created_at_idx').on(table.createdAt),
    index('studio_generations_word_id_idx').on(table.wordId),
    check('studio_generations_status', sql`${table.status} in ('generating', 'ready', 'failed')`),
  ],
);

/**
 * A free-style video (#2256): the prompt, the module the model wrote for it
 * (rewritten in place), the one repair of each version and the rating.
 */
export const studioFreestyles = pgTable(
  'studio_freestyles',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    createdAt: time('created_at'),
    request: jsonb('request').$type<FreestyleRequest>().notNull(),
    /** The Generation and Scenario a Scenario's video was made from; null for a prompt's or a Reading's. */
    generationId: uuid('generation_id').references(() => studioGenerations.id, {
      onDelete: 'cascade',
    }),
    scenario: integer('scenario'),
    /** `generating`, `ready` or `failed`. */
    status: text('status').notNull(),
    error: text('error'),
    /** The module that passed the check; "" until one did. */
    module: text('module').notNull().default(''),
    version: integer('version').notNull().default(0),
    /** Whether the one automatic repair of this version was spent. */
    repaired: boolean('repaired').notNull().default(false),
    costUsd: doublePrecision('cost_usd').notNull().default(0),
    /** `good` or `bad`; null until rated. */
    verdict: text('verdict'),
    reason: text('reason').notNull().default(''),
    ratedAt: timestamp('rated_at', { withTimezone: true }),
    /** The ready-to-copy caption of its group post, written once; null until one was. */
    caption: text('caption'),
  },
  (table) => [
    index('studio_freestyles_created_at_idx').on(table.createdAt),
    index('studio_freestyles_rated_at_idx').on(table.ratedAt),
    index('studio_freestyles_generation_id_idx').on(table.generationId),
    check(
      'studio_freestyles_scenario',
      sql`(${table.generationId} is null) = (${table.scenario} is null)`,
    ),
    check('studio_freestyles_status', sql`${table.status} in ('generating', 'ready', 'failed')`),
    check(
      'studio_freestyles_verdict',
      sql`${table.verdict} is null or ${table.verdict} in ('good', 'bad')`,
    ),
  ],
);

/** An uploaded video our logo goes over («Наш логотип на відео», #2255), kept in R2 `studio/sources/`. */
export const studioSources = pgTable(
  'studio_sources',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    name: text('name').notNull(),
    /** `video/mp4` or `video/quicktime`. */
    mime: text('mime').notNull(),
    bytes: integer('bytes').notNull(),
    /** The length and frame the browser read from the file. */
    seconds: doublePrecision('seconds').notNull(),
    width: integer('width').notNull(),
    height: integer('height').notNull(),
    key: text('key').notNull(),
    createdAt: time('created_at'),
  },
  (table) => [check('studio_sources_mime', sql`${table.mime} in ('video/mp4', 'video/quicktime')`)],
);

/**
 * A Render: of a Scenario of a Generation (`generation_id` and `scenario`),
 * of an uploaded video with our overlay (`source_id` and `overlay`, #2255),
 * or of a free-style video (`freestyle_id`, #2256): exactly one subject.
 */
export const studioRenders = pgTable(
  'studio_renders',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    generationId: uuid('generation_id').references(() => studioGenerations.id, {
      onDelete: 'cascade',
    }),
    scenario: integer('scenario'),
    sourceId: uuid('source_id').references(() => studioSources.id, { onDelete: 'cascade' }),
    overlay: jsonb('overlay').$type<Overlay>(),
    /** The free-style video it renders (#2256). */
    freestyleId: uuid('freestyle_id').references(() => studioFreestyles.id, {
      onDelete: 'cascade',
    }),
    size: text('size').notNull(),
    /**
     * What it renders as it was asked for: a hash of the Scenario, or the
     * free-style module's version. A Render is asked for again only while
     * it matches; null on Renders made before it was kept, and on overlays.
     */
    revision: text('revision'),
    createdAt: time('created_at'),
    /** `queued`, `rendering`, `done` or `failed`. */
    status: text('status').notNull(),
    /** `server` or `browser`; null until done. */
    renderer: text('renderer'),
    progress: doublePrecision('progress').notNull().default(0),
    attempts: integer('attempts').notNull().default(0),
    startedAt: timestamp('started_at', { withTimezone: true }),
    finishedAt: timestamp('finished_at', { withTimezone: true }),
    /** The server time the render took, for the monthly cap. */
    durationMs: integer('duration_ms'),
    videoKey: text('video_key'),
    videoBytes: integer('video_bytes'),
    videoSeconds: doublePrecision('video_seconds'),
    error: text('error'),
    /**
     * How the Telegram group post of a done Render ended: `pending`, `sent`,
     * `failed` or `off` (no group set). Null until the Render is done.
     */
    groupPost: text('group_post').$type<GroupPostState>(),
  },
  (table) => [
    index('studio_renders_generation_id_idx').on(table.generationId),
    index('studio_renders_source_id_idx').on(table.sourceId),
    index('studio_renders_freestyle_id_idx').on(table.freestyleId),
    check(
      'studio_renders_kind',
      sql`(${table.generationId} is not null and ${table.scenario} is not null and ${table.sourceId} is null and ${table.overlay} is null and ${table.freestyleId} is null) or (${table.generationId} is null and ${table.scenario} is null and ${table.sourceId} is not null and ${table.overlay} is not null and ${table.freestyleId} is null) or (${table.generationId} is null and ${table.scenario} is null and ${table.sourceId} is null and ${table.overlay} is null and ${table.freestyleId} is not null)`,
    ),
    index('studio_renders_status_created_at_idx').on(table.status, table.createdAt),
    check('studio_renders_size', sql`${table.size} in ('9:16', '4:5', '1:1', '16:9')`),
    check(
      'studio_renders_status',
      sql`${table.status} in ('queued', 'rendering', 'done', 'failed')`,
    ),
    check(
      'studio_renders_renderer',
      sql`${table.renderer} is null or ${table.renderer} in ('server', 'browser')`,
    ),
    check(
      'studio_renders_group_post',
      sql`${table.groupPost} is null or ${table.groupPost} in ('pending', 'sent', 'failed', 'off')`,
    ),
  ],
);

/** The rating of one Scenario: вдале or невдале, with a reason. */
export const studioRatings = pgTable(
  'studio_ratings',
  {
    generationId: uuid('generation_id')
      .notNull()
      .references(() => studioGenerations.id, { onDelete: 'cascade' }),
    scenario: integer('scenario').notNull(),
    /** `good` or `bad`. */
    verdict: text('verdict').notNull(),
    reason: text('reason').notNull().default(''),
    ratedAt: time('rated_at'),
  },
  (table) => [
    primaryKey({ columns: [table.generationId, table.scenario] }),
    index('studio_ratings_rated_at_idx').on(table.ratedAt),
    check('studio_ratings_verdict', sql`${table.verdict} in ('good', 'bad')`),
  ],
);

/** A track of the shared music library. */
export const studioMusic = pgTable('studio_music', {
  id: uuid('id').primaryKey().defaultRandom(),
  name: text('name').notNull(),
  mime: text('mime').notNull(),
  bytes: integer('bytes').notNull(),
  seconds: doublePrecision('seconds').notNull(),
  key: text('key').notNull(),
  createdAt: time('created_at'),
});

/** An uploaded reference: an image, or a video's frames under one key prefix. */
export const studioReferences = pgTable(
  'studio_references',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    /** `image` or `video`. */
    kind: text('kind').notNull(),
    name: text('name').notNull(),
    bytes: integer('bytes').notNull(),
    /** The frames of a video, one per second; 1 for an image. */
    frames: integer('frames').notNull().default(1),
    key: text('key').notNull(),
    createdAt: time('created_at'),
  },
  (table) => [
    index('studio_references_created_at_idx').on(table.createdAt),
    check('studio_references_kind', sql`${table.kind} in ('image', 'video')`),
  ],
);

/**
 * Every model call of the studio that counts against its caps: a Generation
 * (its repair retry included) or a «Попросити Claude» rewrite, with what it
 * cost. Kept when its Generation is deleted, since the money was spent.
 */
export const studioModelCalls = pgTable(
  'studio_model_calls',
  {
    id: bigserial('id', { mode: 'number' }).primaryKey(),
    at: time('at'),
    generationId: uuid('generation_id').references(() => studioGenerations.id, {
      onDelete: 'set null',
    }),
    /** The free-style video of a `freestyle` call (#2256). */
    freestyleId: uuid('freestyle_id').references(() => studioFreestyles.id, {
      onDelete: 'set null',
    }),
    /**
     * `generation`, `rewrite`, `freestyle`, `post-pick` (a «Пост» carousel's
     * Words) or `caption` (a free-style video's group post, outside the day's count).
     */
    kind: text('kind').notNull(),
    inputTokens: integer('input_tokens').notNull(),
    outputTokens: integer('output_tokens').notNull(),
    cacheReadTokens: integer('cache_read_tokens').notNull(),
    cacheWriteTokens: integer('cache_write_tokens').notNull(),
    costUsd: doublePrecision('cost_usd').notNull(),
  },
  (table) => [
    index('studio_model_calls_at_idx').on(table.at),
    check(
      'studio_model_calls_kind',
      sql`${table.kind} in ('generation', 'rewrite', 'freestyle', 'post-pick', 'caption')`,
    ),
  ],
);

/**
 * «Пост» (04.12): one static carousel of our Words, its texts as the owner
 * edited them. Its slides are PNGs in R2 at `studio/posts/<id>/<n>.png`.
 */
export const studioPosts = pgTable(
  'studio_posts',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    createdAt: time('created_at'),
    carousel: jsonb('carousel').$type<WordPostCarousel>().notNull(),
    /** How the album's group post ended: `sent`, `failed` or `off`. */
    groupPost: text('group_post').$type<PostItem['group']>().notNull(),
  },
  (table) => [
    index('studio_posts_created_at_idx').on(table.createdAt),
    check('studio_posts_group_post', sql`${table.groupPost} in ('sent', 'failed', 'off')`),
  ],
);

/** The studio's alerts to the owner, one per cap and period (`day:2026-11-29`), so each is sent once. */
export const studioOwnerAlerts = pgTable('studio_owner_alerts', {
  key: text('key').primaryKey(),
  sentAt: time('sent_at'),
});
