import { learningWithOwnWords, type LearningItem } from '@slovo/core';
import { useMemo } from 'react';

import { useComposition } from '../composition';
import { useSubscribed } from '../opening';
import { useOwnWordList } from './own-words';

/**
 * The Entries and the Own Words the reader is learning, the next Review
 * first, each with how many local days until it, kept up to date with every
 * Knowledge Mark and every new local day. No Entries with the knowledge
 * Feature Switch off, and no Own Words with theirs off.
 */
export function useLearningList(): readonly LearningItem[] {
  const entries = useSubscribed(useComposition().knowledge, ({ state }) => state.learning);
  const ownWords = useOwnWordList();
  return useMemo(() => learningWithOwnWords(entries, ownWords), [entries, ownWords]);
}

/** How many of them there are, kept up to date: redraws only when the count changes. */
export function useLearningCount(): number {
  const { knowledge, ownWords } = useComposition();
  const entries = useSubscribed(knowledge, ({ state }) => state.learning.length);
  const words = useSubscribed(ownWords, ({ list }) => learningWithOwnWords([], list).length);
  return entries + words;
}
