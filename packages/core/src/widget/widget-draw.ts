import type { Category, WidgetSnapshot, Word } from '@slovo/contracts';

import type { Random } from '../ports';
import { shuffled } from '../shuffled';

/**
 * How many Eligible Entries the mode of all Entries carries. iOS stops a widget
 * that takes over about 30 MB, and reading the whole Language Pack (19 700
 * Entries, 10 MB) takes over 40; this many take about 5. The widget shows at
 * most 288 a day, and every write draws others.
 */
export const WIDGET_ALL_ENTRIES_LIMIT = 1000;

type WidgetCategories = NonNullable<WidgetSnapshot['categories']>;

/** The ids of at most `WIDGET_ALL_ENTRIES_LIMIT` of the Entries, drawn at random and kept in their order. */
export function drawn(ids: readonly string[], random: Random): string[] {
  if (ids.length <= WIDGET_ALL_ENTRIES_LIMIT) return [...ids];
  const kept = new Set(shuffled(ids, random).slice(0, WIDGET_ALL_ENTRIES_LIMIT));
  return ids.filter((id) => kept.has(id));
}

/**
 * The draw of Category mode: as many Entries as `drawn` keeps, but every
 * Word Category with Eligible Words first gets its equal share of them, or
 * all its Words when they are fewer, at random; the rest are drawn from
 * every other Eligible Entry. So a small Word Category is never left empty
 * by the draw. With it, each Word Category that has a drawn Word, in the
 * Language Pack's order, with its drawn Words in the Entries' order.
 */
export function drawnByCategory({
  ids,
  words,
  categories,
  random,
}: {
  /** The id of every Eligible Entry, in the order the widget lists them. */
  ids: readonly string[];
  /** Every Eligible Word, in the same order. */
  words: readonly Word[];
  /** The Word Categories of the Language Pack, in its order. */
  categories: readonly Category[];
  random: Random;
}): { allEntries: string[]; categories: WidgetCategories } {
  const wordIdsOf = new Map<string, string[]>();
  for (const { id, categoryId } of words) {
    const listed = wordIdsOf.get(categoryId);
    if (listed === undefined) wordIdsOf.set(categoryId, [id]);
    else listed.push(id);
  }
  const withWords = categories.flatMap(({ id, displayName }) => {
    const wordIds = wordIdsOf.get(id);
    return wordIds === undefined ? [] : [{ id, name: displayName, wordIds }];
  });
  const kept = new Set<string>();
  if (ids.length <= WIDGET_ALL_ENTRIES_LIMIT) {
    for (const id of ids) kept.add(id);
  } else {
    const share = Math.floor(WIDGET_ALL_ENTRIES_LIMIT / Math.max(withWords.length, 1));
    for (const { wordIds } of withWords) {
      const taken = wordIds.length <= share ? wordIds : shuffled(wordIds, random).slice(0, share);
      for (const id of taken) kept.add(id);
    }
    const others = ids.filter((id) => !kept.has(id));
    const left = WIDGET_ALL_ENTRIES_LIMIT - kept.size;
    for (const id of shuffled(others, random).slice(0, left)) kept.add(id);
  }
  return {
    allEntries: ids.filter((id) => kept.has(id)),
    categories: withWords.flatMap(({ id, name, wordIds }) => {
      const entryIds = wordIds.filter((wordId) => kept.has(wordId));
      return entryIds.length === 0 ? [] : [{ id, name, entryIds }];
    }),
  };
}
