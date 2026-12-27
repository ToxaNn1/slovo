import type { EditionRegistry } from '@slovo/server-core';
import type { Patch } from '@slovo/contracts/api';
import { and, eq, gt, sql } from 'drizzle-orm';

import type { Database } from '../database/database';
import { mediaIllustrations, mediaRecordings } from '../database/schema';
import { TABLES } from './content-records';
import type { createSnapshotRead } from './content-store-snapshot';
import { atCurrentVersion, readKinds, type Reader } from './content-store-content-version';
import { readMediaRows } from './media-rows';

/** What the tables give a Patch; the handler adds the format and the media base. */
type PatchRecords = Omit<Patch, 'patchFormat' | 'mediaBase'>;

/**
 * The records from which a Patch is a large one, as a device far behind gets:
 * a small one is a few MB of JSON at most, and its read is cheap.
 */
const LARGE_PATCH_RECORDS = 2000;

/** The tables a Patch is read from. */
const PATCH_TABLES = [...Object.values(TABLES), mediaRecordings, mediaIllustrations];

/** How many records and media rows changed after the content version, counted in one statement. */
async function countChanged(tx: Reader, editionId: string, since: number): Promise<number> {
  const counts = PATCH_TABLES.map(
    (table) =>
      sql`(${tx
        .select({ count: sql`count(*)` })
        .from(table)
        .where(and(eq(table.editionId, editionId), gt(table.contentVersion, since)))})`,
  );
  const [row] = await tx
    .select({ records: sql<number>`(${sql.join(counts, sql` + `)})::int`.mapWith(Number) })
    .from(sql`(select 1) as one`);
  if (row === undefined) throw new Error('a count answered no row');
  return row.records;
}

/** The Patch a device fetches, read from the Edition's tables. */
export function createPatchRead({
  database,
  editions,
  snapshot,
}: {
  database: Database;
  editions: EditionRegistry;
  /** The Content snapshot, kept per content version: every record a device at version 0 gets. */
  snapshot: ReturnType<typeof createSnapshotRead>['snapshot'];
}) {
  /** The reads under way, by Edition, content version and `since`, which the same requests share. */
  const reading = new Map<string, Promise<PatchRecords | undefined>>();
  /** The last large Patch read of each Edition: the devices far behind mostly hold one version, the installed pack's. */
  const kept = new Map<string, PatchRecords>();

  /** Every record changed after the content version, in one view of the tables. */
  function readChanged(
    editionId: string,
    since: number,
    lists: Pick<Patch, 'categories' | 'correctionCategories'>,
  ): Promise<PatchRecords | undefined> {
    return atCurrentVersion(database, editionId, async (tx, contentVersion) => ({
      editionId,
      since,
      contentVersion: Math.max(since, contentVersion),
      ...(await readKinds(tx, editionId, since)).kinds,
      ...(await readMediaRows(tx, editionId, since)),
      ...lists,
    }));
  }

  /** Every record of the Edition, from the snapshot kept for its content version. */
  async function readWhole(
    editionId: string,
    lists: Pick<Patch, 'categories' | 'correctionCategories'>,
  ): Promise<PatchRecords | undefined> {
    const whole = await snapshot(editionId);
    if (whole === undefined) return undefined;
    const { needsNewRecording: _, ...records } = whole;
    return { ...records, since: 0, ...lists };
  }

  /**
   * The content version a Patch brings the device at `since` to, how large the
   * Patch is, and `read`, which reads its records: every record of the Edition
   * changed after the content version the device holds. A device ahead of the
   * backend gets no record and keeps its version: content versions only grow
   * (ADR 0090). Beside them, the Edition's whole lists of Categories as its
   * config holds them, which are not content records and have no version
   * (#2685).
   *
   * Every write raises the content version (ADR 0090, 0099), so a Patch stands
   * for its version: the same reads that come together are one, and a large
   * Patch is kept until the version moves.
   */
  async function patch(editionId: string, since: number) {
    const served = await editions.serving(editionId, 'contentUpdates');
    if (!served.ok) return { ok: false, reason: 'not-serving' } as const;
    const { categories, correctionCategories } = served.edition.config;
    const lists = { categories, correctionCategories };
    const head = await atCurrentVersion(database, editionId, async (tx, contentVersion) => ({
      contentVersion,
      records: since >= contentVersion ? 0 : await countChanged(tx, editionId, since),
    }));
    if (head === undefined) return { ok: false, reason: 'not-imported' } as const;
    const { contentVersion, records } = head;
    const large = records >= LARGE_PATCH_RECORDS;

    /** The Patch's records, at this content version or one written since; none once the Edition's content is gone. */
    async function read(): Promise<PatchRecords | undefined> {
      if (since === 0) return readWhole(editionId, lists);
      const last = kept.get(editionId);
      if (last?.contentVersion === contentVersion && last.since === since) {
        return { ...last, ...lists };
      }
      const key = JSON.stringify([editionId, contentVersion, since]);
      let underWay = reading.get(key);
      if (underWay === undefined) {
        underWay = readChanged(editionId, since, lists)
          .then((changed) => {
            if (large && changed !== undefined) kept.set(editionId, changed);
            return changed;
          })
          .finally(() => reading.delete(key));
        reading.set(key, underWay);
      }
      return underWay;
    }

    return {
      ok: true,
      contentVersion: Math.max(since, contentVersion),
      ...lists,
      large,
      read,
    } as const;
  }

  return { patch };
}
