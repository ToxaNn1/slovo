import type { Word } from '@slovo/contracts';

import type { LandingEdition } from './edition';
import { wordsByLetter } from './word-index';

/** What the index navigation shows: every letter and every Category that has Words, with counts. */
export function indexNav(words: readonly Word[], categories: LandingEdition['categories']) {
  const letters = wordsByLetter(words).map(({ letter, words: under }) => ({
    ...letter,
    count: under.length,
  }));
  const counted = categories
    .map((category) => ({
      ...category,
      count: words.filter((word) => word.categoryId === category.id).length,
    }))
    .filter((category) => category.count > 0);
  return { letters, categories: counted };
}
