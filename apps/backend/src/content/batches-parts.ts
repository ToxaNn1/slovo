import type { RecordKind } from '@slovo/content-rules';
import type { Actor, Clock, Edition, EditionRegistry } from '@slovo/server-core';
import { and, asc, eq, inArray, isNull, like } from 'drizzle-orm';

import type { Database } from '../database/database';
import {
  contentBatches,
  contentDrafts,
  type ContentAuthor,
  type DraftOutcome,
} from '../database/schema';
import { holdContentVersion, type WriteOp } from './content-records';
import type { ContentWrite, StoredRecord, Writer } from './content-write';

/** A transaction of the content database. */
export type Tx = Parameters<Parameters<Database['db']['transaction']>[0]>[0];
export type LoggedFields = Readonly<Record<string, unknown>>;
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
  /** Saves writes as the Edition's next content version. */
  publication(
    tx: Tx,
    at: {
      readonly edition: Edition;
      readonly editionId: string;
      readonly contentVersion: number;
      readonly now: Date;
    },
  ): Promise<Publication>;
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
  end(): Promise<{ readonly contentVersion: number; readonly keep: () => void }>;
}

/** What a write held as a Draft answers: the version it will publish at, the content version it left. */
export interface Held {
  readonly id: string;
  readonly recordVersion: number;
  readonly contentVersion: number;
  readonly batchId: string;
}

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

/** A Batch takes writes until it ends: published, rejected, reviewed or rolled back. */
export const open = isNull(contentBatches.reviewedAt);
/** The Batches in the Content queue: an Агент's, still open (ADR 0090, 0220). */
export const queued = and(like(contentBatches.changedBy, 'agent:%'), open);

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

/** Makes a Batch: the one insert of its row, for a write, an import or a rollback. */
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

/** The kinds the Drafts are of, each once. */
export function kindsOf(drafts: readonly { readonly kind: RecordKind }[]) {
  return [...new Set(drafts.map(({ kind }) => kind))];
}

/**
 * The writer's own open Batch of the Edition, with the Edition's content
 * version held: a Batch that ended takes no more writes.
 */
export async function ownBatch(tx: Tx, writer: Writer, editionId: string, batchId: string) {
  const contentVersion = await holdContentVersion(tx, editionId);
  if (contentVersion === undefined) return { ok: false, reason: 'not-imported' } as const;
  const [batch] = await tx
    .select({ held: contentBatches.held })
    .from(contentBatches)
    .where(
      and(
        eq(contentBatches.id, batchId),
        eq(contentBatches.editionId, editionId),
        eq(contentBatches.changedBy, authorOf(writer)),
        open,
      ),
    );
  if (batch === undefined) return { ok: false, reason: 'not-found' } as const;
  return { ok: true, held: batch.held, contentVersion } as const;
}

/**
 * The Content queue's open Batch by id, locked: the Edition's content
 * version first, then the row, in a write's order. A held Batch is
 * published or rejected; one published before ADR 0220 is reviewed or rolled back.
 */
export async function lockedBatch(tx: Tx, batchId: string, held: boolean) {
  const [found] = await tx
    .select({ editionId: contentBatches.editionId })
    .from(contentBatches)
    .where(eq(contentBatches.id, batchId));
  if (found === undefined) return undefined;
  const contentVersion = await holdContentVersion(tx, found.editionId);
  if (contentVersion === undefined) return undefined;
  const [batch] = await tx
    .select()
    .from(contentBatches)
    .where(and(eq(contentBatches.id, batchId), eq(contentBatches.held, held), queued))
    .for('update');
  return batch === undefined ? undefined : { batch, contentVersion };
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

/** The Batch's Drafts still held, in its order. */
export async function heldDrafts(tx: Tx, batchId: string) {
  return tx
    .select()
    .from(contentDrafts)
    .where(and(eq(contentDrafts.batchId, batchId), isNull(contentDrafts.outcome)))
    .orderBy(asc(contentDrafts.position));
}
