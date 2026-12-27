import { z } from 'zod';

import { EditionIdSchema } from '../edition';
import {
  recordValueFault,
  SYNC_BATCH_SIZE,
  SYNC_RECORD_LIMITS,
  type RecordValueFault,
} from '../sync';
import { signedIn } from './procedure';

/** The key of a record of the user state, as the app's Core names it. */
const RecordKeySchema = z.string().min(1);

const { keyLength, valueBytes, valueDepth } = SYNC_RECORD_LIMITS;

type JsonValue = z.output<ReturnType<typeof z.json>>;

const VALUE_FAULTS: Record<RecordValueFault, string> = {
  'not-json': 'Expected JSON',
  'too-deep': `nests deeper than ${String(valueDepth)} levels`,
  'too-large': `takes more than ${String(valueBytes / 1024)} KB of JSON`,
};

/**
 * The value of a record as a device pushes it, as JSON, or `null` for a
 * tombstone: the record is deleted. The backend keeps it without reading it
 * (ADR 0041). `z.json()` would check it by recursion and copy each of its
 * nodes; `recordValueFault` walks it once, and only up to its limits.
 */
const PushedValueSchema = z.custom<JsonValue>().superRefine((value, context) => {
  const fault = recordValueFault(value);
  if (fault !== undefined) context.addIssue({ code: 'custom', message: VALUE_FAULTS[fault] });
});

/**
 * The value of a record as the backend answers it: checked when it was
 * pushed, so it is not walked again.
 */
const KeptValueSchema = z.custom<JsonValue>((value) => value !== undefined, 'Expected JSON');

/** The schemas above, which the API's description shows as JSON: no schema says so by itself. */
export const JSON_VALUE_SCHEMAS: ReadonlySet<unknown> = new Set([
  PushedValueSchema,
  KeptValueSchema,
]);

/**
 * When the app's Core wrote the change, in milliseconds since 1970-01-01 UTC,
 * by the device's clock. 0 is older than any change.
 */
const ChangedAtSchema = z.number().int().nonnegative();

/** A cursor of Sync: the server's sequence number of the last record a device pulled. */
const CursorSchema = z.number().int().nonnegative();

/** One change of a record, as a pull answers it. */
export const RecordChangeSchema = z.object({
  key: RecordKeySchema,
  value: KeptValueSchema,
  changedAt: ChangedAtSchema,
});

/** One change of a record, as a device pushes it. */
export const PushedChangeSchema = z.strictObject({
  key: RecordKeySchema,
  value: PushedValueSchema,
  changedAt: ChangedAtSchema,
});

/** The changes of a push. Zod reads every item of a list too long, so the length is checked first. */
const PushedChangesSchema = z.preprocess(
  (changes: z.input<typeof PushedChangeSchema>[], context) => {
    if (Array.isArray(changes) && changes.length > SYNC_BATCH_SIZE) {
      context.addIssue({
        code: 'custom',
        message: `Expected at most ${String(SYNC_BATCH_SIZE)} changes`,
      });
    }
    return changes;
  },
  z.array(PushedChangeSchema).max(SYNC_BATCH_SIZE),
);

/** A procedure of Sync, on the Account of its Session in one Edition. */
const ofSync = signedIn.errors({
  /** An Edition the backend doesn't serve, or one with the Account or Sync switched off. */
  NOT_FOUND: { message: 'Not found' },
  /**
   * Over the limit of 600 Sync requests, pushes and pulls together, of one
   * Session in 10 minutes, or of 2 400 of all the Account's; a push also over
   * the 128 MB the Account may push in an hour, or beside too many others of
   * the Account, and a pull over the 512 MB it may pull in an hour. `Retry-After` says, in seconds, when to try again.
   */
  TOO_MANY_REQUESTS: { message: 'Too many requests' },
});

/**
 * The Sync procedures: a device pushes the changes of its user state and
 * pulls those of the Account's other devices, for its Session's Account in
 * its Edition only. The
 * backend keeps each record as it is, and the later change time wins
 * (ADR 0041).
 */
export const syncContract = {
  push: ofSync
    .route({
      method: 'POST',
      path: '/editions/{editionId}/records',
      summary: "Keep a device's changes of its records",
      description: `Each change replaces the record kept under its key only when its change time is later; a change time later than the server's own time counts as the server's. A change that is not later is ignored without an error: the next pull answers the record kept. A key has at most ${String(keyLength)} characters and a value at most ${String(valueBytes / 1024)} KB as compact JSON in UTF-8, nested at most ${String(valueDepth)} levels deep; a push with one over is BAD_REQUEST. An Account keeps at most 120 000 records in an Edition, a tombstone not one, so a deletion frees the room of its record; a push that would go over is TOO_MANY_RECORDS. So is one that would take the values of the Account in every Edition over 20 MB as Postgres writes their JSON, or their keys, those of tombstones too, over 10 MB, unless it takes none more. Either is refused whole. Of the tombstones the latest 20 000 are kept.`,
      tags: ['sync'],
    })
    .errors({
      /**
       * The push would take the Account's records in the Edition, a tombstone
       * not one, over 120 000; nothing of it is kept. A change of a record
       * kept and a deletion are still taken (ADR 0205).
       */
      TOO_MANY_RECORDS: { status: 409, message: 'Too many records' },
    })
    .input(
      z.strictObject({
        editionId: EditionIdSchema,
        changes: PushedChangesSchema,
      }),
    )
    .output(z.object({})),

  pull: ofSync
    .route({
      method: 'GET',
      path: '/editions/{editionId}/records',
      summary: 'The records kept after a cursor',
      description:
        'The records changed after the cursor, in the order the server kept them, with the cursor to ask after next.',
      tags: ['sync'],
    })
    .input(
      z.strictObject({
        editionId: EditionIdSchema,
        /** The cursor the last pull answered; from the first record without one. */
        after: z.coerce.number<number>().int().nonnegative().optional(),
        /** The most records to answer; as many as a page holds without one. */
        limit: z.coerce.number<number>().int().positive().max(SYNC_BATCH_SIZE).optional(),
      }),
    )
    .output(
      z.object({
        /** The records changed after the cursor, oldest change kept first; a tombstone's value is `null`. */
        records: z.array(RecordChangeSchema),
        /** The cursor to ask after next: the last record's, or the one asked after when none came. */
        cursor: CursorSchema,
        /** Whether more records follow the cursor. */
        more: z.boolean(),
      }),
    ),
};
