import type { GoalReachedWord } from '@slovo/core';

import { useComposition } from '../composition';
import { useSubscribed } from '../opening';

/**
 * The Lemmas of the Words «Ціль дня виконано!» names that History still
 * holds, kept up to date: a card already in the Feed names none once History
 * is cleared.
 */
export function useGoalReachedLemmas(words: readonly GoalReachedWord[]): readonly string[] {
  const list = useSubscribed(useComposition().history, (history) => history.list);
  return words.flatMap(({ entryId, lemma }) =>
    list.some((entry) => entry.entryId === entryId) ? [lemma] : [],
  );
}
