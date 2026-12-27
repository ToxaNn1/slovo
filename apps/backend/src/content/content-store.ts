import type { Clock, EditionRegistry } from '@slovo/server-core';

import type { Database } from '../database/database';
import { createEntryRead } from './content-store-entries';
import { createSnapshotImport } from './content-store-import';
import { createPatchRead } from './content-store-patch';
import { createSnapshotRead } from './content-store-snapshot';

export type { ImportCounts, ImportResult } from './content-store-import';

/** The content of the Edition's tables, imported, snapshotted. */
export function createContentStore({
  database,
  clock,
  editions,
}: {
  database: Database;
  clock: Clock;
  editions: EditionRegistry;
}) {
  const { importSnapshot } = createSnapshotImport({ database, clock, editions });
  const { snapshot } = createSnapshotRead({ database, editions });
  const { patch } = createPatchRead({ database, editions, snapshot });
  const { entries } = createEntryRead({ database });
  return { importSnapshot, snapshot, patch, entries };
}

export type ContentStore = ReturnType<typeof createContentStore>;
