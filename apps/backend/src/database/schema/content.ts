import type {
  ContentRecordKind,
  Correction,
  CrosswordDay,
  CuratedCollection,
  Idiom,
  RecordingKind,
  SynonymRow,
  Tip,
  Word,
} from '@slovo/contracts';
import { sql } from 'drizzle-orm';
import {
  boolean,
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

import { time } from './columns';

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
