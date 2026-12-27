import type { Illustrations } from '../content/illustrations';
import type { WriteRefusal } from '../content/content-write';
import type { ContentWrites } from '../content/content-writes';
import { actorOf, personOf } from './admission';
import { adminImplementer } from './admin-procedures-parts';

/** The refusal the contract lists for what the content store refused. */
export function refusalOf(
  refusal: WriteRefusal,
  errors: {
    NOT_FOUND: () => Error;
    NOT_IMPORTED: () => Error;
    REFUSED?: (options: {
      data: { refusals: { rule: string; message: string; entryId?: string; field?: string }[] };
    }) => Error;
    STALE?: (options: { data: { currentVersion: number } }) => Error;
  },
): Error {
  switch (refusal.reason) {
    case 'not-found':
      return errors.NOT_FOUND();
    case 'not-imported':
      return errors.NOT_IMPORTED();
    case 'refused': {
      const refusals = refusal.refusals.map(({ rule, entryId, field, message }) => ({
        rule,
        message,
        ...(entryId === undefined ? {} : { entryId }),
        ...(field === undefined ? {} : { field }),
      }));
      if (errors.REFUSED === undefined)
        throw new Error('no refusal by a rule is declared for this call');
      return errors.REFUSED({ data: { refusals } });
    }
    case 'limit':
      if (errors.REFUSED === undefined) throw new Error('no limit is declared for this call');
      return errors.REFUSED({ data: { refusals: [{ rule: 'limit', message: refusal.message }] } });
    case 'stale':
      if (errors.STALE === undefined) throw new Error('a flag is never stale');
      return errors.STALE({ data: { currentVersion: refusal.currentVersion } });
  }
}

/** Контент: the writes of an Edition's records in Batches, their reads, checks and illustrations. */
export function contentProcedures({
  contentWrites,
  illustrations,
}: {
  readonly contentWrites: ContentWrites;
  readonly illustrations: Illustrations;
}) {
  const content = adminImplementer().content;
  const { batches } = contentWrites;
  return {
    openBatch: content.openBatch.handler(async ({ context, input, errors }) => {
      const writer = actorOf(context.caller);
      const opened = await batches.open(writer, input.editionId, input.description);
      if (!opened.ok) throw refusalOf(opened, errors);
      return { batchId: opened.batchId };
    }),
    create: content.create.handler(async ({ context, input, errors }) => {
      const writer = actorOf(context.caller);
      const { fields, ...write } = input;
      const written = await batches.write(writer, {
        ...write,
        change: { op: 'create', fields },
      });
      if (!written.ok) throw refusalOf(written, errors);
      return written.written;
    }),
    edit: content.edit.handler(async ({ context, input, errors }) => {
      const writer = actorOf(context.caller);
      const { id, recordVersion, fields, ...write } = input;
      const written = await batches.write(writer, {
        ...write,
        change: { op: 'edit', id, recordVersion, fields },
      });
      if (!written.ok) throw refusalOf(written, errors);
      return written.written;
    }),
    retire: content.retire.handler(async ({ context, input, errors }) => {
      const writer = actorOf(context.caller);
      const { id, recordVersion, replacedBy, ...write } = input;
      const written = await batches.write(writer, {
        ...write,
        change: { op: 'retire', id, recordVersion, replacedBy },
      });
      if (!written.ok) throw refusalOf(written, errors);
      return written.written;
    }),
    flag: content.flag.handler(async ({ context, input, errors }) => {
      const writer = actorOf(context.caller);
      const flagged = await batches.flag(writer, input);
      if (!flagged.ok) throw refusalOf(flagged, errors);
      return { id: input.id, batchId: input.batchId };
    }),
    report: content.report.handler(async ({ input, errors }) => {
      const reported = await contentWrites.report(input.editionId);
      if (!reported.ok) throw refusalOf(reported, errors);
      const { ok: _ok, ...report } = reported;
      return report;
    }),
    uploadIllustration: content.uploadIllustration.handler(async ({ context, input, errors }) => {
      const uploaded = await illustrations.upload(
        input.editionId,
        input.id,
        Buffer.from(input.png, 'base64'),
        actorOf(context.caller),
      );
      if (!uploaded.ok) throw refusalOf(uploaded, errors);
      const { ok: _ok, ...answer } = uploaded;
      return answer;
    }),
    record: content.record.handler(async ({ input, errors }) => {
      const found = await contentWrites.record(input.editionId, input.kind, input.id);
      if (!found.ok) throw refusalOf(found, errors);
      const { ok: _ok, ...record } = found;
      if (input.kind !== 'word') return record;
      const illustration = await illustrations.live(input.editionId, input.id);
      return illustration === undefined ? record : { ...record, illustration };
    }),
    records: content.records.handler(async ({ input, errors }) => {
      const { editionId, kind, ...filters } = input;
      const listed = await contentWrites.list(editionId, kind, filters);
      if (!listed.ok) throw refusalOf(listed, errors);
      return { records: listed.records, total: listed.total };
    }),
    unchecked: content.unchecked.handler(async ({ input, errors }) => {
      const found = await contentWrites.unchecked(input.editionId, input.kind, input.skip);
      if (!found.ok) throw refusalOf(found, errors);
      const { ok: _ok, ...answer } = found;
      return answer;
    }),
    check: content.check.handler(async ({ context, input, errors }) => {
      // Only a person checks a record; an Агент's eye is not a check.
      const writer = personOf(context.caller);
      const checked = await contentWrites.check(writer.email, input);
      if (!checked.ok) throw refusalOf(checked, errors);
      return checked.checked;
    }),
    checkAll: content.checkAll.handler(async ({ context, input, errors }) => {
      // Only a person checks a record; an Агент's eye is not a check.
      const writer = personOf(context.caller);
      const checked = await contentWrites.checkAll(writer.email, input);
      if (checked.ok) return { checked: checked.checked };
      if (checked.reason === 'changed') throw errors.CHANGED({ data: { total: checked.total } });
      throw refusalOf(checked, errors);
    }),
    addOtherVoices: content.addOtherVoices.handler(async ({ context, input, errors }) => {
      // Only an Admin user asks for the other voices; an Агент is refused (ADR 0195).
      const writer = personOf(context.caller);
      const added = await contentWrites.addOtherVoices(writer.email, input);
      if (added.ok) return { id: added.id };
      if (added.reason === 'not-live' || added.reason === 'listed') {
        throw errors.NOT_ADDABLE({ data: { reason: added.reason } });
      }
      throw refusalOf(added, errors);
    }),
  };
}
