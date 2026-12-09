'use no memo';
// Reanimated or gesture code: the React Compiler skips this module.

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useAnimatedReaction, useSharedValue, type SharedValue } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

/** Where a `VerticalPager` stands among its pages, on the JS and the UI thread. */
export interface PagerPlace<Item> {
  /** The page the last swipe went to, which may still be moving in. */
  readonly index: number;
  readonly setIndex: (index: number) => void;
  /** The page nearest to the screen's position, while a swipe moves. */
  readonly nearest: number;
  readonly setNearest: (index: number) => void;
  /** The page the screen last came to rest on, for the pages' renders. */
  readonly rested: number;
  readonly setRested: (index: number) => void;
  /** The page on screen, in pages; fractional while a swipe moves. */
  readonly position: SharedValue<number>;
  /** `index` for the gestures, which read it on the UI thread. */
  readonly turnedTo: SharedValue<number>;
  /**
   * The page the screen last came to rest on, on the UI thread, where a page
   * starts its motion as soon as the screen rests, before `rested` reaches JS.
   */
  readonly settled: SharedValue<number>;
  /** The last page; with no pages, the first, so nothing turns to a page before it. */
  readonly lastPage: number;
  /** `lastPage` on the UI thread. */
  readonly lastIndex: SharedValue<number>;
  /** Each page's key: its item's, with how many pages before it share it. */
  readonly keys: readonly string[];
  /** The item that last took the place of another while the pager stood on its page. */
  readonly takenInPlace: { readonly item: Item } | undefined;
}

/**
 * Holds the page a `VerticalPager` stands on, and keeps it on screen when the
 * pages change: it follows its page when pages before it leave while it
 * rests, and marks an item that takes its place with no turn.
 */
export function useVerticalPagerPlace<Item>(
  items: readonly Item[],
  pageKey: ((item: Item) => string) | undefined,
  initialIndex: number,
): PagerPlace<Item> {
  const [index, setIndex] = useState(initialIndex);
  const [nearest, setNearest] = useState(initialIndex);
  const [rested, setRested] = useState(initialIndex);
  const position = useSharedValue(initialIndex);
  const turnedTo = useSharedValue(initialIndex);
  const settled = useSharedValue(initialIndex);
  const lastPage = Math.max(items.length - 1, 0);
  const lastIndex = useSharedValue(lastPage);

  const keys = useMemo(() => keysOf(items, pageKey), [items, pageKey]);
  /** The pages the pager last drew, and their keys. */
  const [drawn, setDrawn] = useState({ items, keys });
  const [takenInPlace, setTakenInPlace] = useState<{ readonly item: Item } | undefined>(undefined);
  /** The page the pager last followed its page on screen to, for the UI thread. */
  const [followed, setFollowed] = useState<{ readonly to: number } | undefined>(undefined);
  if (drawn.keys !== keys) {
    setDrawn({ items, keys });
    const was = drawn.keys[index];
    const movedTo = was === undefined ? -1 : keys.indexOf(was);
    const now = items[index];
    if (movedTo !== -1 && movedTo < index && index === rested && index === nearest) {
      // Pages before the one on screen left and it stands at rest: it stays
      // on screen, at its new index, drawn as it is.
      setIndex(movedTo);
      setNearest(movedTo);
      setRested(movedTo);
      setFollowed({ to: movedTo });
    } else if (
      now !== undefined &&
      (pageKey === undefined ? now !== drawn.items[index] : keys[index] !== was)
    ) {
      // Another item came to the page the pager stands on, with no turn.
      setTakenInPlace({ item: now });
    }
  }
  /** The follow the UI thread already took. */
  const taken = useRef<typeof followed>(undefined);
  // Once each: back in sight from a hidden Activity the effect runs again, and
  // a page turned since the follow stays on screen (09.12).
  useLayoutEffect(() => {
    if (followed === undefined || taken.current === followed) return;
    taken.current = followed;
    turnedTo.value = followed.to;
    position.value = followed.to;
  }, [followed, turnedTo, position]);

  useEffect(() => {
    lastIndex.value = lastPage;
  }, [lastPage, lastIndex]);

  useAnimatedReaction(
    () => Math.round(position.value),
    (near, previous) => {
      if (near !== previous) scheduleOnRN(setNearest, near);
    },
  );

  return {
    index,
    setIndex,
    nearest,
    setNearest,
    rested,
    setRested,
    position,
    turnedTo,
    settled,
    lastPage,
    lastIndex,
    keys,
    takenInPlace,
  };
}

/**
 * Each page's key: by `pageKey`, with how many pages before it share it, so
 * two pages of one key stay apart; else by its index.
 */
function keysOf<Item>(
  items: readonly Item[],
  pageKey: ((item: Item) => string) | undefined,
): readonly string[] {
  if (pageKey === undefined) return items.map((_, index) => String(index));
  const seen = new Map<string, number>();
  return items.map((item) => {
    const key = pageKey(item);
    const before = seen.get(key) ?? 0;
    seen.set(key, before + 1);
    return `${key}#${String(before)}`;
  });
}
