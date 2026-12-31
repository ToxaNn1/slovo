import type { ContentStore, ContentUpdate, Edition, PackVersion } from '@slovo/core';

import { isFullDisk } from '../user-state/full-disk';

/** The patched Language Pack opened, with the content store its Patches go through, and what closes it. */
export interface OpenedPack<R> {
  readonly reader: R;
  readonly version: PackVersion;
  readonly store: ContentStore;
  close(): Promise<void>;
}

/** The Language Pack of the app run, and the Content update module, when content updates are on. */
export interface LaunchPack<R> {
  readonly reader: R;
  /** The content version the pack holds now, which a Mistake Report carries; a Patch raises it. */
  readonly contentVersion: () => number;
  readonly contentUpdate: ContentUpdate | undefined;
  /** The content store of the pack, which the Core media reads the Recordings and Illustrations from (ADR 0099). */
  readonly store: ContentStore;
}

/**
 * The SQLite failures of the moment beside a full disk (`isFullDisk`): a locked
 * or busy database, a failed read or write (`SQLITE_BUSY`, `SQLITE_LOCKED`,
 * `SQLITE_IOERR`). The pack with its Patches outlives them.
 */
const transientFailure =
  /database (?:table )?is locked|database is busy|disk I\/O error|SQLITE_(?:BUSY|LOCKED|IOERR)/i;

/**
 * Whether a failure to open the patched pack is one of the moment, after
 * which the pack stays for the next try. Every other failure (no pack, another
 * Edition, a broken file, metadata it cannot read) means the pack is unusable.
 */
export function packFailureIsTransient(error: unknown): boolean {
  return isFullDisk(error) || (error instanceof Error && transientFailure.test(error.message));
}

/**
 * Opens the Language Pack of the app run: the patched pack the runs before
 * left, which takes Patches while it is open (ADR 0090). The bundled pack is
 * copied over it first when it fails to open for any reason but one of the
 * moment (`packFailureIsTransient`): none yet, another Edition, a pack format
 * the app does not read, a broken file or metadata; and when the bundled one
 * is newer, as after an app update. A failure of the moment rejects and leaves
 * the pack, with its Patches, for the next try; every other is told to
 * `onReplaced` before the copy. Content updates are on when the Edition
 * switches them on. A pack that fails to open after the copy rejects too.
 */
export async function openLaunchPack<R>({
  edition,
  bundledContentVersion,
  openPatched,
  replaceWithBundled,
  openContentUpdate,
  onError,
  onReplaced,
}: {
  edition: Pick<Edition, 'isFeatureEnabled'>;
  /** The content version of the pack bundled with the app, which the build records. */
  bundledContentVersion: number;
  /** Opens the patched pack; it rejects when there is none or it refuses or cannot read the pack. */
  openPatched: () => Promise<OpenedPack<R>>;
  /** Copies the bundled pack over the patched one. */
  replaceWithBundled: () => Promise<void>;
  openContentUpdate: (store: ContentStore) => ContentUpdate;
  onError: (error: unknown) => void;
  /** Hears the failure the bundled pack is copied over, so a lost patched pack is never silent. */
  onReplaced: (error: unknown) => void;
}): Promise<LaunchPack<R>> {
  let patched: OpenedPack<R> | undefined = await openPatched().catch((error: unknown) => {
    if (packFailureIsTransient(error)) throw error;
    onReplaced(error);
    return undefined;
  });
  if (patched !== undefined && patched.version.contentVersion < bundledContentVersion) {
    await patched.close().catch(onError);
    patched = undefined;
  }
  if (patched === undefined) {
    await replaceWithBundled();
    patched = await openPatched();
  }
  const { store } = patched;
  return {
    reader: patched.reader,
    store,
    contentVersion: () => store.contentVersion(),
    contentUpdate: edition.isFeatureEnabled('contentUpdates')
      ? openContentUpdate(store)
      : undefined,
  };
}
