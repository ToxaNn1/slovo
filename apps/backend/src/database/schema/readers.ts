import type { FeedbackKind, MistakeType, ReportedRound } from '@slovo/contracts';
import {
  bigserial,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uuid,
} from 'drizzle-orm/pg-core';

import { accounts } from './accounts';
import { syncedJson, time } from './columns';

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
