import {
  parseRecord,
  recordFileOf,
  recordIdOf,
  type AuthoredRecord,
  type RecordKind,
} from '@slovo/content-rules';
import { and, eq } from 'drizzle-orm';
import type { AnyPgColumn } from 'drizzle-orm/pg-core';

import type { Database } from '../database/database';
import {
  contentCorrections,
  contentCrosswordDays,
  contentCuratedCollections,
  contentDrafts,
  contentIdioms,
  contentSynonymRows,
  contentTips,
  contentVersions,
  contentWords,
} from '../database/schema';

/** A transaction of the content database. */
export type Tx = Parameters<Parameters<Database['db']['transaction']>[0]>[0];

/** A read sees one content version throughout and takes no lock. */
export const READ_ONLY = { isolationLevel: 'repeatable read', accessMode: 'read only' } as const;

/** A reader of each kind of the Edition's records; with an id, of only the record of that id. */
export function readersOf(tx: Tx, editionId: string, id?: string) {
  const of = (table: { editionId: AnyPgColumn; id: AnyPgColumn }) =>
    id === undefined
      ? eq(table.editionId, editionId)
      : and(eq(table.editionId, editionId), eq(table.id, id));
  return {
    word: () =>
      tx
        .select({
          id: contentWords.id,
          fields: contentWords.fields,
          recordVersion: contentWords.recordVersion,
          needsNewRecording: contentWords.needsNewRecording,
        })
        .from(contentWords)
        .where(of(contentWords)),
    correction: () =>
      tx
        .select({
          id: contentCorrections.id,
          fields: contentCorrections.fields,
          recordVersion: contentCorrections.recordVersion,
        })
        .from(contentCorrections)
        .where(of(contentCorrections)),
    idiom: () =>
      tx
        .select({
          id: contentIdioms.id,
          fields: contentIdioms.fields,
          recordVersion: contentIdioms.recordVersion,
        })
        .from(contentIdioms)
        .where(of(contentIdioms)),
    synonymRow: () =>
      tx
        .select({
          id: contentSynonymRows.id,
          fields: contentSynonymRows.fields,
          recordVersion: contentSynonymRows.recordVersion,
        })
        .from(contentSynonymRows)
        .where(of(contentSynonymRows)),
    tip: () =>
      tx
        .select({
          id: contentTips.id,
          fields: contentTips.fields,
          recordVersion: contentTips.recordVersion,
        })
        .from(contentTips)
        .where(of(contentTips)),
    curatedCollection: () =>
      tx
        .select({
          id: contentCuratedCollections.id,
          fields: contentCuratedCollections.fields,
          recordVersion: contentCuratedCollections.recordVersion,
        })
        .from(contentCuratedCollections)
        .where(of(contentCuratedCollections)),
    crosswordDay: () =>
      tx
        .select({
          id: contentCrosswordDays.id,
          fields: contentCrosswordDays.fields,
          recordVersion: contentCrosswordDays.recordVersion,
        })
        .from(contentCrosswordDays)
        .where(of(contentCrosswordDays)),
  };
}

/** Every record of the Edition, by kind; with an id, only the record of that id. */
async function recordsOf(tx: Tx, editionId: string, id?: string) {
  const read = readersOf(tx, editionId, id);
  return {
    word: await read.word(),
    correction: await read.correction(),
    idiom: await read.idiom(),
    synonymRow: await read.synonymRow(),
    tip: await read.tip(),
    curatedCollection: await read.curatedCollection(),
    crosswordDay: await read.crosswordDay(),
  };
}

/** The rows of every record, without what changes with no new content version (a Word's «needs new recording»). */
const keptOf = (read: Awaited<ReturnType<typeof recordsOf>>) => ({
  ...read,
  word: read.word.map(({ id, fields, recordVersion }) => ({ id, fields, recordVersion })),
});

/** Every record of the Edition at one content version, by kind. */
export type Kept = ReturnType<typeof keptOf>;

/**
 * The Edition's records at each content version last seen: every change of
 * a record raises the content version, so the records of one version are
 * read once and kept, not read again by every write and report.
 */
export function createKeptRecords() {
  const kept = new Map<string, { readonly contentVersion: number; readonly records: Kept }>();
  return {
    /** Every record of the Edition at the content version the caller holds or reads at. */
    async recordsAt(tx: Tx, editionId: string, contentVersion: number): Promise<Kept> {
      const found = kept.get(editionId);
      if (found?.contentVersion === contentVersion) return found.records;
      const records = keptOf(await recordsOf(tx, editionId));
      kept.set(editionId, { contentVersion, records });
      return records;
    },
    /** Keeps the records of a content version published. */
    keep(editionId: string, contentVersion: number, records: Kept) {
      kept.set(editionId, { contentVersion, records });
    },
  };
}

/** The Edition's records at each content version last seen. */
export type KeptRecords = ReturnType<typeof createKeptRecords>;

/** The records with the saved one in place of the row of its id, or added. */
export function withSaved(records: Kept, record: AuthoredRecord, recordVersion: number): Kept {
  const id = recordIdOf(record);
  const put = <F>(rows: readonly { id: string; fields: F; recordVersion: number }[], fields: F) => [
    ...rows.filter((row) => row.id !== id),
    { id, fields, recordVersion },
  ];
  switch (record.kind) {
    case 'word':
      return { ...records, word: put(records.word, record.entry) };
    case 'correction':
      return { ...records, correction: put(records.correction, record.entry) };
    case 'idiom':
      return { ...records, idiom: put(records.idiom, record.entry) };
    case 'synonymRow':
      return { ...records, synonymRow: put(records.synonymRow, record.entry) };
    case 'tip':
      return { ...records, tip: put(records.tip, record.entry) };
    case 'curatedCollection':
      return { ...records, curatedCollection: put(records.curatedCollection, record.entry) };
    case 'crosswordDay':
      return { ...records, crosswordDay: put(records.crosswordDay, record.entry) };
  }
}

/** The records with the Drafts applied, each parsed as it was when checked. */
export function withDrafts(
  records: Kept,
  drafts: readonly (typeof contentDrafts.$inferSelect)[],
  except?: { readonly kind: RecordKind; readonly id: string },
): Kept {
  let applied = records;
  for (const draft of drafts) {
    if (draft.kind === except?.kind && draft.id === except.id) continue;
    const parsed = parseRecord(draft.kind, recordFileOf(draft.kind, draft.id), draft.fields);
    if (!parsed.ok) throw new Error(`the Draft ${draft.id} does not parse`);
    applied = withSaved(applied, parsed.record, (draft.baseVersion ?? 0) + 1);
  }
  return applied;
}

/** The Edition's content version as a read sees it, without a lock; none while it is not imported. */
export async function importedVersion(tx: Tx, editionId: string) {
  const [imported] = await tx
    .select({ contentVersion: contentVersions.contentVersion })
    .from(contentVersions)
    .where(eq(contentVersions.editionId, editionId));
  return imported?.contentVersion;
}
