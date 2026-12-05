import { parseRecord, recordFileOf } from '@slovo/content-rules';
import type { Clock } from '@slovo/server-core';
import { and, asc, eq } from 'drizzle-orm';

import type { Database } from '../database/database';
import { actionLog } from '../database/schema';
import { logged, loggedWrite, publishContentVersion, saveRecord, TABLES } from './content-records';
import { adminActor, endBatch, lockedBatch, newBatch, type Tx } from './batches-parts';

/**
 * The ends of a Batch published before ADR 0220 still in the Content queue:
 * reviewed, or rolled back whole (ADR 0090).
 */
export function createPublishedBatches({
  database,
  clock,
}: {
  readonly database: Database;
  readonly clock: Clock;
}) {
  const { db } = database;

  /** Marks a Batch published before ADR 0220 reviewed: it leaves the queue. */
  async function review(email: string, batchId: string, reason: string) {
    return db.transaction(async (tx) => {
      const locked = await lockedBatch(tx, batchId, false);
      if (locked === undefined) return { ok: false } as const;
      const now = clock.now();
      await endBatch(tx, batchId, now);
      await tx.insert(actionLog).values({
        who: adminActor(email),
        at: now,
        what: 'content.batch.review',
        before: null,
        after: null,
        reason,
        editionId: locked.batch.editionId,
        batchId,
      });
      return { ok: true } as const;
    });
  }

  /**
   * Each record the batch wrote, by kind and id, with the batch's first write
   * of it and the record as it was before that write.
   */
  async function writesOf(tx: Tx, batchId: string) {
    const rows = await tx
      .select({ what: actionLog.what, before: actionLog.before, after: actionLog.after })
      .from(actionLog)
      .where(and(eq(actionLog.batchId, batchId), logged.isWrite))
      .orderBy(asc(actionLog.id));
    const first = new Map<string, NonNullable<ReturnType<typeof loggedWrite>>>();
    for (const row of rows) {
      const write = loggedWrite(row);
      if (write === undefined) continue;
      const key = `${write.kind} ${write.id}`;
      if (!first.has(key)) first.set(key, write);
    }
    return [...first.values()];
  }

  /**
   * Rolls an open batch back as one publish of its own batch, reviewed at once:
   * a record it created is retired, one it changed gets its fields from before
   * the batch, and one changed after it is skipped.
   */
  async function rollback(email: string, batchId: string, reason: string) {
    return db.transaction(async (tx) => {
      const locked = await lockedBatch(tx, batchId, false);
      if (locked === undefined) return { ok: false } as const;
      const { contentVersion } = locked;
      const { editionId } = locked.batch;
      const now = clock.now();
      const changedBy = `admin:${email}` as const;
      const own = await newBatch(tx, { editionId, changedBy, createdAt: now, reviewedAt: now });
      const published = contentVersion + 1;
      const retired: string[] = [];
      const restored: string[] = [];
      const skipped: string[] = [];
      for (const write of await writesOf(tx, batchId)) {
        const table = TABLES[write.kind];
        const [current] = await tx
          .select({
            fields: table.fields,
            recordVersion: table.recordVersion,
            batchId: table.batchId,
          })
          .from(table)
          .where(and(eq(table.editionId, editionId), eq(table.id, write.id)));
        if (current === undefined) throw new Error(`no record ${write.id} of the batch`);
        if (current.batchId !== batchId) {
          skipped.push(write.id);
          continue;
        }
        const parsed = parseRecord(
          write.kind,
          recordFileOf(write.kind, write.id),
          write.op === 'create' ? { ...current.fields, retired: true } : write.fieldsBefore(),
        );
        if (!parsed.ok) throw new Error(`the record ${write.id} before the batch does not parse`);
        await saveRecord(
          tx,
          parsed.record,
          {
            editionId,
            recordVersion: current.recordVersion + 1,
            contentVersion: published,
            changedBy,
            changedAt: now,
            batchId: own,
          },
          'restored',
        );
        (write.op === 'create' ? retired : restored).push(write.id);
      }
      const changed = retired.length + restored.length > 0;
      if (changed) {
        await publishContentVersion(tx, editionId, published, now);
      }
      await endBatch(tx, batchId, now);
      await tx.insert(actionLog).values({
        who: adminActor(email),
        at: now,
        what: 'content.batch.rollback',
        before: { batchId },
        after: { retired, restored, skipped },
        reason,
        editionId,
        batchId: own,
      });
      return {
        ok: true,
        contentVersion: changed ? published : contentVersion,
        retired,
        restored,
        skipped,
      } as const;
    });
  }

  return { review, rollback };
}
