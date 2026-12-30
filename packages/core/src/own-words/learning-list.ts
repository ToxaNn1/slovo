import type { LearningEntry } from '../knowledge/knowledge-state';
import type { OwnWord } from './own-words';

/** An Own Word with a Review ahead: one Learned has none. */
export interface LearningOwnWord extends OwnWord {
  readonly daysUntilReview: number;
}

/** A row of the «Вчу» list: an Entry, or an Own Word. */
export type LearningItem =
  | { readonly kind: 'entry'; readonly daysUntilReview: number; readonly entry: LearningEntry }
  | { readonly kind: 'ownWord'; readonly daysUntilReview: number; readonly word: LearningOwnWord };

const hasReview = (word: OwnWord): word is LearningOwnWord => word.daysUntilReview !== undefined;

/** The «Вчу» list: the Entries and the Own Words not yet Learned, the next Review first, Own Words first on a day. */
export function learningWithOwnWords(
  entries: readonly LearningEntry[],
  ownWords: readonly OwnWord[],
): readonly LearningItem[] {
  const items: LearningItem[] = [
    ...ownWords
      .filter(hasReview)
      .map((word) => ({ kind: 'ownWord' as const, daysUntilReview: word.daysUntilReview, word })),
    ...entries.map((entry) => ({
      kind: 'entry' as const,
      daysUntilReview: entry.daysUntilReview,
      entry,
    })),
  ];
  return items.sort((one, other) => one.daysUntilReview - other.daysUntilReview);
}
