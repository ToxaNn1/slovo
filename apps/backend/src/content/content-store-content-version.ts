import type { RecordKind } from '@slovo/content-rules';
import { and, eq, gt } from 'drizzle-orm';

import type { Database } from '../database/database';
import {
  contentCorrections,
  contentCrosswordDays,
  contentCuratedCollections,
  contentIdioms,
  contentSynonymRows,
  contentTips,
  contentVersions,
  contentWords,
} from '../database/schema';
import { TABLES } from './content-records';

/** A transaction that reads the content tables. */
export type Reader = Parameters<Parameters<Database['db']['transaction']>[0]>[0];

/** The records in code-unit order of their ids, as the Language Pack keeps them, whatever the collation. */
export function inIdOrder<F>(rows: readonly { readonly id: string; readonly fields: F }[]): F[] {
  return rows.toSorted((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)).map((row) => row.fields);
}

/** The records of every kind of the Edition changed after the content version, in id order. */
export async function readKinds(tx: Reader, editionId: string, since: number) {
  const changed = (table: (typeof TABLES)[RecordKind]) =>
    and(eq(table.editionId, editionId), gt(table.contentVersion, since));
  const words = await tx
    .select({
      id: contentWords.id,
      fields: contentWords.fields,
      needsNewRecording: contentWords.needsNewRecording,
    })
    .from(contentWords)
    .where(changed(contentWords));
  const kinds = {
    words: inIdOrder(words),
    idioms: inIdOrder(
      await tx
        .select({ id: contentIdioms.id, fields: contentIdioms.fields })
        .from(contentIdioms)
        .where(changed(contentIdioms)),
    ),
    corrections: inIdOrder(
      await tx
        .select({ id: contentCorrections.id, fields: contentCorrections.fields })
        .from(contentCorrections)
        .where(changed(contentCorrections)),
    ),
    tips: inIdOrder(
      await tx
        .select({ id: contentTips.id, fields: contentTips.fields })
        .from(contentTips)
        .where(changed(contentTips)),
    ),
    synonymRows: inIdOrder(
      await tx
        .select({ id: contentSynonymRows.id, fields: contentSynonymRows.fields })
        .from(contentSynonymRows)
        .where(changed(contentSynonymRows)),
    ),
    curatedCollections: inIdOrder(
      await tx
        .select({
          id: contentCuratedCollections.id,
          fields: contentCuratedCollections.fields,
        })
        .from(contentCuratedCollections)
        .where(changed(contentCuratedCollections)),
    ),
    crosswordDays: inIdOrder(
      await tx
        .select({ id: contentCrosswordDays.id, fields: contentCrosswordDays.fields })
        .from(contentCrosswordDays)
        .where(changed(contentCrosswordDays)),
    ),
  };
  return { kinds, words };
}

/** The Edition's content version, then what `read` makes of it, in one consistent view of every table; none while it is not imported. */
export function atCurrentVersion<T>(
  { db }: Database,
  editionId: string,
  read: (tx: Reader, contentVersion: number) => Promise<T>,
) {
  return db.transaction(
    async (tx) => {
      const [held] = await tx
        .select()
        .from(contentVersions)
        .where(eq(contentVersions.editionId, editionId));
      return held === undefined ? undefined : read(tx, held.contentVersion);
    },
    { isolationLevel: 'repeatable read', accessMode: 'read only' },
  );
}
