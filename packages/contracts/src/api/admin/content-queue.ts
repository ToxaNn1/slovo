import { z } from 'zod';

import { EditionIdSchema } from '../../edition';
import { MistakeTypeSchema, ReportedRoundSchema } from '../../mistake-report';
import { ADMIN_ERRORS } from '../admin-errors';
import { procedure } from '../procedure';
import { ReasonSchema } from '../reason';
import {
  BatchIdSchema,
  ContentRecordKindSchema,
  FlaggableKindSchema,
  writeErrors,
} from './content';
import { KeptEntrySchema } from './readers';

/** A batch of the Content queue's procedures is named by its id. */
const QueueBatchSchema = z.object({
  id: z.string(),
  editionId: EditionIdSchema,
  /** The Агент token's name the batch came from. */
  author: z.string(),
  createdAt: z.string(),
  /** What the Агент said the Batch is about; none when it said nothing. */
  description: z.string().nullable(),
  /** Records the batch created. */
  added: z.number().int().nonnegative(),
  /** Records the batch edited or retired. */
  changed: z.number().int().nonnegative(),
  /** Whether its records exceed the alert limit (ADR 0090): «понад поріг», else «готова». */
  overLimit: z.boolean(),
  /** What its held Drafts are now: it changes with every write, edit or withdrawal of one. */
  revision: z.string(),
});

/** What a Draft writes, as one short text: the same while its write is the same. */
const DraftRevisionSchema = z.string().min(1).max(100);

/** The Drafts a call names that are not as the caller saw them. */
const ChangedDraftsSchema = z.object({
  records: z.array(z.object({ kind: ContentRecordKindSchema, id: z.string() })),
});

/** A Draft changed since the caller read it; nothing is written. */
const draftsChanged = {
  CHANGED: {
    status: 409,
    message: 'A Draft changed since it was read: read the Batch again',
    data: ChangedDraftsSchema,
  },
} as const;

/** A record's fields, as a Draft or the live content keeps them. */
const RecordFieldsSchema = z.record(z.string(), z.unknown());

/** What every record a batch wrote shows in the Batch window. */
const queueBatchRecordBase = {
  kind: ContentRecordKindSchema,
  id: z.string(),
  /** The lemma, expression, form, title, name or date the record is known by after the batch. */
  label: z.string(),
  /** A short line: the Definition, meaning, Correction or the like. */
  line: z.string(),
  /** The record's fields after the batch: its Draft's, or what the batch published. */
  fields: RecordFieldsSchema,
  /**
   * A held Batch's Draft: `held` until the owner decides, then `published`,
   * `skipped` (stale or refused when published) or `returned` to the Агент.
   * A batch published before ADR 0220 has its records `published`.
   */
  outcome: z.enum(['held', 'published', 'skipped', 'returned']),
};

/** A record a batch wrote: what the batch did to it, by its first and last write. */
const QueueBatchRecordSchema = z.object({
  ...queueBatchRecordBase,
  /** `added`: the batch created it; `retired`: the batch retired it; `changed`: it edited it. */
  change: z.enum(['added', 'changed', 'retired']),
  /**
   * For a changed or retired record, its live fields beside the Draft's (for a
   * batch published before ADR 0220, its fields before the batch); none for an added one.
   */
  before: RecordFieldsSchema.nullable(),
  /** A held Draft's revision, which its publish and its edit name; none once it is not held. */
  revision: DraftRevisionSchema.optional(),
});

/** An open flag: an Агент's or the quote check's note on a record. */
const QueueFlagSchema = z.object({
  /** The flag's Action log row. */
  id: z.number().int().positive(),
  editionId: EditionIdSchema,
  kind: FlaggableKindSchema,
  recordId: z.string(),
  /** The Агент's name, or `quote-check`. */
  author: z.string(),
  explanation: z.string(),
  at: z.string(),
});

/** A Mistake Report still to check. */
const QueueReportSchema = z.object({
  id: z.string(),
  editionId: EditionIdSchema,
  entryId: z.string(),
  type: MistakeTypeSchema,
  comment: z.string(),
  /** For a report of type `options`, the pick Round as the reader saw it; none for another type. */
  round: ReportedRoundSchema.nullable(),
  appVersion: z.string(),
  contentVersion: z.number().int(),
  receivedAt: z.string(),
  /** The Entry reported as the content database keeps it now; none when the Edition has no record of its id. */
  entry: KeptEntrySchema.nullable(),
  /** The email of the signed-in reader's Account; none for an anonymous report or a deleted Account. */
  accountEmail: z.string().nullable(),
});

const queuePath = '/admin/content-queue';

/**
 * The Content queue (ADR 0090, 0220): the Агент Batches held for the owner,
 * the open flags and the Mistake Reports. Every write takes the
 * admin header and a reason; an Агент token is refused. An Агент reads the
 * records of its own batches; a Batch reader token (the local Агент) reads
 * every batch and its records.
 */
export const contentQueueContract = {
  batches: procedure
    .route({
      method: 'GET',
      path: `${queuePath}/batches`,
      summary: 'The Агент batches held for the owner, oldest first',
      tags: ['admin'],
    })
    .errors(ADMIN_ERRORS)
    .input(z.strictObject({ editionId: EditionIdSchema.optional() }))
    .output(z.object({ batches: z.array(QueueBatchSchema) })),
  batchRecords: procedure
    .route({
      method: 'GET',
      path: `${queuePath}/batches/{batchId}/records`,
      summary: 'The records a batch created, edited or retired, in the order it first wrote them',
      description:
        "A held Batch's Drafts, kept after it is published or rejected; a batch published before ADR 0220 is read from its Action log rows. An unknown batch is NOT_FOUND.",
      tags: ['admin'],
    })
    .errors(ADMIN_ERRORS)
    .input(z.strictObject({ batchId: BatchIdSchema }))
    .output(
      z.object({
        records: z.array(QueueBatchRecordSchema),
        /** The held Batch's revision these records are of, as `batches` lists it; none for a batch not held. */
        revision: z.string().optional(),
      }),
    ),
  publishBatch: procedure
    .route({
      method: 'POST',
      path: `${queuePath}/batches/{batchId}/publish`,
      summary: "Publishes a held Batch's ticked Drafts as one content version and returns the rest",
      description:
        'Each ticked Draft, in the Batch order, goes through the ordinary save; one whose record changed since or which the checks now refuse is skipped. Each ticked Draft names the revision it was read at: when one still held changed since, or names none, the publish is CHANGED and writes nothing. The unticked Drafts return to the Агент and the Batch closes (ADR 0220). A Batch not held or closed is NOT_FOUND.',
      tags: ['admin'],
    })
    .errors({ ...ADMIN_ERRORS, ...draftsChanged })
    .input(
      z.strictObject({
        batchId: BatchIdSchema,
        /** The ticked Drafts, by record, each at the revision `batchRecords` answered. */
        records: z
          .array(
            z.strictObject({
              kind: ContentRecordKindSchema,
              id: z.string().min(1).max(200),
              revision: DraftRevisionSchema.optional(),
            }),
          )
          .max(10_000),
        reason: ReasonSchema,
      }),
    )
    .output(
      z.object({
        /** The Edition's content version after the publish; unchanged when nothing was published. */
        contentVersion: z.number().int().positive(),
        published: z.array(z.string()),
        skipped: z.array(z.string()),
        returned: z.array(z.string()),
      }),
    ),
  rejectBatch: procedure
    .route({
      method: 'POST',
      path: `${queuePath}/batches/{batchId}/reject`,
      summary: 'Returns every Draft of a held Batch to the Агент and closes it',
      tags: ['admin'],
    })
    .errors(ADMIN_ERRORS)
    .input(z.strictObject({ batchId: BatchIdSchema, reason: ReasonSchema }))
    .output(z.object({ returned: z.array(z.string()) })),
  withdrawDrafts: procedure
    .route({
      method: 'POST',
      path: `${queuePath}/batches/{batchId}/withdraw`,
      summary: 'Returns the named Drafts of a held Batch before it is published',
      description:
        "The Агент withdraws from its own held Batch, an Admin user from any: each named Draft still held returns, as an unticked one does on a publish; a name not held is left out of `returned`. The Batch closes once it holds no Draft. A Batch not held, closed or another Агент's is NOT_FOUND.",
      tags: ['admin'],
    })
    .errors(ADMIN_ERRORS)
    .input(
      z.strictObject({
        batchId: BatchIdSchema,
        records: z
          .array(z.strictObject({ kind: ContentRecordKindSchema, id: z.string().min(1).max(200) }))
          .max(10_000),
        reason: ReasonSchema,
      }),
    )
    .output(z.object({ returned: z.array(z.string()), closed: z.boolean() })),
  editDraft: procedure
    .route({
      method: 'PUT',
      path: `${queuePath}/batches/{batchId}/drafts/{kind}/{id}`,
      summary: "Replaces a held Draft's fields, checked as a write; it stays unpublished",
      description:
        'The edit names the revision the Draft was read at: when it changed since, or none is named, the edit is CHANGED and writes nothing.',
      tags: ['admin'],
    })
    .errors({ ...ADMIN_ERRORS, REFUSED: writeErrors.REFUSED, ...draftsChanged })
    .input(
      z.strictObject({
        batchId: BatchIdSchema,
        kind: ContentRecordKindSchema,
        id: z.string().min(1).max(200),
        fields: RecordFieldsSchema,
        /** The revision of the Draft the edit was made from. */
        revision: DraftRevisionSchema.optional(),
      }),
    )
    .output(
      z.object({
        id: z.string(),
        /** The Draft's revision after the edit. */
        revision: DraftRevisionSchema,
      }),
    ),
  flags: procedure
    .route({
      method: 'GET',
      path: `${queuePath}/flags`,
      summary: 'The flags not accepted or rejected yet, the oldest 500',
      tags: ['admin'],
    })
    .errors(ADMIN_ERRORS)
    .input(z.strictObject({ editionId: EditionIdSchema.optional() }))
    .output(z.object({ flags: z.array(QueueFlagSchema) })),
  resolveFlag: procedure
    .route({
      method: 'POST',
      path: `${queuePath}/flags/{id}`,
      summary: 'Accepts or rejects a flag; the content stays',
      tags: ['admin'],
    })
    .errors(ADMIN_ERRORS)
    .input(
      z.strictObject({
        id: z.coerce.number().int().positive(),
        decision: z.enum(['accept', 'reject']),
        reason: ReasonSchema,
      }),
    )
    .output(z.object({ resolved: z.literal(true) })),
  reports: procedure
    .route({
      method: 'GET',
      path: `${queuePath}/reports`,
      summary: 'The Mistake Reports still to check, oldest first',
      tags: ['admin'],
    })
    .errors(ADMIN_ERRORS)
    .input(z.strictObject({ editionId: EditionIdSchema.optional() }))
    .output(z.object({ reports: z.array(QueueReportSchema) })),
  resolveReport: procedure
    .route({
      method: 'POST',
      path: `${queuePath}/reports/{id}/resolve`,
      summary: '«Вирішено»: deletes the Mistake Report',
      tags: ['admin'],
    })
    .errors(ADMIN_ERRORS)
    .input(z.strictObject({ id: z.uuid(), reason: ReasonSchema }))
    .output(z.object({ resolved: z.literal(true) })),
};
