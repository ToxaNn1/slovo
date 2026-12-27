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

/** The rows of saved records, by kind, in the order they were saved. */
type SavedRows = { readonly [K in RecordKind]: Kept[K][number][] };

/** Adds the saved record's row to the rows of its kind. */
function addSaved(saved: SavedRows, record: AuthoredRecord, recordVersion: number): void {
  const row = { id: recordIdOf(record), recordVersion };
  switch (record.kind) {
    case 'word':
      saved.word.push({ ...row, fields: record.entry });
      return;
    case 'correction':
      saved.correction.push({ ...row, fields: record.entry });
      return;
    case 'idiom':
      saved.idiom.push({ ...row, fields: record.entry });
      return;
    case 'synonymRow':
      saved.synonymRow.push({ ...row, fields: record.entry });
      return;
    case 'tip':
      saved.tip.push({ ...row, fields: record.entry });
      return;
    case 'curatedCollection':
      saved.curatedCollection.push({ ...row, fields: record.entry });
      return;
    case 'crosswordDay':
      saved.crosswordDay.push({ ...row, fields: record.entry });
  }
}

/** The records with each saved one, of an id of its own, in place of the row of its id, or added. */
function withAllSaved(
  records: Kept,
  all: Iterable<{ readonly record: AuthoredRecord; readonly recordVersion: number }>,
): Kept {
  const saved: SavedRows = {
    word: [],
    correction: [],
    idiom: [],
    synonymRow: [],
    tip: [],
    curatedCollection: [],
    crosswordDay: [],
  };
  for (const { record, recordVersion } of all) addSaved(saved, record, recordVersion);
  const put = <Row extends { readonly id: string }>(rows: Row[], added: Row[]) => {
    if (added.length === 0) return rows;
    const ids = new Set(added.map(({ id }) => id));
    return [...rows.filter(({ id }) => !ids.has(id)), ...added];
  };
  return {
    word: put(records.word, saved.word),
    correction: put(records.correction, saved.correction),
    idiom: put(records.idiom, saved.idiom),
    synonymRow: put(records.synonymRow, saved.synonymRow),
    tip: put(records.tip, saved.tip),
    curatedCollection: put(records.curatedCollection, saved.curatedCollection),
    crosswordDay: put(records.crosswordDay, saved.crosswordDay),
  };
}

/** The records with the saved one in place of the row of its id, or added. */
export function withSaved(records: Kept, record: AuthoredRecord, recordVersion: number): Kept {
  return withAllSaved(records, [{ record, recordVersion }]);
}

/** The records with a Batch's Drafts applied, each parsed as it was when checked. */
export function withDrafts(
  records: Kept,
  drafts: readonly (typeof contentDrafts.$inferSelect)[],
): Kept {
  return withAllSaved(
    records,
    drafts.map(({ kind, id, fields, baseVersion }) => {
      const parsed = parseRecord(kind, recordFileOf(kind, id), fields);
      if (!parsed.ok) throw new Error(`the Draft ${id} does not parse`);
      return { record: parsed.record, recordVersion: (baseVersion ?? 0) + 1 };
    }),
  );
}

/** The Edition's content version as a read sees it, without a lock; none while it is not imported. */
export async function importedVersion(tx: Tx, editionId: string) {
  const [imported] = await tx
    .select({ contentVersion: contentVersions.contentVersion })
    .from(contentVersions)
    .where(eq(contentVersions.editionId, editionId));
  return imported?.contentVersion;
}
