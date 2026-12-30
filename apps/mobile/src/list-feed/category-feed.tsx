import type { Category, Subcategory } from '@slovo/contracts';
import { categoryFeedPage, type Composition } from '@slovo/core';
import { useCallback } from 'react';

import { editionStrings } from '../edition/edition';
import { subcategoryIdOf } from '../categories/category-screen';
import { ListFeedScreen, type ListFeedRead } from './list-feed';

/** The live Words of a Category, or of its Subcategory alone, in the Language Pack's order, opened on `from`. */
async function readWords(
  composition: Composition,
  category: Category,
  subcategory: Subcategory | undefined,
  from: string,
): Promise<ListFeedRead> {
  const entries = await composition.categoryEntries('word', category.id);
  const entryIds = entries
    .filter((entry) => subcategory === undefined || subcategoryIdOf(entry) === subcategory.id)
    .map(({ id }) => id);
  return {
    name: (subcategory ?? category).displayName,
    pageAt: (position) => categoryFeedPage(entryIds, from, position),
  };
}

/**
 * A Category's Feed: the Category's live Words alone, from the
 * Word tapped on its screen on in the Language Pack's order and round again
 * after the last, endlessly, each card's kicker naming its place,
 * «Категорія · Емоції · 2 з 4». An Entry never Seen before becomes Seen after
 * the Feed's dwell, one Seen before stays as it was; its back tile, named
 * for the Category, returns to the Category's screen. With a `subcategory` it
 * is that Subcategory's Feed, of its Words, named for it.
 */
export function CategoryFeedScreen({
  category,
  subcategory,
  from,
}: {
  category: Category;
  subcategory: Subcategory | undefined;
  from: string;
}) {
  const strings = editionStrings.dashboard.category;
  const read = useCallback(
    (open: Composition) => readWords(open, category, subcategory, from),
    [category, subcategory, from],
  );
  return (
    <ListFeedScreen
      read={read}
      failure="Could not read the Words of a Category"
      kicker={subcategory === undefined ? strings.feedKicker : strings.subcategoryFeedKicker}
      testID="category-feed"
      makesSeen
    />
  );
}
