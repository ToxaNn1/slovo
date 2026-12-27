import type { RecordKind } from '@slovo/content-rules';
import type { Actor, Clock, Edition, EditionRegistry } from '@slovo/server-core';
import { and, asc, eq, getTableColumns, inArray, isNull, like, sql } from 'drizzle-orm';

import type { Database } from '../../database/database';
import {
  contentBatches,
  contentDrafts,
  type ContentAuthor,
  type DraftOutcome,
} from '../../database/schema';
import type { WriteOp } from '../content-records';
import { createEditionContentChange, type ContentChange } from '../content-change';
import type { ContentWrite, StoredRecord, Writer } from '../content-write';

/** A transaction of the content database. */
export type Tx = Parameters<Parameters<Database['db']['transaction']>[0]>[0];
/** A Draft of a held Batch, as its row keeps it. */
export type Draft = typeof contentDrafts.$inferSelect;

/**
 * The record write path a Batch writes through (ADR 0090), in a transaction
 * that holds the Edition's content version.
 */
export interface RecordWrites {
  /** The live record of the kind by its id. */
  live(tx: Tx, editionId: string, kind: RecordKind, id: string): Promise<StoredRecord | undefined>;
  /**
   * Checks a write as its save would, against the content at `contentVersion`
   * with the `drafts` applied, and writes nothing but a new record's id. A
   * refusal is thrown as `Refused`.
   */
  check(
    tx: Tx,
    write: {
      readonly edition: Edition;
      readonly editionId: string;
      readonly kind: RecordKind;
      readonly change: ContentWrite;
      readonly current: StoredRecord | undefined;
      readonly id?: string | undefined;
      readonly recordVersion: number;
      readonly contentVersion: number;
      readonly drafts: readonly Draft[];
      readonly changedBy: ContentAuthor;
      readonly batchId: string;
      readonly now: Date;
    },
  ): Promise<{ readonly id: string; readonly fields: Record<string, unknown> }>;
  /** Saves writes as the Edition's next content version, inside its content change. */
  publication(change: ContentChange & { readonly edition: Edition }): Promise<Publication>;
}

/** The writes of one content version, saved one by one. */
export interface Publication {
  /** Saves one write with its Action log row; a refusal is thrown as `Refused` and saves nothing. */
  save(write: {
    readonly kind: RecordKind;
    readonly change: ContentWrite;
    readonly current: StoredRecord | undefined;
    readonly id?: string | undefined;
    readonly op: WriteOp;
    readonly changedBy: ContentAuthor;
    readonly batchId: string;
    readonly who: Actor;
    readonly reason: string | null;
  }): Promise<{
    readonly id: string;
    readonly recordVersion: number;
    readonly needsNewRecording: boolean;
  }>;
  /**
   * Publishes the content version when a write was saved; `keep` once the
   * transaction commits keeps the Edition's records at it.
   */
  end(): { readonly contentVersion: number; readonly keep: () => void };
}

/** What a write held as a Draft answers: the version it will publish at, the content version it left. */
export interface Held {
  readonly id: string;
  readonly recordVersion: number;
  readonly contentVersion: number;
  readonly batchId: string;
}

/** The most Drafts one Batch keeps, the returned ones too: each write reads the Batch whole. */
export const MOST_DRAFTS = 5000;
/** The most bytes the fields of one Batch's Drafts hold together. */
export const MOST_DRAFT_BYTES = 32 * 1024 * 1024;
/** The most Batches one Агент keeps open in an Edition. */
export const MOST_OPEN_BATCHES = 2000;
/** The most flags of one Агент that wait for a decision. */
export const MOST_OPEN_FLAGS = 1000;

/**
 * A Draft's revision: what its write is, as a hash, the same while the write
 * is the same. A publish and an edit name the one they were made from.
 */
export const draftRevision = sql<string>`encode(sha256(convert_to(concat_ws(' ', ${contentDrafts.op}, ${contentDrafts.baseVersion}, ${contentDrafts.fields}::text), 'UTF8')), 'hex')`;

/**
 * A Batch's revision over the rows of its held Drafts: it changes with every
 * write, edit or withdrawal of one, two in the same instant too (`xmin`, the
 * row's last write), and needs none of their fields.
 */
export const batchRevision = sql<string>`md5(coalesce(string_agg(${contentDrafts.kind} || ' ' || ${contentDrafts.id} || ' ' || extract(epoch from ${contentDrafts.changedAt})::text || ' ' || ${contentDrafts}.xmin::text, ',' order by ${contentDrafts.position}), ''))`;

export const DRAFT_OUTCOMES = [
  'published',
  'skipped',
  'returned',
] as const satisfies DraftOutcome[];
export type Outcome = Readonly<Record<(typeof DRAFT_OUTCOMES)[number], readonly string[]>>;

/** What the parts of the Batches share: the database, the clock, the Editions and the record write path. */
export interface BatchDependencies {
  readonly database: Database;
  readonly clock: Clock;
  readonly editions: EditionRegistry;
  readonly writes: RecordWrites;
}

/**
 * Where a Batch is in its life (ADR 0090, 0220): an Admin user's or an
 * import's publishes each write at once; an Агент's holds its writes as
 * Drafts in the Content queue until the owner publishes or rejects them; a
 * Batch that ended takes no more writes.
 */
export type BatchState = 'publishing' | 'holding' | 'ended';

/** The state of a Batch by its row. */
export const stateOf = ({
  held,
  reviewedAt,
}: Pick<typeof contentBatches.$inferSelect, 'held' | 'reviewedAt'>): BatchState =>
  reviewedAt !== null ? 'ended' : held ? 'holding' : 'publishing';

/** The Batches in the Content queue: an Агент's, still `holding` (ADR 0090, 0220). */
export const queued = and(
  like(contentBatches.changedBy, 'agent:%'),
  eq(contentBatches.held, true),
  isNull(contentBatches.reviewedAt),
);

export const authorOf = (writer: Writer): ContentAuthor =>
  writer.kind === 'agent' ? `agent:${writer.name}` : `admin:${writer.email}`;

/** The Action log's name for the writer. */
export const whoOf = (writer: Writer): Actor =>
  writer.kind === 'agent'
    ? { kind: 'agent', name: writer.name }
    : { kind: 'admin-user', email: writer.email };

export const adminActor = (email: string): Actor => ({ kind: 'admin-user', email });

/** A Batch's Draft of a record. */
export const draftKey = (batchId: string, kind: RecordKind, id: string) =>
  and(eq(contentDrafts.batchId, batchId), eq(contentDrafts.kind, kind), eq(contentDrafts.id, id));

/**
 * The write a Draft publishes: a new record, or its fields replacing the
 * record's from the version the Draft was written from. A retire's fields
 * hold `retired` and the Word that replaces it already.
 */
export function draftChange(draft: {
  readonly op: 'create' | 'edit' | 'retire';
  readonly id: string;
  readonly fields: Readonly<Record<string, unknown>>;
  readonly baseVersion: number | null;
}): ContentWrite {
  return draft.op === 'create'
    ? { op: 'create', fields: draft.fields }
    : { op: 'edit', id: draft.id, recordVersion: draft.baseVersion ?? 1, fields: draft.fields };
}

/** Makes a Batch: the one insert of its row, for a write or an import. */
export async function newBatch(
  tx: Pick<Database['db'], 'insert'>,
  values: typeof contentBatches.$inferInsert,
): Promise<string> {
  const [batch] = await tx
    .insert(contentBatches)
    .values(values)
    .returning({ id: contentBatches.id });
  if (batch === undefined) throw new Error('the batch was not written');
  return batch.id;
}

/** The state of the writer's own Batch of the Edition: one that ended takes no more writes. */
export async function ownBatch(tx: Tx, writer: Writer, editionId: string, batchId: string) {
  const [batch] = await tx
    .select({ held: contentBatches.held, reviewedAt: contentBatches.reviewedAt })
    .from(contentBatches)
    .where(
      and(
        eq(contentBatches.id, batchId),
        eq(contentBatches.editionId, editionId),
        eq(contentBatches.changedBy, authorOf(writer)),
      ),
    );
  const state = batch === undefined ? 'ended' : stateOf(batch);
  if (state === 'ended') return { ok: false, reason: 'not-found' } as const;
  return { ok: true, state } as const;
}

/** A held Batch that is not in the Content queue, or whose Edition is not imported or not served. */
const missing = { ok: false, reason: 'not-found' } as const;

/**
 * Runs a change on the Content queue's held Batch by id, inside its
 * Edition's content change: the Edition's content version is held first,
 * then the Batch row is locked, in a write's order, to publish or reject it.
 */
export function createHeldBatchChange({
  database,
  clock,
  editions,
}: Pick<BatchDependencies, 'database' | 'clock' | 'editions'>) {
  const changeEditionContent = createEditionContentChange({ database, clock, editions });
  return async function changeHeldBatch<R>(
    batchId: string,
    change: (
      change: ContentChange & {
        readonly edition: Edition;
        readonly batch: typeof contentBatches.$inferSelect;
      },
    ) => Promise<R>,
  ): Promise<R | typeof missing> {
    const [found] = await database.db
      .select({ editionId: contentBatches.editionId })
      .from(contentBatches)
      .where(eq(contentBatches.id, batchId));
    if (found === undefined) return missing;
    const changed = await changeEditionContent(found.editionId, async (each) => {
      const [batch] = await each.tx
        .select()
        .from(contentBatches)
        .where(and(eq(contentBatches.id, batchId), queued))
        .for('update');
      return batch === undefined ? { missing } : { result: await change({ ...each, batch }) };
    });
    return 'result' in changed ? changed.result : missing;
  };
}

/** Ends a Batch: what became of its Drafts, if it held any. */
export async function endBatch(tx: Tx, batchId: string, now: Date, outcome?: Outcome) {
  for (const kept of outcome === undefined ? [] : DRAFT_OUTCOMES) {
    const ids = outcome?.[kept] ?? [];
    if (ids.length === 0) continue;
    await tx
      .update(contentDrafts)
      .set({ outcome: kept })
      .where(
        and(
          eq(contentDrafts.batchId, batchId),
          isNull(contentDrafts.outcome),
          inArray(contentDrafts.id, [...ids]),
        ),
      );
  }
  await tx.update(contentBatches).set({ reviewedAt: now }).where(eq(contentBatches.id, batchId));
}

/** The Batch's Drafts still held, in its order, each with its revision. */
export async function heldDrafts(tx: Tx, batchId: string) {
  return tx
    .select({ ...getTableColumns(contentDrafts), revision: draftRevision })
    .from(contentDrafts)
    .where(and(eq(contentDrafts.batchId, batchId), isNull(contentDrafts.outcome)))
    .orderBy(asc(contentDrafts.position));
}
