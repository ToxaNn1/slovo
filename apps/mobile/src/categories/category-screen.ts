import { fill, type Category, type Entry, type Subcategory } from '@slovo/contracts';
import {
  buildEntryRow,
  type CategoryKind,
  type CategoryShare,
  type Composition,
} from '@slovo/core';
import { useUndoToast, type RailBoardCard } from '@slovo/ui';
import { useCallback, useMemo } from 'react';

import { useComposition, useCompositionRead } from '../composition';
import { keep } from '../keep';
import { editionStrings } from '../edition/edition';
import { useKnownCards } from '../knowledge/marks';
import { lastCategoryHint } from '../mix/mix';
import { useSubscribed } from '../opening';
import { useOpenScreen } from '../use-open-screen';
import { useOpenEntry } from '../entry-ahead';
import { useEditionInEffect } from '../edition/remote-switches';
import { listFeedHref } from './list-feed-href';

const { toasts } = editionStrings.dashboard.category;

/** The Subcategory a Word is sorted into; none for an unsorted one and every other Entry. */
export function subcategoryIdOf(entry: Entry): string | undefined {
  return entry.kind === 'word' ? entry.subcategoryId : undefined;
}

/** What a Category's screen, or a Subcategory's, draws and does. */
export interface CategoryScreen {
  /**
   * A card per live Entry of the Category, the Known ones first, each group in
   * the Language Pack's order;
   * `undefined` till the first read ends, so nothing counts the Entries before.
   */
  readonly cards: readonly RailBoardCard[] | undefined;
  /**
   * How many of the Category's live Words each Subcategory holds, by id;
   * empty till the first read ends.
   */
  readonly subcategoryCounts: ReadonlyMap<string, number>;
  /** Set once the read failed: reads the Entries again. */
  readonly retry: (() => void) | undefined;
  /** How much of the Category is in the Mix: all of it reads «У МІКСІ», a part «ЧАСТКОВО»; a Subcategory is all in or out. */
  readonly share: CategoryShare;
  /**
   * Puts the Category in the Mix, all of it also from a part, or takes it out,
   * and says so in a toast; the last Category of its list stays in, with the
   * Mix screen's reason why, and so does its last Subcategory.
   */
  readonly toggleMix: () => void;
  /**
   * Opens a Word in the Category's Feed while `categoryFeed` is on,
   * else an Entry's card as Search does; neither makes anything Seen.
   */
  readonly openEntry: (entryId: string) => void;
}

/**
 * A Category's screen, of the Words' or the Corrections' list: its live
 * Entries as cards, their «ЗНАЮ» following each Knowledge Mark, and its place in the
 * Mix through the Chosen Mix, as «Теми» changes it. With a `subcategory` of a
 * Category of Words it is that Subcategory's screen: its Words alone, and its
 * own place in the Mix (ADR 0239). `makeChange` makes each change of the Mix,
 * for a caller that has more to do around it. Must sit under an `UndoToastProvider`.
 */
export function useCategoryScreen(
  of: CategoryKind,
  category: Category,
  subcategory?: Subcategory,
  makeChange: (change: () => Promise<void>) => Promise<void> = (change) => change(),
): CategoryScreen {
  const { chosenMix } = useComposition();
  const showToast = useUndoToast();
  const openScreen = useOpenScreen();
  const openEntryScreen = useOpenEntry();
  const categoryFeed = useEditionInEffect().isFeatureEnabled('categoryFeed');
  const read = useCallback(
    async (open: Composition) =>
      (await open.categoryEntries(of, category.id)).map((entry) => {
        const row = buildEntryRow(entry);
        return { entryId: row.entryId, row, subcategoryId: subcategoryIdOf(entry) };
      }),
    [of, category.id],
  );
  const reading = useCompositionRead(read, 'Could not read the Entries of a Category');
  const all = reading.status === 'ready' ? reading.value : undefined;
  const subcategoryId = subcategory?.id;
  const rows = useMemo(
    () =>
      subcategoryId === undefined ? all : all?.filter((row) => row.subcategoryId === subcategoryId),
    [all, subcategoryId],
  );
  const subcategoryCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const { subcategoryId: id } of all ?? [])
      if (id !== undefined) counts.set(id, (counts.get(id) ?? 0) + 1);
    return counts;
  }, [all]);
  const cards = useKnownCards(rows);
  const listed = useMemo(
    () => cards && [...cards.filter((card) => card.known), ...cards.filter((card) => !card.known)],
    [cards],
  );
  // The reader's choice shows at once, and the Mix keeps it once the taps settle (owner 15.11).
  const place = useSubscribed(chosenMix, (chosen) =>
    subcategoryId === undefined
      ? chosen.categoryPlace(of, category.id)
      : chosen.subcategoryPlace(category.id, subcategoryId),
  );
  const categoryShare = useSubscribed(chosenMix, (chosen) => chosen.categoryShare(category.id));
  // Only a Category of Words has a part: a Subcategory and a Category of Corrections are all in or out.
  const whole = place === 'in' || place === 'last' ? 'all' : 'none';
  const share = of === 'word' && subcategoryId === undefined ? categoryShare : whole;
  const name = (subcategory ?? category).displayName;
  return {
    cards: listed,
    subcategoryCounts,
    retry: reading.status === 'failed' ? reading.retry : undefined,
    share,
    toggleMix: () => {
      // The last one left in stays in, with the Mix screen's reason why; one in in part takes the rest.
      if (place === 'last' && share === 'all') {
        showToast({ message: lastCategoryHint[of] });
        return;
      }
      const want = share !== 'all';
      showToast({ message: fill(want ? toasts.added : toasts.removed, { name }), brief: true });
      // A choice that could not be kept goes back, and is logged.
      void keep(
        'the Mix',
        makeChange(() =>
          subcategoryId === undefined
            ? chosenMix.chooseCategory(of, category.id, want)
            : chosenMix.chooseSubcategory(category.id, subcategoryId, want),
        ),
      );
    },
    // The Entry route of Search opens the card through `entryCard`, with the way back named.
    openEntry: (entryId) => {
      if (of === 'word' && categoryFeed) {
        openScreen(listFeedHref(`/category-feed/${category.id}`, entryId, subcategoryId));
        return;
      }
      openEntryScreen(entryId, `/search/${entryId}?back=${encodeURIComponent(name)}`);
    },
  };
}
