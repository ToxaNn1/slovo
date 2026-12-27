import { ALERT_THRESHOLD_DEFAULTS } from '@slovo/server-core';
import { and, asc, eq, getTableColumns, isNull, sql } from 'drizzle-orm';

import type { Database } from '../../database/database';
import { contentBatches, contentDrafts } from '../../database/schema';
import { batchRevision, queued, type BatchDependencies } from './parts';
import { createHeldBatches } from './held';
import { createBatchRecords } from './records';
import { createBatchWrites } from './writes';

// The Batch module: this file is its only interface; its other files are its own.
export {
  newBatch,
  type BatchState,
  type Draft,
  type Held,
  type Publication,
  type RecordWrites,
} from './parts';

/**
 * The held Batches of the Content queue, oldest first, with their counts:
 * the one read of the queue that needs no write path, for the alert's cron.
 */
export function batchList({ db }: Database) {
  /**
   * The open batches, oldest first, with the records each added and changed,
   * counted from its Drafts (ADR 0220). One whose records exceed `limit` is
   * over the alert limit.
   */
  async function batches(editionId?: string, limit = ALERT_THRESHOLD_DEFAULTS.batchRecords) {
    const open = await db
      .select({
        ...getTableColumns(contentBatches),
        records: sql<number>`count(${contentDrafts.id})::int`,
        added: sql<number>`(count(*) filter (where ${contentDrafts.op} = 'create'))::int`,
        revision: batchRevision,
      })
      .from(contentBatches)
      .leftJoin(
        contentDrafts,
        and(eq(contentDrafts.batchId, contentBatches.id), isNull(contentDrafts.outcome)),
      )
      .where(
        editionId === undefined ? queued : and(queued, eq(contentBatches.editionId, editionId)),
      )
      .groupBy(contentBatches.id)
      .orderBy(asc(contentBatches.createdAt));
    return open.map(({ records, added, revision, ...batch }) => {
      return {
        id: batch.id,
        editionId: batch.editionId,
        author: batch.changedBy.replace(/^agent:/, ''),
        createdAt: batch.createdAt.toISOString(),
        description: batch.description,
        added,
        changed: records - added,
        overLimit: records > limit,
        revision,
      };
    });
  }
  return batches;
}

/**
 * The Batch (ADR 0090, 0220): who may write to it, whether its writes are
 * held as Drafts or published at once, the one lock order (the Edition's
 * content version, then the Batch row), and every way it ends (published or
 * rejected), each with its Action log row.
 */
export function createBatches(dependencies: BatchDependencies) {
  const { database } = dependencies;
  const { openBatch, write, flag } = createBatchWrites(dependencies);
  const { publishBatch, rejectBatch, withdrawDrafts, editDraft } = createHeldBatches(dependencies);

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
  };
}
