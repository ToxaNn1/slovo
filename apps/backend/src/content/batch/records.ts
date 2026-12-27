import type { RecordKind } from '@slovo/content-rules';
import { and, asc, eq, getTableColumns, inArray, isNull } from 'drizzle-orm';

import type { Database } from '../../database/database';
import {
  actionLog,
  contentBatches,
  contentDrafts,
  type ContentAuthor,
} from '../../database/schema';
import { logged, loggedWrite, TABLES, type WriteOp } from '../content-records';
import { labelOf, lineOf } from '../content-write';
import { READ_ONLY } from '../content-writes-records';
import { batchRevision, draftRevision, type Tx } from './parts';

type LoggedFields = Readonly<Record<string, unknown>>;

/** The kinds the Drafts are of, each once. */
export function kindsOf(drafts: readonly { readonly kind: RecordKind }[]) {
  return [...new Set(drafts.map(({ kind }) => kind))];
}

/** The records a Batch wrote, as the Content queue's Batch window reads them. */
export function createBatchRecords({ db }: Database) {
  /** What the batch did to a record: by its first write's op and its fields after the batch. */
  const changeOf = (created: boolean, last: WriteOp, fields: LoggedFields) =>
    created
      ? ('added' as const)
      : last === 'retire' || fields['retired'] === true
        ? ('retired' as const)
        : ('changed' as const);

  /**
   * A held batch's Drafts in its order, kept once it closes, each beside its
   * record's live fields; none for a record the batch creates. The Batch's
   * revision and the Drafts' own are of one view of the database.
   */
  async function draftRecords(tx: Tx, editionId: string, batchId: string) {
    const [held] = await tx
      .select({ revision: batchRevision })
      .from(contentDrafts)
      .where(and(eq(contentDrafts.batchId, batchId), isNull(contentDrafts.outcome)));
    const drafts = await tx
      .select({ ...getTableColumns(contentDrafts), revision: draftRevision })
      .from(contentDrafts)
      .where(eq(contentDrafts.batchId, batchId))
      .orderBy(asc(contentDrafts.position));
    const live = new Map<string, LoggedFields>();
    for (const kind of kindsOf(drafts)) {
      const table = TABLES[kind];
      const ids = drafts.filter((draft) => draft.kind === kind).map(({ id }) => id);
      const rows = await tx
        .select({ id: table.id, fields: table.fields })
        .from(table)
        .where(and(eq(table.editionId, editionId), inArray(table.id, ids)));
      for (const row of rows) live.set(`${kind} ${row.id}`, { ...row.fields });
    }
    const records = drafts.map((draft) => {
      const created = draft.op === 'create';
      return {
        kind: draft.kind,
        id: draft.id,
        label: labelOf(draft.kind, draft.fields),
        line: lineOf(draft.kind, draft.fields),
        fields: draft.fields,
        outcome: draft.outcome ?? ('held' as const),
        change: changeOf(created, draft.op, draft.fields),
        before: created ? null : (live.get(`${draft.kind} ${draft.id}`) ?? null),
        ...(draft.outcome === null ? { revision: draft.revision } : {}),
      };
    });
    return { records, ...(held === undefined ? {} : { revision: held.revision }) };
  }

  /**
   * The records a batch wrote, in the order it first wrote them: a held
   * batch's Drafts, else from its Action log rows, added when its first write
   * created the record, retired when its last write left it retired, else
   * changed, beside its fields before the batch. The label and line are the
   * record's after the batch's last write of it. With an `owner`, only a batch
   * that owner wrote: an Агент reads its own batches alone.
   */
  async function batchRecords(batchId: string, owner?: ContentAuthor) {
    const [batch] = await db
      .select({
        id: contentBatches.id,
        editionId: contentBatches.editionId,
        held: contentBatches.held,
        changedBy: contentBatches.changedBy,
      })
      .from(contentBatches)
      .where(eq(contentBatches.id, batchId));
    if (batch === undefined) return undefined;
    if (owner !== undefined && batch.changedBy !== owner) return undefined;
    if (batch.held) {
      return db.transaction((tx) => draftRecords(tx, batch.editionId, batchId), READ_ONLY);
    }
    const rows = await db
      .select({ what: actionLog.what, before: actionLog.before, after: actionLog.after })
      .from(actionLog)
      .where(and(eq(actionLog.batchId, batchId), logged.isWrite))
      .orderBy(asc(actionLog.id));
    const records = new Map<
      string,
      {
        kind: RecordKind;
        id: string;
        created: boolean;
        last: WriteOp;
        fields: LoggedFields;
        before: LoggedFields | undefined;
      }
    >();
    for (const row of rows) {
      const write = loggedWrite(row);
      if (write === undefined) continue;
      const key = `${write.kind} ${write.id}`;
      const known = records.get(key);
      records.set(key, {
        kind: write.kind,
        id: write.id,
        created: known === undefined ? write.op === 'create' : known.created,
        last: write.op,
        fields: write.fields,
        before: known === undefined ? write.fieldsBefore() : known.before,
      });
    }
    const written = [...records.values()].map(({ kind, id, created, last, fields, before }) => ({
      kind,
      id,
      label: labelOf(kind, fields),
      line: lineOf(kind, fields),
      fields: { ...fields },
      outcome: 'published' as const,
      change: changeOf(created, last, fields),
      before: created || before === undefined ? null : { ...before },
    }));
    return { records: written };
  }

  return batchRecords;
}
