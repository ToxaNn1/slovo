import type { CommunityCounters } from '../community-counters/counter-deltas';
import { openEntryList } from '../entries/entry-list';
import type { EntryRowModel, EntryRows } from '../entries/entry-row';
import { createInTurn } from '../in-turn';
import { withoutStress } from '../entries/stress';
import type { Clock } from '../ports';
import type { ReadsAgain } from '../read-again';
import type { UserState } from '../user-state/user-state';
import { userStateRecords } from '../user-state-schema';

/** An Entry in Favorites. */
export interface Favorite {
  readonly entryId: string;
  /** When the user added it. */
  readonly addedAt: Date;
  /** What its row in a list shows. */
  readonly row: EntryRowModel;
}

/**
 * An order of Favorites, as the reader picks it above the list: the newest
 * first (the default), the oldest first, or by the Edition's alphabet.
 */
export type FavoritesOrder = 'newest' | 'oldest' | 'alphabet';

/** An Entry taken out of Favorites by `removeMany`, with the time it was added, for the undo. */
export interface RemovedFavorite {
  readonly entryId: string;
  readonly addedAt: Date;
}

/**
 * Favorites: the one built-in list of Entries the user marked with the heart.
 * It keeps any Entry the Language Pack has, Retired or not, and is read from
 * the user state once, when it opens, like the Cycle, so open one per app
 * session (the Core composition does). A change is made in memory only once
 * it is written.
 */
export interface Favorites {
  /**
   * The Entries in Favorites, newest first; its length is the count. An id
   * the Language Pack doesn't have is left out. A change never edits this
   * array: it makes a new one and tells the subscribers, so the array stays
   * the same until something changes.
   */
  readonly list: readonly Favorite[];
  /**
   * The Entries in the order: `newest` is `list` itself, `alphabet` goes by
   * the text that leads each row, without its stress, in the Edition's sort
   * order. The same array for an order until the list changes, so a long
   * list is sorted once.
   */
  inOrder(order: FavoritesOrder): readonly Favorite[];
  /** The order the reader picked, kept on this device; `newest` until one is picked. */
  readonly order: FavoritesOrder;
  /** Keeps the order the reader picked, on this device alone. */
  setOrder(order: FavoritesOrder): Promise<void>;
  /** Whether the Entry is in Favorites. */
  has(entryId: string): boolean;
  /**
   * Adds the Entry, as of now. An Entry already in Favorites keeps the time it
   * was added, and an id the Language Pack doesn't have is skipped.
   */
  add(entryId: string): Promise<void>;
  /** Takes the Entry out of Favorites. */
  remove(entryId: string): Promise<void>;
  /**
   * Takes the Entries out in one change and gives those that were in, with
   * the time each was added, so `restore` can bring them back.
   */
  removeMany(entryIds: readonly string[]): Promise<readonly RemovedFavorite[]>;
  /** Puts back Entries `removeMany` took out, each with the time it was added before. */
  restore(removed: readonly RemovedFavorite[]): Promise<void>;
  /** Adds the Entry, or takes it out if it is in. Resolves to whether it is in Favorites now. */
  toggle(entryId: string): Promise<boolean>;
  /** Calls `listener` after each change of the list. Returns the call that stops it. */
  subscribe(listener: () => void): () => void;
}

/**
 * Opens Favorites over the user state, for the Core composition. An add or a
 * removal writes the Community Counters' changes that count it.
 */
export async function openFavorites({
  rows,
  userState,
  clock,
  communityCounters,
  sortLocale,
}: {
  rows: EntryRows;
  userState: UserState;
  clock: Clock;
  communityCounters: Pick<CommunityCounters, 'countSaved'>;
  /** The Edition's sort locale, which `alphabet` goes by. */
  sortLocale: string;
}): Promise<Favorites & ReadsAgain> {
  const favorites = await openEntryList({
    records: userStateRecords.favorites,
    listed: (entryId, row, addedAt) => ({ entryId, row, addedAt }),
    timeOf: (entry) => entry.addedAt,
    rows,
    userState,
    clock,
    writeWith: communityCounters.countSaved,
  });
  const inTurn = createInTurn();
  const collator = new Intl.Collator(sortLocale);
  const orderRecord = userStateRecords.favoritesOrder;
  let order: FavoritesOrder = (await userState.read(orderRecord)) ?? 'newest';
  let ordered: {
    readonly of: readonly Favorite[];
    readonly by: Map<FavoritesOrder, readonly Favorite[]>;
  } = {
    of: favorites.list,
    by: new Map(),
  };

  function inOrder(order: FavoritesOrder): readonly Favorite[] {
    const { list } = favorites;
    if (order === 'newest') return list;
    if (ordered.of !== list) ordered = { of: list, by: new Map() };
    const kept = ordered.by.get(order);
    if (kept !== undefined) return kept;
    const sorted =
      order === 'oldest'
        ? [...list].reverse()
        : list
            .map((favorite) => ({ favorite, text: withoutStress(favorite.row.title) }))
            .sort((one, other) => collator.compare(one.text, other.text))
            .map(({ favorite }) => favorite);
    ordered.by.set(order, sorted);
    return sorted;
  }

  return {
    get list() {
      return favorites.list;
    },
    inOrder,
    get order() {
      return order;
    },
    setOrder: (next) =>
      inTurn(async () => {
        if (next === order) return;
        await userState.write(new Map(orderRecord.change(next)));
        order = next;
        favorites.tell();
      }),
    has: favorites.has,
    add: (entryId) => inTurn(() => favorites.add(entryId)),
    remove: (entryId) =>
      inTurn(async () => {
        await favorites.remove(entryId);
      }),
    removeMany: (entryIds) =>
      inTurn(async () =>
        (await favorites.removeMany(entryIds)).map(({ entryId, addedAt }) => ({
          entryId,
          addedAt,
        })),
      ),
    restore: (removed) =>
      inTurn(() =>
        favorites.addMany(removed.map(({ entryId, addedAt }) => ({ entryId, at: addedAt }))),
      ),
    toggle: (entryId) =>
      inTurn(async () => {
        if (favorites.has(entryId)) await favorites.remove(entryId);
        else await favorites.add(entryId);
        return favorites.has(entryId);
      }),
    readAgain: () => inTurn(() => favorites.readAgain()),
    subscribe: favorites.subscribe,
  };
}
