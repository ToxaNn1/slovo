import type { Entry } from '@slovo/contracts';
import { and, eq, inArray } from 'drizzle-orm';

import type { Database } from '../database/database';
import {
  contentCorrections,
  contentIdioms,
  contentSynonymRows,
  contentTips,
  contentWords,
} from '../database/schema';
import { type EntryKind, TABLES } from './content-records';

/** The live Entries of an Edition, read by their ids. */
export function createEntryRead({ database }: { database: Database }) {
  const { db } = database;

  /**
   * The Entries of the ids the Edition's tables have and have not retired,
   * at its current content version, in no set order.
   */
  async function entries(editionId: string, ids: readonly string[]): Promise<readonly Entry[]> {
    if (ids.length === 0) return [];
    return db.transaction(
      async (tx) => {
        const live = (table: (typeof TABLES)[EntryKind]) =>
          and(
            eq(table.editionId, editionId),
            inArray(table.id, [...ids]),
            eq(table.retired, false),
          );
        const fieldsOf = async <F>(rows: Promise<readonly { readonly fields: F }[]>) =>
          (await rows).map(({ fields }) => fields);
        const [words, corrections, idioms, synonymRows, tips] = [
          await fieldsOf(
            tx.select({ fields: contentWords.fields }).from(contentWords).where(live(contentWords)),
          ),
          await fieldsOf(
            tx
              .select({ fields: contentCorrections.fields })
              .from(contentCorrections)
              .where(live(contentCorrections)),
          ),
          await fieldsOf(
            tx
              .select({ fields: contentIdioms.fields })
              .from(contentIdioms)
              .where(live(contentIdioms)),
          ),
          await fieldsOf(
            tx
              .select({ fields: contentSynonymRows.fields })
              .from(contentSynonymRows)
              .where(live(contentSynonymRows)),
          ),
          await fieldsOf(
            tx.select({ fields: contentTips.fields }).from(contentTips).where(live(contentTips)),
          ),
        ];
        return [...words, ...corrections, ...idioms, ...synonymRows, ...tips];
      },
      // One consistent view of every table.
      { isolationLevel: 'repeatable read', accessMode: 'read only' },
    );
  }

  return { entries };
}
