import type { RecordKind } from '@slovo/content-rules';
import type { PrefixedRecordKind } from '@slovo/contracts';
import type { Edition } from '@slovo/server-core';

import { actionLog, contentDrafts, type ContentAuthor } from '../database/schema';
import { holdContentVersion } from './content-records';
import {
  Refused,
  staleAt,
  type ContentWrite,
  type StoredRecord,
  type Writer,
  type WriteRefusal,
  type WriteResult,
} from './content-write';
import {
  authorOf,
  draftKey,
  heldDrafts,
  newBatch,
  ownBatch,
  whoOf,
  type BatchDependencies,
  type Held,
  type Tx,
} from './batches-parts';

/**
 * A writer's own Batch: opening it, and each write into it, held as a Draft
 * for an Агент or published at once for an Admin user (ADR 0090, 0220), and
 * a flag on a record.
 */
export function createBatchWrites({ database, clock, editions, writes }: BatchDependencies) {
  const { db } = database;

  /** Opens a Batch for the writer: an Агент's writes wait for the owner (ADR 0220). */
  async function openBatch(
    writer: Writer,
    editionId: string,
    description?: string,
  ): Promise<{ ok: true; batchId: string } | WriteRefusal> {
    if (editions.find(editionId) === undefined) return { ok: false, reason: 'not-found' };
    return db.transaction(async (tx) => {
      if ((await holdContentVersion(tx, editionId)) === undefined) {
        return { ok: false, reason: 'not-imported' } as const;
      }
      const batchId = await newBatch(tx, {
        editionId,
        changedBy: authorOf(writer),
        createdAt: clock.now(),
        held: writer.kind === 'agent',
        description: description ?? null,
      });
      return { ok: true, batchId } as const;
    });
  }

  /**
   * Keeps a checked write as the Batch's Draft of its record (ADR 0220): one
   * per record, a later write replacing it in its place in the Batch's order.
   */
  async function holdDraft(
    tx: Tx,
    {
      edition,
      editionId,
      batchId,
      kind,
      change,
      contentVersion,
      changedBy,
    }: {
      edition: Edition;
      editionId: string;
      batchId: string;
      kind: RecordKind;
      change: ContentWrite;
      contentVersion: number;
      changedBy: ContentAuthor;
    },
  ): Promise<Held> {
    const now = clock.now();
    const drafts = await heldDrafts(tx, batchId);
    const draft =
      change.op === 'create'
        ? undefined
        : drafts.find((found) => found.kind === kind && found.id === change.id);
    let live: StoredRecord | undefined;
    let current: StoredRecord | undefined;
    if (change.op !== 'create') {
      live = await writes.live(tx, editionId, kind, change.id);
      if (draft?.op === 'create') {
        // A record the Batch creates is edited from the version it will publish at.
        if (change.recordVersion !== 1) throw new Refused(staleAt(1));
        current = { id: draft.id, fields: draft.fields, recordVersion: 0 };
      } else {
        if (live === undefined) throw new Refused({ ok: false, reason: 'not-found' });
        if (live.recordVersion !== change.recordVersion)
          throw new Refused(staleAt(live.recordVersion));
        current = draft === undefined ? live : { ...live, fields: draft.fields };
      }
    }
    const recordVersion = (live?.recordVersion ?? 0) + 1;
    const checked = await writes.check(tx, {
      edition,
      editionId,
      kind,
      change,
      current,
      recordVersion,
      contentVersion,
      drafts,
      changedBy,
      batchId,
      now,
    });
    if (draft === undefined) {
      await tx.insert(contentDrafts).values({
        batchId,
        kind,
        id: checked.id,
        position: drafts.length === 0 ? 0 : Math.max(...drafts.map((d) => d.position)) + 1,
        op: change.op,
        fields: checked.fields,
        baseVersion: live?.recordVersion ?? null,
        changedAt: now,
      });
    } else {
      await tx
        .update(contentDrafts)
        .set({
          op: draft.op === 'create' ? 'create' : change.op,
          fields: checked.fields,
          changedAt: now,
        })
        .where(draftKey(batchId, kind, draft.id));
    }
    return { id: checked.id, recordVersion, contentVersion, batchId };
  }

  /**
   * Checks one write into the writer's open Batch by the content rules in one
   * transaction: an Admin user's is published as the next content version
   * with its Action log row, an Агент's is held as a Draft of its Batch (ADR
   * 0220). A refusal writes nothing.
   */
  async function write(
    writer: Writer,
    {
      editionId,
      kind,
      batchId,
      reason,
      change,
    }: {
      editionId: string;
      kind: RecordKind;
      batchId: string;
      reason?: string | undefined;
      change: ContentWrite;
    },
  ): Promise<WriteResult> {
    const edition = editions.find(editionId);
    if (edition === undefined) return { ok: false, reason: 'not-found' };
    try {
      const result = await db.transaction(async (tx) => {
        const batch = await ownBatch(tx, writer, editionId, batchId);
        if (!batch.ok) return batch;
        const { contentVersion } = batch;
        const changedBy = authorOf(writer);
        if (batch.held) {
          const held = await holdDraft(tx, {
            edition,
            editionId,
            batchId,
            kind,
            change,
            contentVersion,
            changedBy,
          });
          return { ok: true, written: { status: 'held', ...held }, keep: undefined } as const;
        }
        let current: StoredRecord | undefined;
        if (change.op !== 'create') {
          current = await writes.live(tx, editionId, kind, change.id);
          if (current === undefined) return { ok: false, reason: 'not-found' } as const;
          if (current.recordVersion !== change.recordVersion) return staleAt(current.recordVersion);
        }
        const now = clock.now();
        const publication = await writes.publication(tx, {
          edition,
          editionId,
          contentVersion,
          now,
        });
        const saved = await publication.save({
          kind,
          change,
          current,
          op: change.op,
          changedBy,
          batchId,
          who: whoOf(writer),
          reason: reason ?? null,
        });
        const published = await publication.end();
        return {
          ok: true,
          written: {
            status: 'published',
            id: saved.id,
            recordVersion: saved.recordVersion,
            contentVersion: published.contentVersion,
            batchId,
            ...(kind === 'word' ? { needsNewRecording: saved.needsNewRecording } : {}),
          },
          keep: published.keep,
        } as const;
      });
      if (!result.ok) return result;
      result.keep?.();
      return { ok: true, written: result.written };
    } catch (error) {
      if (error instanceof Refused) return error.refusal;
      throw error;
    }
  }

  /** Flags a record for the Content queue: an Action log row, no change of the content. */
  async function flag(
    writer: Writer,
    {
      editionId,
      kind,
      id,
      batchId,
      reason,
    }: {
      editionId: string;
      kind: PrefixedRecordKind;
      id: string;
      batchId: string;
      reason: string;
    },
  ): Promise<{ ok: true } | WriteRefusal> {
    if (editions.find(editionId) === undefined) return { ok: false, reason: 'not-found' };
    return db.transaction(async (tx): Promise<{ ok: true } | WriteRefusal> => {
      const batch = await ownBatch(tx, writer, editionId, batchId);
      if (!batch.ok) return batch;
      if ((await writes.live(tx, editionId, kind, id)) === undefined) {
        return { ok: false, reason: 'not-found' };
      }
      await tx.insert(actionLog).values({
        who: whoOf(writer),
        at: clock.now(),
        what: `content.${kind}.flag`,
        before: null,
        after: { id },
        reason,
        editionId,
        batchId,
      });
      return { ok: true };
    });
  }

  return { openBatch, write, flag };
}
