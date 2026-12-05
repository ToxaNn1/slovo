import {
  createCollectionLinkCopy,
  type CollectionLinkCopy,
} from './collection-links/copy-collection';
import { openCollectionSharing, type CollectionSharing } from './collection-links/share-collection';
import type { Edition } from './edition/edition';
import type { EntryRows } from './entries/entry-row';
import type { Backend, Random, Schedule } from './ports';
import type { Collections } from './saved/collections';

/** Both sides of a Collection Link: the recipient's copy and the sender's sharing. */
export interface CollectionLinkParts {
  readonly collectionLinkCopy: CollectionLinkCopy;
  readonly collectionSharing: CollectionSharing;
}

/** Opens both sides of a Collection Link, which stop trying again once `stopped` settles. */
export function openCollectionLinks({
  backend,
  edition,
  rows,
  collections,
  schedule,
  random,
  stopped,
}: {
  backend: Pick<Backend, 'collectionLinks'> | undefined;
  edition: Edition;
  rows: EntryRows;
  collections: Collections;
  schedule: Schedule | undefined;
  random: Random;
  stopped: Promise<void>;
}): CollectionLinkParts {
  return {
    collectionLinkCopy: createCollectionLinkCopy({
      backend,
      edition,
      rows,
      collections,
      schedule,
      random,
      stopped,
    }),
    collectionSharing: openCollectionSharing({
      backend,
      edition,
      collections,
      schedule,
      random,
      stopped,
    }),
  };
}
