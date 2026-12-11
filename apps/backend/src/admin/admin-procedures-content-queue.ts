import type { AlertSettings } from '@slovo/server-core';

import type { ContentQueue } from '../content/content-queue';
import type { ContentWrites } from '../content/content-writes';
import { actorOf, personOf, readsEveryBatch } from './admission';
import { refusalOf } from './admin-procedures-content';
import { adminImplementer } from './admin-procedures-parts';

/** The Content queue: the held Batches and their Drafts, the flags and the Mistake Reports. */
export function contentQueueProcedures({
  contentWrites,
  contentQueue,
  alertSettings,
}: {
  readonly contentWrites: ContentWrites;
  readonly contentQueue: ContentQueue;
  readonly alertSettings: AlertSettings;
}) {
  const queue = adminImplementer().contentQueue;
  const { batches } = contentWrites;
  return {
    batches: queue.batches.handler(async ({ input }) => {
      // «понад поріг» by the owner's alert limit, as the alert counts it (ADR 0220).
      const { batchRecords } = await alertSettings.thresholds();
      return { batches: await batches.list(input.editionId, batchRecords) };
    }),
    batchRecords: queue.batchRecords.handler(async ({ context, input, errors }) => {
      // An Агент reads its own batches alone; an Admin user and a Batch reader read every batch.
      const { caller } = context;
      const owner =
        caller.kind === 'agent' && !readsEveryBatch(caller)
          ? (`agent:${caller.name}` as const)
          : undefined;
      const records = await batches.records(input.batchId, owner);
      if (records === undefined) throw errors.NOT_FOUND();
      return { records };
    }),
    review: queue.review.handler(async ({ context, input, errors }) => {
      const { email } = personOf(context.caller);
      const reviewed = await batches.review(email, input.batchId, input.reason);
      if (!reviewed.ok) throw errors.NOT_FOUND();
      return { reviewed: true as const };
    }),
    rollback: queue.rollback.handler(async ({ context, input, errors }) => {
      const { email } = personOf(context.caller);
      const rolledBack = await batches.rollback(email, input.batchId, input.reason);
      if (!rolledBack.ok) throw errors.NOT_FOUND();
      const { ok: _ok, ...answer } = rolledBack;
      return answer;
    }),
    publishBatch: queue.publishBatch.handler(async ({ context, input, errors }) => {
      const { email } = personOf(context.caller);
      const published = await batches.publish(email, input.batchId, input.records, input.reason);
      if (!published.ok) throw errors.NOT_FOUND();
      const { ok: _ok, ...answer } = published;
      return answer;
    }),
    rejectBatch: queue.rejectBatch.handler(async ({ context, input, errors }) => {
      const { email } = personOf(context.caller);
      const rejected = await batches.reject(email, input.batchId, input.reason);
      if (!rejected.ok) throw errors.NOT_FOUND();
      return { returned: rejected.returned };
    }),
    withdrawDrafts: queue.withdrawDrafts.handler(async ({ context, input, errors }) => {
      const withdrawn = await batches.withdrawDrafts(
        actorOf(context.caller),
        input.batchId,
        input.records,
        input.reason,
      );
      if (!withdrawn.ok) throw errors.NOT_FOUND();
      const { ok: _ok, ...answer } = withdrawn;
      return answer;
    }),
    editDraft: queue.editDraft.handler(async ({ context, input, errors }) => {
      // Only the owner edits a Draft (ADR 0220): personOf refuses an Агент token.
      const { email } = personOf(context.caller);
      const edited = await batches.editDraft(
        email,
        input.batchId,
        input.kind,
        input.id,
        input.fields,
      );
      if (edited.ok) return { id: input.id };
      if (edited.reason === 'refused')
        throw refusalOf(edited, { ...errors, NOT_IMPORTED: errors.NOT_FOUND });
      throw errors.NOT_FOUND();
    }),
    flags: queue.flags.handler(async ({ input }) => {
      return { flags: await contentQueue.flags(input.editionId) };
    }),
    resolveFlag: queue.resolveFlag.handler(async ({ context, input, errors }) => {
      const { email } = personOf(context.caller);
      const resolved = await contentQueue.resolveFlag(
        email,
        input.id,
        input.decision,
        input.reason,
      );
      if (!resolved.ok) throw errors.NOT_FOUND();
      return { resolved: true as const };
    }),
    reports: queue.reports.handler(async ({ input }) => {
      return { reports: await contentQueue.reports(input.editionId) };
    }),
    resolveReport: queue.resolveReport.handler(async ({ context, input, errors }) => {
      const { email } = personOf(context.caller);
      const resolved = await contentQueue.resolveReport(email, input.id, input.reason);
      if (!resolved.ok) throw errors.NOT_FOUND();
      return { resolved: true as const };
    }),
  };
}
