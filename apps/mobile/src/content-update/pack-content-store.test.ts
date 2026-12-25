import { PATCH_FORMAT, type Patch } from '@slovo/contracts/api';
import type { PackTransaction, PackWriteDatabase } from '@slovo/language-pack/reader';
import { describe, expect, it, vi } from 'vitest';

import { openPackContentStore } from './pack-content-store';

/** The pack as its metadata stands, and whether its next read of the state fails. */
const pack = vi.hoisted(() => ({
  contentVersion: 1,
  etag: 'etag-1' as string | undefined,
  failNextRead: false,
}));

vi.mock('@slovo/language-pack/reader', () => ({
  patchStateOf: () => {
    if (pack.failNextRead) {
      pack.failNextRead = false;
      return Promise.reject(new Error('database is locked'));
    }
    return Promise.resolve({
      editionId: 'uk',
      contentVersion: pack.contentVersion,
      etag: pack.etag,
    });
  },
  applyPatch: (_db: unknown, patch: Patch, etag: string) => {
    pack.contentVersion = patch.contentVersion;
    pack.etag = etag;
    // The Patch is committed; the state read right after it fails.
    pack.failNextRead = true;
    return Promise.resolve();
  },
  mediaOf: () => Promise.resolve(undefined),
}));

const tx: PackTransaction = {
  runAsync: () => Promise.resolve(),
  getAllAsync: () => Promise.resolve([]),
};
const db: PackWriteDatabase = { transaction: (run) => run(tx) };

const patch: Patch = {
  editionId: 'uk',
  since: 1,
  contentVersion: 2,
  patchFormat: PATCH_FORMAT,
  words: [],
  idioms: [],
  corrections: [],
  tips: [],
  synonymRows: [],
  curatedCollections: [],
  crosswordDays: [],
  mediaBase: 'https://media.slovo.test',
  recordings: [],
  illustrations: [],
};

describe('the content store over the pack', () => {
  it('keeps the content version and ETag of a committed Patch when the read after it fails', async () => {
    const patchApplied = vi.fn(() => Promise.resolve());
    const store = await openPackContentStore(db, patchApplied);

    await store.apply(patch, 'etag-2');

    expect(store.contentVersion()).toBe(2);
    expect(store.etag()).toBe('etag-2');
    expect(patchApplied).toHaveBeenCalledWith(store, patch);
  });
});
