import type { RecordKind } from '@slovo/content-rules';
import type { Actor } from '@slovo/server-core';

import { contentDrafts } from '../../database/schema';
import { toJson } from '../content-records';
import { Refused, type WriteRefusal, type Writer } from '../content-write';
import {
  adminActor,
  authorOf,
  draftChange,
  draftKey,
  endBatch,
  heldDrafts,
  createHeldBatchChange,
  whoOf,
  type BatchDependencies,
} from './parts';

/**
 * The owner's hand on a held Batch in the Content queue (ADR 0220):
 * publishing its ticked Drafts, rejecting it, and editing one of its Drafts.
 */
export function createHeldBatches({ database, clock, editions, writes }: BatchDependencies) {
  const changeHeldBatch = createHeldBatchChange({ database, clock, editions });

  /**
   * Publishes the ticked Drafts of a held Batch, in its order, each through
   * the ordinary save, as one content version (ADR 0220). A Draft the checks
   * refuse is tried again after the others, in order, until a pass publishes
   * nothing; one whose record changed since it was written, or still refused,
   * is skipped. The unticked ones return to the Агент, and the Batch ends.
   */
  async function publishBatch(
    email: string,
    batchId: string,
    ticked: readonly { readonly kind: RecordKind; readonly id: string }[],
    reason: string,
  ) {
    const chosen = new Set(ticked.map(({ kind, id }) => `${kind} ${id}`));
    const result = await changeHeldBatch(batchId, async (change) => {
      const { tx, batch, editionId, now } = change;
      const agent: Actor = { kind: 'agent', name: batch.changedBy.replace(/^agent:/, '') };
      const publication = await writes.publication(change);
      const outcome = {
        published: [] as string[],
        skipped: [] as string[],
        returned: [] as string[],
      };
      const drafts = await heldDrafts(tx, batchId);
      /** Publishes the Draft, or says why not: `stale` stays so, `refused` may pass later. */
      const publish = async (draft: (typeof drafts)[number]) => {
        const { kind, id } = draft;
        try {
          const live = await writes.live(tx, editionId, kind, id);
          const stale =
            draft.op === 'create' ? live !== undefined : live?.recordVersion !== draft.baseVersion;
          if (stale) return 'stale';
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
          return 'published';
        } catch (error) {
          if (!(error instanceof Refused)) throw error;
          return 'refused';
        }
      };
      const skipped = new Set<(typeof drafts)[number]>();
      let pending = drafts.filter((draft) => {
        const ticked = chosen.has(`${draft.kind} ${draft.id}`);
        if (!ticked) outcome.returned.push(draft.id);
        return ticked;
      });
      // A Draft can name a record a later Draft creates (bug hunt 25.12,
      // finding 3): the refused ones are tried again while a pass publishes.
      while (pending.length > 0) {
        const refused = [];
        for (const draft of pending) {
          const result = await publish(draft);
          if (result === 'published') outcome.published.push(draft.id);
          else if (result === 'stale') skipped.add(draft);
          else refused.push(draft);
        }
        if (refused.length === pending.length) {
          for (const draft of refused) skipped.add(draft);
          break;
        }
        pending = refused;
      }
      outcome.skipped.push(...drafts.filter((draft) => skipped.has(draft)).map(({ id }) => id));
      const published = publication.end();
      await endBatch(tx, batchId, now, outcome);
      await change.log({
        who: adminActor(email),
        what: 'content.batch.publish',
        before: { batchId },
        after: outcome,
        reason,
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
    return changeHeldBatch(batchId, async ({ tx, now, log }) => {
      const returned = (await heldDrafts(tx, batchId)).map(({ id }) => id);
      await endBatch(tx, batchId, now, { published: [], skipped: [], returned });
      await log({
        who: adminActor(email),
        what: 'content.batch.reject',
        before: { batchId },
        after: { returned },
        reason,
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
    return changeHeldBatch(batchId, async ({ tx, batch, now, log }) => {
      if (writer.kind === 'agent' && batch.changedBy !== authorOf(writer)) {
        return { ok: false } as const;
      }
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
      await log({
        who: whoOf(writer),
        what: 'content.draft.withdraw',
        before: { batchId },
        after: { returned, closed },
        reason,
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
      return await changeHeldBatch(
        batchId,
        async (change): Promise<{ ok: true } | WriteRefusal> => {
          const { tx, batch, edition, editionId, contentVersion, now } = change;
          const drafts = await heldDrafts(tx, batchId);
          const draft = drafts.find((found) => found.kind === kind && found.id === id);
          if (draft === undefined) return { ok: false, reason: 'not-found' };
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
          await change.log({
            who: adminActor(email),
            what: 'content.draft.edit',
            before: toJson({ batchId, kind, id, fields: draft.fields }),
            after: toJson({ batchId, kind, id, fields: checked.fields }),
            batchId,
          });
          return { ok: true };
        },
      );
    } catch (error) {
      if (error instanceof Refused) return error.refusal;
      throw error;
    }
  }

  return { publishBatch, rejectBatch, withdrawDrafts, editDraft };
}
