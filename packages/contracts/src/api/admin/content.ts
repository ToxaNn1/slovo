import { z } from 'zod';

import { ContentTargetsSchema } from '../../content-targets';
import { CorrectionTypeSchema } from '../../correction';
import { EditionIdSchema } from '../../edition';
import { IdiomTypeSchema } from '../../idiom';
import { CONTENT_RECORD_KINDS } from '../../record-kinds';
import { WordIdSchema } from '../../word';
import { procedure } from '../procedure';
import { ReasonSchema } from '../reason';

/** The kinds of record the content write API writes. */
export const ContentRecordKindSchema = z.enum(CONTENT_RECORD_KINDS);

/**
 * The kinds of record a flag names. A Crossword day takes no flag, so the
 * Content queue's flags keep their kinds (ADR 0031).
 */
export const FlaggableKindSchema = ContentRecordKindSchema.exclude(['crosswordDay']);

/** What every content procedure can be refused with. */
const contentProcedure = procedure.errors({
  /** No Власник yet, an Edition the backend doesn't serve, or an unknown or reviewed batch, or an unknown record. */
  NOT_FOUND: { message: 'Not found' },
  /** No Агент token, an unknown or revoked one, or the app's Session. */
  UNAUTHORIZED: { message: 'Content is written by an Агент token or an admin session' },
  /** An admin session's write without the admin header. */
  FORBIDDEN: { message: 'An admin session writes content with the admin header' },
  NOT_IMPORTED: { status: 409, message: "The Edition's content is not imported" },
});

/** The data of a REFUSED write: each refusal names the content rule it breaks. */
export const ContentRefusalsSchema = z.object({
  refusals: z.array(
    z.object({
      rule: z.string(),
      entryId: z.string().optional(),
      field: z.string().optional(),
      message: z.string(),
    }),
  ),
});

/** The data of a STALE write: the record's version now. */
export const StaleWriteSchema = z.object({ currentVersion: z.number().int().positive() });

/** What a write is refused with besides the common refusals. */
export const writeErrors = {
  /** The save breaks the content rules: each refusal names its rule. */
  REFUSED: {
    status: 422,
    message: 'The record breaks a content rule',
    data: ContentRefusalsSchema,
  },
  /** The record changed after the version the write saw. */
  STALE: {
    status: 409,
    message: 'The record changed since the version the write saw',
    data: StaleWriteSchema,
  },
} as const;

const recordPath = '/admin/content/{editionId}/records/{kind}';

/** A Word's live Illustration, as the content editor shows it (ADR 0099). */
const LiveIllustrationSchema = z.object({
  hash: z.string(),
  /** The file in the Media Store. */
  url: z.url(),
});

/**
 * An Illustration file in base64: room for a file somewhat over the 150 KB
 * limit, so the backend refuses it by the rule's name.
 */
const IllustrationFileSchema = z.base64().max(1_000_000);

/** The Words list's filter by Recordings: in every declared Narrator Voice, or in fewer (ADR 0195). */
export const RecordingsFilterSchema = z.enum(['complete', 'incomplete']);

export type RecordingsFilter = z.infer<typeof RecordingsFilterSchema>;

/** A record as the content editor lists it. */
const ContentRecordSummarySchema = z.object({
  id: z.string(),
  kind: ContentRecordKindSchema,
  /** The lemma, expression, form, title, name or date the record is known by. */
  label: z.string(),
  /** Words and Corrections only: the Category the record belongs to. */
  categoryId: z.string().optional(),
  retired: z.boolean(),
  recordVersion: z.number().int().positive(),
  /** Words only: its Recordings as «N з M» (ADR 0195). */
  recordings: z
    .object({
      /** The declared Narrator Voices the Word has every Recording Kind of live in. */
      live: z.number().int().nonnegative(),
      /** The Edition's declared Narrator Voices. */
      of: z.number().int().positive(),
      /** Whether the Word is on the list of Words in all voices: the job records the missing ones. */
      allVoices: z.boolean(),
    })
    .optional(),
});

/** How many records the content editor lists on one page. */
export const CONTENT_PAGE_SIZE = 50;

/**
 * What a write answers (ADR 0090, 0220): `published` at once, an Admin
 * user's write, with the content version it published; or `held` as a Draft
 * of its Batch, an Агент's, with the record version it will publish at and
 * the Edition's content version, which it left unchanged. One object with a
 * status, not a union: the description of `/v1` (ADR 0031) keeps every field.
 */
const WrittenSchema = z.object({
  status: z.enum(['published', 'held']),
  id: z.string(),
  recordVersion: z.number().int().positive(),
  contentVersion: z.number().int().positive(),
  batchId: z.string(),
  /** Words only, published only: whether the Word's Recordings no longer read its text. */
  needsNewRecording: z.boolean().optional(),
});

/** Every batch's writes name it: one CLI run, or one admin save. */
export const BatchIdSchema = z.uuid();

/** A Batch's short description, which the Content queue shows on its card. */
const BatchDescriptionSchema = z.string().trim().min(1).max(200);

/** The content report: counts of the live records per kind and Category. */
const ContentReportSchema = z.object({
  words: z.number().int(),
  retiredWords: z.number().int(),
  wordsPerCategory: z.array(
    z.object({ categoryId: z.string(), displayName: z.string(), words: z.number().int() }),
  ),
  rarity: z.array(z.object({ rarity: z.number().int(), words: z.number().int() })),
  coverage: z.object({
    examples: z.number().int(),
    synonyms: z.number().int(),
    etymology: z.number().int(),
    stress: z.number().int(),
    region: z.number().int(),
  }),
  corrections: z.number().int(),
  retiredCorrections: z.number().int(),
  correctionsPerType: z.array(
    z.object({ correctionType: CorrectionTypeSchema, corrections: z.number().int() }),
  ),
  correctionsPerCategory: z.array(
    z.object({ categoryId: z.string(), displayName: z.string(), corrections: z.number().int() }),
  ),
  idioms: z.number().int(),
  retiredIdioms: z.number().int(),
  idiomsPerType: z.array(z.object({ idiomType: IdiomTypeSchema, idioms: z.number().int() })),
  /**
   * The media gaps (ADR 0099): live Words without a live Recording per Narrator Voice,
   * the live Words awaiting recording (missing in at least one Voice), and without an Illustration.
   */
  media: z.object({
    withoutRecording: z.array(z.object({ narratorVoice: z.string(), words: z.number().int() })),
    awaitingRecording: z.number().int(),
    withoutIllustration: z.number().int(),
  }),
});

/**
 * The content write API (ADR 0090, 0220): every write is checked by the
 * shared content rules; an Admin user's is published at once as a new content
 * version, an Агент's is held as a Draft of its Batch.
 */
export const contentWriteContract = {
  openBatch: contentProcedure
    .route({
      method: 'POST',
      path: '/admin/content/{editionId}/batches',
      summary: 'Open a batch of content writes',
      description:
        "An Агент's Batch is held: its writes are Drafts until the owner publishes or rejects it in the Content queue (ADR 0220). An Агент with too many open Batches is REFUSED by the rule `limit`.",
      tags: ['admin'],
    })
    .errors({ REFUSED: writeErrors.REFUSED })
    .input(
      z.strictObject({
        editionId: EditionIdSchema,
        /** What the Batch is about, shown on its card in the Content queue. */
        description: BatchDescriptionSchema.optional(),
      }),
    )
    .output(z.object({ batchId: BatchIdSchema })),
  create: contentProcedure
    .route({
      method: 'POST',
      path: recordPath,
      summary: 'Create a record; the backend issues its id',
      tags: ['admin'],
    })
    .errors(writeErrors)
    .input(
      z.strictObject({
        editionId: EditionIdSchema,
        kind: ContentRecordKindSchema,
        batchId: BatchIdSchema,
        /** The record's fields without its id. */
        fields: z.record(z.string(), z.unknown()),
        reason: ReasonSchema.optional(),
      }),
    )
    .output(WrittenSchema),
  uploadIllustration: contentProcedure
    .route({
      method: 'PUT',
      path: '/admin/content/{editionId}/records/word/{id}/illustration',
      summary: "Upload a Word's Illustration: checked, kept in the Media Store and published",
      description:
        'A PNG, square, at most 150 KB. It becomes the live Illustration, retires the one it replaces and raises the content version (ADR 0099).',
      tags: ['admin'],
    })
    .errors({ REFUSED: writeErrors.REFUSED })
    .input(
      z.strictObject({ editionId: EditionIdSchema, id: z.string(), png: IllustrationFileSchema }),
    )
    .output(
      z.object({
        contentVersion: z.number().int().positive(),
        illustration: LiveIllustrationSchema,
      }),
    ),
  addOtherVoices: contentProcedure
    .route({
      method: 'POST',
      path: '/admin/content/{editionId}/records/word/{id}/voices',
      summary:
        'Put a Word on the list of Words in all voices: the next run of the Recordings job records it in the missing Narrator Voices',
      description:
        'An Admin user only, at one confirmation and no reason; an Агент token is refused. It leaves an Action log row. The request stays, so a later change of the Lemma or Stress records the Word again in every voice (ADR 0195).',
      tags: ['admin'],
    })
    .errors({
      /** The Word is retired or gone, or it is on the list already. */
      NOT_ADDABLE: {
        status: 409,
        message: 'The Word is not live, or it is on the list of Words in all voices already',
        data: z.object({ reason: z.enum(['not-live', 'listed']) }),
      },
    })
    .input(z.strictObject({ editionId: EditionIdSchema, id: z.string().min(1).max(200) }))
    .output(z.object({ id: z.string() })),
  edit: contentProcedure
    .route({
      method: 'PUT',
      path: `${recordPath}/{id}`,
      summary: "Replace a record's fields",
      tags: ['admin'],
    })
    .errors(writeErrors)
    .input(
      z.strictObject({
        editionId: EditionIdSchema,
        kind: ContentRecordKindSchema,
        id: z.string(),
        batchId: BatchIdSchema,
        /** The record version the edit was made from. */
        recordVersion: z.number().int().positive(),
        fields: z.record(z.string(), z.unknown()),
        reason: ReasonSchema.optional(),
      }),
    )
    .output(WrittenSchema),
  retire: contentProcedure
    .route({
      method: 'POST',
      path: `${recordPath}/{id}/retire`,
      summary: 'Retire a record: it stays, marked retired',
      tags: ['admin'],
    })
    .errors(writeErrors)
    .input(
      z.strictObject({
        editionId: EditionIdSchema,
        kind: ContentRecordKindSchema,
        id: z.string(),
        batchId: BatchIdSchema,
        recordVersion: z.number().int().positive(),
        /**
         * The Word that replaces a Retired Word, so the reader's records move
         * to it (ADR 0214): a live Word of the Edition, never the Word itself.
         */
        replacedBy: WordIdSchema.optional(),
        reason: ReasonSchema.optional(),
      }),
    )
    .output(WrittenSchema),
  flag: contentProcedure
    .route({
      method: 'POST',
      path: `${recordPath}/{id}/flag`,
      summary: 'Flag a record for the Content queue',
      description:
        'A flag changes no content: it is an Action log row the Content queue lists. The same flag of the caller still open is kept as it is; an Агент with too many open flags is REFUSED by the rule `limit`.',
      tags: ['admin'],
    })
    .errors({ REFUSED: writeErrors.REFUSED })
    .input(
      z.strictObject({
        editionId: EditionIdSchema,
        kind: FlaggableKindSchema,
        id: z.string(),
        batchId: BatchIdSchema,
        reason: ReasonSchema,
      }),
    )
    .output(z.object({ id: z.string(), batchId: z.string() })),
  record: contentProcedure
    .route({
      method: 'GET',
      path: `${recordPath}/{id}`,
      summary: "A record's fields and its record version, which an edit is made from",
      tags: ['admin'],
    })
    .input(
      z.strictObject({ editionId: EditionIdSchema, kind: ContentRecordKindSchema, id: z.string() }),
    )
    .output(
      z.object({
        fields: z.record(z.string(), z.unknown()),
        recordVersion: z.number().int().positive(),
        retired: z.boolean(),
        /** Words only: whether the Word's Recordings no longer read its text. */
        needsNewRecording: z.boolean().optional(),
        /** Words only: the live Illustration, when the Word has one. */
        illustration: LiveIllustrationSchema.optional(),
        /**
         * Curated Collections only: when the collection appears on the rail.
         * Once it has passed, a change of its publish date is refused.
         */
        appearedAt: z.iso.datetime().optional(),
        /**
         * Entries only: the first source refused the quote check's fetch (a
         * 403, 429 or 5xx), when; the check asks it again a day later and the
         * record stays unchecked until it answers.
         */
        sourceRefused: z.object({ status: z.number().int(), at: z.iso.datetime() }).optional(),
      }),
    ),
  records: contentProcedure
    .route({
      method: 'GET',
      path: recordPath,
      summary:
        'The records of a kind, for the content editor: by a text query and a Category, retired ones on request, a page of 50 at a time with the count of every match',
      tags: ['admin'],
    })
    .input(
      z.strictObject({
        editionId: EditionIdSchema,
        kind: ContentRecordKindSchema,
        query: z.string().max(200).optional(),
        retired: z.stringbool().optional(),
        /** Only the records of this Category; a kind without Categories then lists none. */
        categoryId: z.string().min(1).max(200).optional(),
        /** Only the records of these ids, at most a page of them; an unknown id lists none. */
        ids: z.array(z.string().min(1).max(200)).max(CONTENT_PAGE_SIZE).optional(),
        /** Words only: those recorded in every declared Narrator Voice, or in fewer (ADR 0195); another kind then lists none. */
        recordings: RecordingsFilterSchema.optional(),
        /** The page from 1, of `CONTENT_PAGE_SIZE` records in label order; past the last one it lists none. */
        page: z.coerce.number<number>().int().positive().optional(),
      }),
    )
    .output(
      z.object({
        records: z.array(ContentRecordSummarySchema),
        /** How many records match, on every page. */
        total: z.number().int().nonnegative(),
      }),
    ),
  unchecked: contentProcedure
    .route({
      method: 'GET',
      path: '/admin/content/{editionId}/unchecked/{kind}',
      summary:
        'The next live record of a kind not checked yet, for «Перегляд», with the count of them all',
      description:
        'Records whose last change came in the newest batch come first. A record is checked at the record version an Admin user marked; any later write leaves it unchecked again.',
      tags: ['admin'],
    })
    .input(
      z.strictObject({
        editionId: EditionIdSchema,
        kind: ContentRecordKindSchema,
        /** How many of them the reader passed by in «Перегляд» with no answer; the record after them comes. */
        skip: z.coerce.number<number>().int().nonnegative().optional(),
      }),
    )
    .output(
      z.object({
        /** How many live records of the kind are not checked. */
        total: z.number().int().nonnegative(),
        /** The first of them after `skip`; none when every record is checked or skipped. */
        record: z
          .object({
            id: z.string(),
            fields: z.record(z.string(), z.unknown()),
            recordVersion: z.number().int().positive(),
          })
          .optional(),
      }),
    ),
  check: contentProcedure
    .route({
      method: 'POST',
      path: `${recordPath}/{id}/check`,
      summary: 'Mark a record checked at its record version: no content changes, an Action log row',
      description: 'An Admin user only, with no reason; an Агент token is refused.',
      tags: ['admin'],
    })
    .errors({ STALE: writeErrors.STALE })
    .input(
      z.strictObject({
        editionId: EditionIdSchema,
        kind: ContentRecordKindSchema,
        id: z.string(),
        recordVersion: z.number().int().positive(),
      }),
    )
    .output(z.object({ id: z.string(), recordVersion: z.number().int().positive() })),
  checkAll: contentProcedure
    .route({
      method: 'POST',
      path: '/admin/content/{editionId}/unchecked/{kind}/check',
      summary:
        'Mark every live record of a kind not checked yet checked at its record version, at one confirmation',
      description:
        'An Admin user only, with a reason; an Агент token is refused. Each record leaves the Action log row of a single check, with the reason; `total` is the count the confirmation named, and a different count now is refused.',
      tags: ['admin'],
    })
    .errors({
      CHANGED: {
        status: 409,
        message: 'The records not checked changed since the count the confirmation named',
        data: z.object({ total: z.number().int().nonnegative() }),
      },
    })
    .input(
      z.strictObject({
        editionId: EditionIdSchema,
        kind: ContentRecordKindSchema,
        /** How many records the confirmation named. */
        total: z.number().int().positive(),
        /** Why, kept in each record's Action log row. */
        reason: ReasonSchema,
      }),
    )
    .output(z.object({ checked: z.number().int().nonnegative() })),
  report: contentProcedure
    .route({
      method: 'GET',
      path: '/admin/content/{editionId}/report',
      summary: "Counts of the content against the Edition's content targets",
      tags: ['admin'],
    })
    .input(z.strictObject({ editionId: EditionIdSchema }))
    .output(
      z.object({
        contentVersion: z.number().int().positive(),
        report: ContentReportSchema,
        targets: ContentTargetsSchema,
        /** Each target the content falls short of. */
        missed: z.array(z.object({ target: z.string(), message: z.string() })),
        /**
         * The quote check: records changed since their last check, and
         * records whose quote was not found on their source page.
         */
        quoteCheck: z.object({
          unverified: z.number().int().nonnegative(),
          failed: z.number().int().nonnegative(),
        }),
      }),
    ),
};
