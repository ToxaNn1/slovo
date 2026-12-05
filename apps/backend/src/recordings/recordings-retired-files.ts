/**
 * The files of retired rows: the Media Store keeps each for
 * RETIRED_FILE_KEPT_MS, which no device on a Patch that old still asks for,
 * and then the Recordings job deletes it.
 */
import { illustrationPath, recordingPath } from '@slovo/contracts';
import type { Clock } from '@slovo/server-core';
import { and, eq, isNotNull, isNull, lt, sql, type SQL } from 'drizzle-orm';

import type { Database } from '../database/database';
import { mediaIllustrations, mediaRecordings } from '../database/schema';
import type { MediaStore } from '../media/media-store';

type Transaction = Parameters<Parameters<Database['db']['transaction']>[0]>[0];

/** How long the Media Store keeps the file of a retired row: 30 days. */
export const RETIRED_FILE_KEPT_MS = 30 * 24 * 60 * 60 * 1000;

export function createRetiredFiles({
  database,
  clock,
  store,
}: {
  database: Database;
  clock: Clock;
  store: MediaStore;
}) {
  const { db } = database;

  /**
   * Deletes the files of rows retired before the cutoff; how many. Each row
   * is stamped under its Edition's write lock, the one a save that re-lives
   * it takes, and only while it is still due, so a row a save re-lived keeps
   * its file.
   */
  async function deleteRetired() {
    const before = new Date(clock.now().getTime() - RETIRED_FILE_KEPT_MS);
    const dueOf = (table: typeof mediaRecordings | typeof mediaIllustrations) =>
      and(isNotNull(table.retiredAt), lt(table.retiredAt, before), isNull(table.fileDeletedAt));
    const locked = (editionId: string, sweep: (tx: Transaction) => Promise<boolean>) =>
      db.transaction(async (tx) => {
        await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${editionId}))`);
        return sweep(tx);
      });
    // Under its Edition's lock, while the row is still due, deletes its file and
    // then stamps the row: a time taken after the delete, so a save that put the
    // same file before the delete landed finds it deleted since then.
    const sweep = async (
      table: typeof mediaRecordings | typeof mediaIllustrations,
      row: { editionId: string; wordId: string; hash: string },
      slot: SQL | undefined,
      path: string,
    ) =>
      locked(row.editionId, async (tx) => {
        const of = and(
          eq(table.editionId, row.editionId),
          eq(table.wordId, row.wordId),
          eq(table.hash, row.hash),
          slot,
          dueOf(table),
        );
        const [due] = await tx.select({ hash: table.hash }).from(table).where(of);
        if (due === undefined) return false;
        await store.delete(path);
        await tx.update(table).set({ fileDeletedAt: clock.now() }).where(of);
        return true;
      });
    let deleted = 0;
    for (const row of await db.select().from(mediaRecordings).where(dueOf(mediaRecordings))) {
      const slot = and(
        eq(mediaRecordings.narratorVoice, row.narratorVoice),
        eq(mediaRecordings.recordingKind, row.recordingKind),
      );
      if (await sweep(mediaRecordings, row, slot, recordingPath(row))) deleted += 1;
    }
    for (const row of await db.select().from(mediaIllustrations).where(dueOf(mediaIllustrations))) {
      if (await sweep(mediaIllustrations, row, undefined, illustrationPath(row))) deleted += 1;
    }
    return deleted;
  }

  return { deleteRetired };
}
