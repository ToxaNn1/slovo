import type { ContentStore, ContentUpdate, Edition, PackVersion } from '@slovo/core';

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
 * The patched pack is missing, refused (another Edition, a pack format the
 * app does not read) or broken, so the bundled pack is copied over it; any
 * other failure to open it leaves it as it is.
 */
export class UnusablePackError extends Error {
  override readonly name = 'UnusablePackError';
}

/**
 * The SQLite failures that mean the pack itself is unusable: a file that is
 * no database or a malformed one (`SQLITE_NOTADB`, `SQLITE_CORRUPT`), or a
 * database with no pack in it, as SQLite makes an empty one for a missing file.
 */
const unusablePack =
  /not a database|disk image is malformed|SQLITE_(?:CORRUPT|NOTADB)|no such table/i;

/**
 * Whether a failure to open the patched pack means the pack is missing or
 * broken, and not a failure of the moment such as a busy database, a full
 * disk or a failed read, after which the pack with its Patches stays.
 */
export function packIsUnusable(error: unknown): boolean {
  return error instanceof Error && unusablePack.test(error.message);
}

/**
 * Opens the Language Pack of the app run: the patched pack the runs before
 * left, which takes Patches while it is open (ADR 0090). The bundled pack is
 * copied over it first when there is none yet, when it is refused (another
 * Edition, a pack format the app does not read) or broken
 * (`UnusablePackError`), or when the bundled one is newer, as after an app
 * update. Any other failure to open it rejects and leaves it, with its
 * Patches, for the next try. Content updates are on when the Edition
 * switches them on. A pack that fails to open after the copy rejects too.
 */
export async function openLaunchPack<R>({
  edition,
  bundledContentVersion,
  openPatched,
  replaceWithBundled,
  openContentUpdate,
  onError,
}: {
  edition: Pick<Edition, 'isFeatureEnabled'>;
  /** The content version of the pack bundled with the app, which the build records. */
  bundledContentVersion: number;
  /**
   * Opens the patched pack; it rejects with an `UnusablePackError` when there
   * is none or it refuses or cannot read the pack.
   */
  openPatched: () => Promise<OpenedPack<R>>;
  /** Copies the bundled pack over the patched one. */
  replaceWithBundled: () => Promise<void>;
  openContentUpdate: (store: ContentStore) => ContentUpdate;
  onError: (error: unknown) => void;
}): Promise<LaunchPack<R>> {
  let patched: OpenedPack<R> | undefined = await openPatched().catch((error: unknown) => {
    if (error instanceof UnusablePackError) return undefined;
    throw error;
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
