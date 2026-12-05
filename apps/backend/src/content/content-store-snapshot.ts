import type { EditionRegistry } from '@slovo/server-core';

import type { Database } from '../database/database';
import { atCurrentVersion, inIdOrder, readKinds } from './content-store-content-version';
import { readMediaRows } from './media-rows';

/** The Content snapshot of an Edition, read from its tables. */
export function createSnapshotRead({
  database,
  editions,
}: {
  database: Database;
  editions: EditionRegistry;
}) {
  /** Every record and media row of the Edition at its current content version; none while it is not imported. */
  async function snapshot(editionId: string) {
    if (editions.find(editionId) === undefined) return undefined;
    return atCurrentVersion(database, editionId, async (tx, contentVersion) => {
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
    });
  }

  return { snapshot };
}
