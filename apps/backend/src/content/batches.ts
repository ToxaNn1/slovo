import { ALERT_THRESHOLD_DEFAULTS } from '@slovo/server-core';
import { and, asc, eq, inArray, isNull, sql } from 'drizzle-orm';

import type { Database } from '../database/database';
import { actionLog, contentBatches, contentDrafts } from '../database/schema';
import { logged } from './content-records';
import { queued, type BatchDependencies } from './batches-parts';
import { createHeldBatches } from './batches-drafts';
import { createBatchRecords } from './batches-records';
import { createPublishedBatches } from './batches-rollback';
import { createBatchWrites } from './batches-write';

export {
  newBatch,
  type Draft,
  type Held,
  type Publication,
  type RecordWrites,
} from './batches-parts';

/**
 * The open Batches of the Content queue, oldest first, with their counts:
 * the one read of the queue that needs no write path, for the alert's cron.
 */
export function batchList({ db }: Database) {
  /**
   * By batch, the records each wrote and those of them its first write of
   * created, counted in the database: the list of batches and the alert read
   * two numbers a batch, not the fields its writes logged.
   */
  async function countsOf(batchIds: readonly string[]) {
    if (batchIds.length === 0) return new Map<string, { records: number; added: number }>();
    const { kind, id } = logged;
    const firsts = db
      .selectDistinctOn([actionLog.batchId, kind, id], {
        batchId: actionLog.batchId,
        op: logged.op.as('op'),
      })
      .from(actionLog)
      .where(and(inArray(actionLog.batchId, [...batchIds]), logged.isWrite))
      .orderBy(actionLog.batchId, kind, id, asc(actionLog.id))
      .as('firsts');
    const rows = await db
      .select({
        batchId: firsts.batchId,
        records: sql<number>`count(*)::int`,
        added: sql<number>`(count(*) filter (where ${firsts.op} = 'create'))::int`,
      })
      .from(firsts)
      .groupBy(firsts.batchId);
    return new Map(
      rows.flatMap(({ batchId, records, added }) =>
        batchId === null ? [] : [[batchId, { records, added }] as const],
      ),
    );
  }

  /** By held batch, its Drafts still held and those of them that create a record. */
  async function draftCountsOf(batchIds: readonly string[]) {
    if (batchIds.length === 0) return new Map<string, { records: number; added: number }>();
    const rows = await db
      .select({
        batchId: contentDrafts.batchId,
        records: sql<number>`count(*)::int`,
        added: sql<number>`(count(*) filter (where ${contentDrafts.op} = 'create'))::int`,
      })
      .from(contentDrafts)
      .where(and(inArray(contentDrafts.batchId, [...batchIds]), isNull(contentDrafts.outcome)))
      .groupBy(contentDrafts.batchId);
    return new Map(rows.map(({ batchId, records, added }) => [batchId, { records, added }]));
  }

  /**
   * The open batches, oldest first, with the records each added and changed:
   * a held batch's Drafts (ADR 0220), a batch published before it by its
   * Action log rows. One whose records exceed `limit` is over the alert limit.
   */
  async function batches(editionId?: string, limit = ALERT_THRESHOLD_DEFAULTS.batchRecords) {
    const open = await db
      .select()
      .from(contentBatches)
      .where(
        editionId === undefined ? queued : and(queued, eq(contentBatches.editionId, editionId)),
      )
      .orderBy(asc(contentBatches.createdAt));
    const drafts = await draftCountsOf(open.filter(({ held }) => held).map(({ id }) => id));
    const counts = await countsOf(open.filter(({ held }) => !held).map(({ id }) => id));
    return open.map((batch) => {
      const { records, added } = (batch.held ? drafts : counts).get(batch.id) ?? {
        records: 0,
        added: 0,
      };
      return {
        id: batch.id,
        editionId: batch.editionId,
        author: batch.changedBy.replace(/^agent:/, ''),
        createdAt: batch.createdAt.toISOString(),
        state: batch.held ? ('held' as const) : ('published-unreviewed' as const),
        description: batch.description,
        added,
        changed: records - added,
        overLimit: records > limit,
      };
    });
  }
  return batches;
}

/**
 * The Batch (ADR 0090, 0220): who may write to it, whether its writes are
 * held as Drafts or published at once, the one lock order (the Edition's
 * content version, then the Batch row), and every way it ends (published,
 * rejected, reviewed, rolled back), each with its Action log row.
 */
export function createBatches(dependencies: BatchDependencies) {
  const { database } = dependencies;
  const { openBatch, write, flag } = createBatchWrites(dependencies);
  const { publishBatch, rejectBatch, withdrawDrafts, editDraft } = createHeldBatches(dependencies);
  const { review, rollback } = createPublishedBatches(dependencies);

  return {
    open: openBatch,
    write,
    flag,
    list: batchList(database),
    records: createBatchRecords(database),
    publish: publishBatch,
    reject: rejectBatch,
    withdrawDrafts,
    editDraft,
    review,
    rollback,
  };
}
