import type { Favorite, FavoritesOrder, RemovedFavorite } from '@slovo/core';

import { useComposition } from '../composition';
import { keep } from '../keep';
import { useSubscribed } from '../opening';

/** The Entries in Favorites, newest first, kept up to date. */
export function useFavoriteList(): readonly Favorite[] {
  return useSubscribed(useComposition().favorites, ({ list }) => list);
}

/** How many Entries are in Favorites, kept up to date: a screen that shows the count alone redraws only when it changes. */
export function useFavoriteCount(): number {
  return useSubscribed(useComposition().favorites, ({ list }) => list.length);
}

/** Whether the Entry is in Favorites, kept up to date, and the calls that change that. */
export function useFavorite(entryId: string): {
  inFavorites: boolean;
  /** Adds the Entry or takes it out; resolves to whether it is in Favorites now. */
  toggle: () => Promise<boolean>;
  /** Takes the Entry out; resolves once that is kept. */
  remove: () => Promise<void>;
} {
  const { favorites } = useComposition();
  const inFavorites = useSubscribed(favorites, (open) => open.has(entryId));
  return {
    inFavorites,
    toggle: () => keep('Favorites', favorites.toggle(entryId), favorites.has(entryId)),
    remove: () => keep('Favorites', favorites.remove(entryId)),
  };
}

/** Favorites in the order the reader picked on this device, and the call that picks another. */
export function useFavoritesInOrder(): {
  list: readonly Favorite[];
  order: FavoritesOrder;
  setOrder: (order: FavoritesOrder) => void;
} {
  const { favorites } = useComposition();
  const order = useSubscribed(favorites, (open) => open.order);
  const list = useSubscribed(favorites, (open) => open.inOrder(open.order));
  return {
    list,
    order,
    setOrder: (next) => {
      void keep('Favorites', favorites.setOrder(next));
    },
  };
}

/**
 * The calls of «Вибрати»: takes the ticked Entries out of Favorites at once,
 * resolving to what the undo puts back, and puts them back.
 */
export function useFavoritesMany(): {
  removeMany: (entryIds: readonly string[]) => Promise<readonly RemovedFavorite[]>;
  restore: (removed: readonly RemovedFavorite[]) => void;
} {
  const { favorites } = useComposition();
  return {
    removeMany: (entryIds) => keep('Favorites', favorites.removeMany(entryIds), []),
    restore: (removed) => {
      void keep('Favorites', favorites.restore(removed));
    },
  };
}
