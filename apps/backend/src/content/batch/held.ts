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
  draftRevision,
  endBatch,
  heldDrafts,
  createHeldBatchChange,
  whoOf,
  type BatchDependencies,
} from './parts';

/** The most passes a publish tries its refused Drafts in: each reads and checks them all again. */
const MOST_PASSES = 5;

/** A record a call names, at the revision its Draft was read at. */
interface Named {
  readonly kind: RecordKind;
  readonly id: string;
  readonly revision?: string | undefined;
}

/** Drafts that are not as the caller read them; nothing was written. */
export interface DraftsChanged {
  readonly ok: false;
  readonly reason: 'changed';
  readonly records: { readonly kind: RecordKind; readonly id: string }[];
}

const draftsChanged = (drafts: readonly Named[]): DraftsChanged => ({
  ok: false,
  reason: 'changed',
  records: drafts.map(({ kind, id }) => ({ kind, id })),
});

/** An edited Draft's new revision, or why it stays as it was. */
type DraftEdited = { readonly ok: true; readonly revision: string } | WriteRefusal | DraftsChanged;

/** Every text a Draft's fields hold. */
function textsIn(fields: unknown): string[] {
  const texts: string[] = [];
  const left = [fields];
  while (left.length > 0) {
    const value = left.pop();
    if (typeof value === 'string') texts.push(value);
    else if (typeof value === 'object' && value !== null) {
      for (const part of Object.values(value)) left.push(part);
    }
  }
  return texts;
}

/**
 * The Drafts in their order, but each after the live records it names that
 * other Drafts write: a retire that names a Word the Batch creates later comes
 * after it, whatever the Batch's order.
 */
function namedFirst<D extends { readonly id: string; readonly fields: Record<string, unknown> }>(
  drafts: readonly D[],
): D[] {
  const live = new Map(
    drafts.filter(({ fields }) => fields['retired'] !== true).map((draft) => [draft.id, draft]),
  );
  const visit = (draft: D) => ({
    draft,
    named: textsIn(draft.fields).flatMap((text) => live.get(text) ?? []),
  });
  const ordered: D[] = [];
  const met = new Set<D>();
  for (const draft of drafts) {
    if (met.has(draft)) continue;
    met.add(draft);
    const path = [visit(draft)];
    for (let at = path.at(-1); at !== undefined; at = path.at(-1)) {
      const next = at.named.pop();
      if (next === undefined) {
        ordered.push(at.draft);
        path.pop();
      } else if (!met.has(next)) {
        met.add(next);
        path.push(visit(next));
      }
    }
  }
  return ordered;
}

/**
 * The owner's hand on a held Batch in the Content queue (ADR 0220):
 * publishing its ticked Drafts, rejecting it, and editing one of its Drafts.
 */
export function createHeldBatches({ database, clock, editions, writes }: BatchDependencies) {
  const changeHeldBatch = createHeldBatchChange({ database, clock, editions });

  /**
   * Publishes the ticked Drafts of a held Batch, in its order but each after
   * the ones it names, through the ordinary save, as one content version (ADR
   * 0220). A Draft the checks refuse is tried again after the others, in
   * `MOST_PASSES` passes at most, until a pass publishes nothing; one whose
   * record changed since it was written, or still refused, is skipped. The
   * unticked ones return to the Агент, and the Batch ends. When a held Draft
   * ticked is not at the revision it was read at, nothing is written.
   */
  async function publishBatch(
    email: string,
    batchId: string,
    ticked: readonly Named[],
    reason: string,
  ) {
    const chosen = new Map(ticked.map(({ kind, id, revision }) => [`${kind} ${id}`, revision]));
    const result = await changeHeldBatch(batchId, async (change) => {
      const { tx, batch, editionId, now } = change;
      const drafts = await heldDrafts(tx, batchId);
      const changed = drafts.filter(({ kind, id, revision }) => {
        const key = `${kind} ${id}`;
        return chosen.has(key) && chosen.get(key) !== revision;
      });
      if (changed.length > 0) return draftsChanged(changed);
      const agent: Actor = { kind: 'agent', name: batch.changedBy.replace(/^agent:/, '') };
      const publication = await writes.publication(change);
      const outcome = {
        published: [] as string[],
        skipped: [] as string[],
        returned: [] as string[],
      };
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
      const isTicked = (draft: (typeof drafts)[number]) => chosen.has(`${draft.kind} ${draft.id}`);
      outcome.returned.push(...drafts.filter((draft) => !isTicked(draft)).map(({ id }) => id));
      let pending = namedFirst(drafts.filter(isTicked));
      // Drafts can name each other (bug hunt 25.12, finding 3): the refused
      // ones are tried again while a pass publishes.
      for (let pass = 1; pending.length > 0; pass += 1) {
        const refused = [];
        for (const draft of pending) {
          const result = await publish(draft);
          if (result === 'published') outcome.published.push(draft.id);
          else if (result === 'stale') skipped.add(draft);
          else refused.push(draft);
        }
        if (refused.length === pending.length || pass === MOST_PASSES) {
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
   * A Draft no longer at the revision the edit was made from is left as it is.
   */
  async function editDraft(
    email: string,
    batchId: string,
    kind: RecordKind,
    id: string,
    fields: Readonly<Record<string, unknown>>,
    revision: string | undefined,
  ): Promise<DraftEdited> {
    try {
      return await changeHeldBatch(batchId, async (change): Promise<DraftEdited> => {
        const { tx, batch, edition, editionId, contentVersion, now } = change;
        const drafts = await heldDrafts(tx, batchId);
        const draft = drafts.find((found) => found.kind === kind && found.id === id);
        if (draft === undefined) return { ok: false, reason: 'not-found' };
        if (draft.revision !== revision) return draftsChanged([draft]);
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
        const [edited] = await tx
          .update(contentDrafts)
          .set({ fields: checked.fields, changedAt: now })
          .where(draftKey(batchId, kind, id))
          .returning({ revision: draftRevision });
        if (edited === undefined) throw new Error('the Draft was not written');
        await change.log({
          who: adminActor(email),
          what: 'content.draft.edit',
          before: toJson({ batchId, kind, id, fields: draft.fields }),
          after: toJson({ batchId, kind, id, fields: checked.fields }),
          batchId,
        });
        return { ok: true, revision: edited.revision };
      });
    } catch (error) {
      if (error instanceof Refused) return error.refusal;
      throw error;
    }
  }

  return { publishBatch, rejectBatch, withdrawDrafts, editDraft };
}
