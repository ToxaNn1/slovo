import { categoryAlone } from '@slovo/contracts';
import type { EditionRegistry } from '@slovo/server-core';
import type { Patch } from '@slovo/contracts/api';

import type { Database } from '../database/database';
import { atCurrentVersion, readKinds } from './content-store-content-version';
import { readMediaRows } from './media-rows';

/** The Patch a device fetches, read from the Edition's tables. */
export function createPatchRead({
  database,
  editions,
}: {
  database: Database;
  editions: EditionRegistry;
}) {
  /**
   * Every record of the Edition changed after the content version the device
   * holds, and the content version it reaches. A device ahead of the backend
   * gets no record and keeps its version: content versions only grow (ADR 0090).
   * Beside them, the Edition's whole lists of Categories as its config holds
   * them, which are not content records and have no version (#2685). A
   * Category goes without its Subcategories: an app before them refuses a
   * Category with a field it does not know (ADR 0239).
   */
  async function patch(
    editionId: string,
    since: number,
  ): Promise<
    | { readonly ok: true; readonly patch: Omit<Patch, 'patchFormat' | 'mediaBase'> }
    | { readonly ok: false; readonly reason: 'not-serving' | 'not-imported' }
  > {
    const served = await editions.serving(editionId, 'contentUpdates');
    if (!served.ok) return { ok: false, reason: 'not-serving' };
    const { categories, correctionCategories } = served.edition.config;
    const read = await atCurrentVersion(database, editionId, async (tx, contentVersion) => ({
      editionId,
      since,
      contentVersion: Math.max(since, contentVersion),
      ...(await readKinds(tx, editionId, since)).kinds,
      ...(await readMediaRows(tx, editionId, since)),
      categories: categories.map(categoryAlone),
      correctionCategories,
    }));
    return read === undefined ? { ok: false, reason: 'not-imported' } : { ok: true, patch: read };
  }

  return { patch };
}
