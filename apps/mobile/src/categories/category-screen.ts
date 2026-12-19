import { fill, type Category } from '@slovo/contracts';
import { buildEntryRow, type CategoryKind, type Composition } from '@slovo/core';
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

/** What a Category's screen draws and does. */
export interface CategoryScreen {
  /**
   * A card per live Entry of the Category, the Known ones first, each group in
   * the Language Pack's order;
   * `undefined` till the first read ends, so nothing counts the Entries before.
   */
  readonly cards: readonly RailBoardCard[] | undefined;
  /** Set once the read failed: reads the Entries again. */
  readonly retry: (() => void) | undefined;
  /** Whether the Category is in the Mix, which reads «У МІКСІ». */
  readonly inMix: boolean;
  /**
   * Puts the Category in the Mix or takes it out, and says so in a toast; the
   * last Category of its list stays in, with the Mix screen's reason why.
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
 * Mix through the Chosen Mix, as «Теми» changes it. Must sit under an
 * `UndoToastProvider`.
 */
export function useCategoryScreen(of: CategoryKind, category: Category): CategoryScreen {
  const { chosenMix } = useComposition();
  const showToast = useUndoToast();
  const openScreen = useOpenScreen();
  const openEntryScreen = useOpenEntry();
  const categoryFeed = useEditionInEffect().isFeatureEnabled('categoryFeed');
  const read = useCallback(
    async (open: Composition) =>
      (await open.categoryEntries(of, category.id)).map((entry) => {
        const row = buildEntryRow(entry);
        return { entryId: row.entryId, row };
      }),
    [of, category.id],
  );
  const reading = useCompositionRead(read, 'Could not read the Entries of a Category');
  const cards = useKnownCards(reading.status === 'ready' ? reading.value : undefined);
  const listed = useMemo(
    () => cards && [...cards.filter((card) => card.known), ...cards.filter((card) => !card.known)],
    [cards],
  );
  // The reader's choice shows at once, and the Mix keeps it once the taps settle (owner 15.11).
  const place = useSubscribed(chosenMix, (chosen) => chosen.categoryPlace(of, category.id));
  const inMix = place === 'in' || place === 'last';
  const name = category.displayName;
  return {
    cards: listed,
    retry: reading.status === 'failed' ? reading.retry : undefined,
    inMix,
    toggleMix: () => {
      // The last Category of its list stays in, with the Mix screen's reason why.
      if (place === 'last') {
        showToast({ message: lastCategoryHint[of] });
        return;
      }
      const want = !inMix;
      showToast({ message: fill(want ? toasts.added : toasts.removed, { name }), brief: true });
      // A choice that could not be kept goes back, and is logged.
      void keep('the Mix', chosenMix.chooseCategory(of, category.id, want));
    },
    // The Entry route of Search opens the card through `entryCard`, with the way back named.
    openEntry: (entryId) => {
      if (of === 'word' && categoryFeed) {
        openScreen(listFeedHref(`/category-feed/${category.id}`, entryId));
        return;
      }
      openEntryScreen(entryId, `/search/${entryId}?back=${encodeURIComponent(name)}`);
    },
  };
}
