import type { EditionRegistry } from '@slovo/server-core';

import type { Database } from '../database/database';
import {
  atCurrentVersion,
  inIdOrder,
  readKinds,
  type Reader,
} from './content-store-content-version';
import { readMediaRows } from './media-rows';

/** The Content snapshot of an Edition, read from its tables. */
export function createSnapshotRead({
  database,
  editions,
}: {
  database: Database;
  editions: EditionRegistry;
}) {
  /** Every record and media row of the Edition at the content version, read from its tables. */
  async function read(tx: Reader, editionId: string, contentVersion: number) {
    const { kinds, words } = await readKinds(tx, editionId, 0);
    return {
      editionId,
      contentVersion,
      ...kinds,
      ...(await readMediaRows(tx, editionId, 0)),
      needsNewRecording: inIdOrder(
        words.filter((word) => word.needsNewRecording).map(({ id }) => ({ id, fields: id })),
      ),
    };
  }

  /**
   * The last snapshot read of each Edition. Every write of a record or a
   * media row raises the content version in its transaction (ADR 0090, 0099),
   * so a snapshot stands for its version: the site, the videos and the tools
   * that ask for it cost one read of the version, and the tables are read
   * once per version.
   */
  const kept = new Map<string, Awaited<ReturnType<typeof read>>>();
  /** The read under way of each Edition, which the requests of its version share. */
  const reading = new Map<string, { contentVersion: number; read: ReturnType<typeof read> }>();

  /** Every record and media row of the Edition at its current content version; none while it is not imported. */
  async function snapshot(editionId: string) {
    if (editions.find(editionId) === undefined) return undefined;
    return atCurrentVersion(database, editionId, async (tx, contentVersion) => {
      const last = kept.get(editionId);
      if (last?.contentVersion === contentVersion) return last;
      const underWay = reading.get(editionId);
      if (underWay?.contentVersion === contentVersion) return underWay.read;
      const current = read(tx, editionId, contentVersion);
      reading.set(editionId, { contentVersion, read: current });
      try {
        const records = await current;
        kept.set(editionId, records);
        return records;
      } finally {
        if (reading.get(editionId)?.read === current) reading.delete(editionId);
      }
    });
  }

  return { snapshot };
}
