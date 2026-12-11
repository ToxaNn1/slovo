import type { RecordKind } from '@slovo/content-rules';
import type { Actor } from '@slovo/server-core';

import { actionLog, contentDrafts } from '../database/schema';
import { toJson } from './content-records';
import { Refused, staleAt, type WriteRefusal, type Writer } from './content-write';
import {
  adminActor,
  authorOf,
  draftChange,
  draftKey,
  endBatch,
  heldDrafts,
  lockedBatch,
  whoOf,
  type BatchDependencies,
} from './batches-parts';

/**
 * The owner's hand on a held Batch in the Content queue (ADR 0220):
 * publishing its ticked Drafts, rejecting it, and editing one of its Drafts.
 */
export function createHeldBatches({ database, clock, editions, writes }: BatchDependencies) {
  const { db } = database;

  /**
   * Publishes the ticked Drafts of a held Batch, in its order, each through
   * the ordinary save, as one content version (ADR 0220). A Draft whose
   * record changed since it was written, or which the checks now refuse, is
   * skipped; the unticked ones return to the Агент, and the Batch ends.
   */
  async function publishBatch(
    email: string,
    batchId: string,
    ticked: readonly { readonly kind: RecordKind; readonly id: string }[],
    reason: string,
  ) {
    const chosen = new Set(ticked.map(({ kind, id }) => `${kind} ${id}`));
    const result = await db.transaction(async (tx) => {
      const locked = await lockedBatch(tx, batchId, true);
      const edition = editions.find(locked?.batch.editionId ?? '');
      if (locked === undefined || edition === undefined) return { ok: false } as const;
      const { batch, contentVersion } = locked;
      const { editionId } = batch;
      const now = clock.now();
      const agent: Actor = { kind: 'agent', name: batch.changedBy.replace(/^agent:/, '') };
      const publication = await writes.publication(tx, { edition, editionId, contentVersion, now });
      const outcome = {
        published: [] as string[],
        skipped: [] as string[],
        returned: [] as string[],
      };
      for (const draft of await heldDrafts(tx, batchId)) {
        const { kind, id } = draft;
        if (!chosen.has(`${kind} ${id}`)) {
          outcome.returned.push(id);
          continue;
        }
        try {
          const live = await writes.live(tx, editionId, kind, id);
          const stale =
            draft.op === 'create' ? live !== undefined : live?.recordVersion !== draft.baseVersion;
          if (stale) throw new Refused(staleAt(live?.recordVersion ?? 0));
          await publication.save({
            kind,
            change: draftChange(draft),
            current: live,
            id,
            op: draft.op,
            changedBy: batch.changedBy,
            batchId,
            who: agent,
            reason,
          });
          outcome.published.push(id);
        } catch (error) {
          if (!(error instanceof Refused)) throw error;
          outcome.skipped.push(id);
        }
      }
      const published = await publication.end();
      await endBatch(tx, batchId, now, outcome);
      await tx.insert(actionLog).values({
        who: adminActor(email),
        at: now,
        what: 'content.batch.publish',
        before: { batchId },
        after: outcome,
        reason,
        editionId,
        batchId,
      });
      return {
        ok: true,
        keep: published.keep,
        answer: { ok: true, contentVersion: published.contentVersion, ...outcome } as const,
      } as const;
    });
    if (!result.ok) return result;
    result.keep();
    return result.answer;
  }

  /** Returns every Draft of a held Batch to the Агент and ends it. */
  async function rejectBatch(email: string, batchId: string, reason: string) {
    return db.transaction(async (tx) => {
      const locked = await lockedBatch(tx, batchId, true);
      if (locked === undefined || editions.find(locked.batch.editionId) === undefined) {
        return { ok: false } as const;
      }
      const now = clock.now();
      const returned = (await heldDrafts(tx, batchId)).map(({ id }) => id);
      await endBatch(tx, batchId, now, { published: [], skipped: [], returned });
      await tx.insert(actionLog).values({
        who: adminActor(email),
        at: now,
        what: 'content.batch.reject',
        before: { batchId },
        after: { returned },
        reason,
        editionId: locked.batch.editionId,
        batchId,
      });
      return { ok: true, returned } as const;
    });
  }

  /**
   * Returns the named Drafts of a held Batch, still held, before it is
   * published: the Агент from its own Batch, an Admin user from any. The
   * Batch closes once it holds no Draft.
   */
  async function withdrawDrafts(
    writer: Writer,
    batchId: string,
    named: readonly { readonly kind: RecordKind; readonly id: string }[],
    reason: string,
  ) {
    const chosen = new Set(named.map(({ kind, id }) => `${kind} ${id}`));
    return db.transaction(async (tx) => {
      const locked = await lockedBatch(tx, batchId, true);
      if (
        locked === undefined ||
        editions.find(locked.batch.editionId) === undefined ||
        (writer.kind === 'agent' && locked.batch.changedBy !== authorOf(writer))
      ) {
        return { ok: false } as const;
      }
      const now = clock.now();
      const held = await heldDrafts(tx, batchId);
      const withdrawn = held.filter(({ kind, id }) => chosen.has(`${kind} ${id}`));
      for (const { kind, id } of withdrawn) {
        await tx
          .update(contentDrafts)
          .set({ outcome: 'returned' })
          .where(draftKey(batchId, kind, id));
      }
      const returned = withdrawn.map(({ id }) => id);
      const closed = withdrawn.length === held.length;
      if (closed) await endBatch(tx, batchId, now);
      await tx.insert(actionLog).values({
        who: whoOf(writer),
        at: now,
        what: 'content.draft.withdraw',
        before: { batchId },
        after: { returned, closed },
        reason,
        editionId: locked.batch.editionId,
        batchId,
      });
      return { ok: true, returned, closed } as const;
    });
  }

  /**
   * Replaces the fields of a held Batch's Draft, checked as a write against
   * the live content with the Batch's other Drafts; it stays unpublished.
   */
  async function editDraft(
    email: string,
    batchId: string,
    kind: RecordKind,
    id: string,
    fields: Readonly<Record<string, unknown>>,
  ): Promise<{ ok: true } | WriteRefusal> {
    try {
      return await db.transaction(async (tx): Promise<{ ok: true } | WriteRefusal> => {
        const locked = await lockedBatch(tx, batchId, true);
        const edition = editions.find(locked?.batch.editionId ?? '');
        if (locked === undefined || edition === undefined)
          return { ok: false, reason: 'not-found' };
        const { batch, contentVersion } = locked;
        const { editionId } = batch;
        const drafts = await heldDrafts(tx, batchId);
        const draft = drafts.find((found) => found.kind === kind && found.id === id);
        if (draft === undefined) return { ok: false, reason: 'not-found' };
        const now = clock.now();
        const live = await writes.live(tx, editionId, kind, id);
        const checked = await writes.check(tx, {
          edition,
          editionId,
          kind,
          change: draftChange({ ...draft, fields: { ...fields } }),
          current: live,
          id,
          recordVersion: (live?.recordVersion ?? 0) + 1,
          contentVersion,
          drafts: drafts.filter((other) => other !== draft),
          changedBy: batch.changedBy,
          batchId,
          now,
        });
        await tx
          .update(contentDrafts)
          .set({ fields: checked.fields, changedAt: now })
          .where(draftKey(batchId, kind, id));
        await tx.insert(actionLog).values({
          who: adminActor(email),
          at: now,
          what: 'content.draft.edit',
          before: toJson({ batchId, kind, id, fields: draft.fields }),
          after: toJson({ batchId, kind, id, fields: checked.fields }),
          reason: null,
          editionId,
          batchId,
        });
        return { ok: true };
      });
    } catch (error) {
      if (error instanceof Refused) return error.refusal;
      throw error;
    }
  }

  return { publishBatch, rejectBatch, withdrawDrafts, editDraft };
}
