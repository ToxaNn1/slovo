import type { Word } from '@slovo/contracts';

import type { Random } from '../ports';
import { shuffled } from '../shuffled';

/**
 * How many letters the two texts share at their ends, up to `letters`: a
 * rough, language-agnostic sign that two words take the same grammatical
 * form. It compares the letters as given, so the caller passes both texts in
 * lower case.
 */
export function sharedEnding(one: string, other: string, letters: number): number {
  const most = Math.min(letters, one.length, other.length);
  let shared = 0;
  while (shared < most && one[one.length - 1 - shared] === other[other.length - 1 - shared]) {
    shared += 1;
  }
  return shared;
}

/**
 * The items, those of a lower tier first, each tier in a random order. It
 * buckets the items by their tier instead of sorting them, so a long list
 * costs one pass.
 */
export function byFit<T>(items: readonly T[], tierOf: (item: T) => number, random: Random): T[] {
  const tiers = new Map<number, T[]>();
  for (const item of items) {
    const tier = tierOf(item);
    const bucket = tiers.get(tier);
    if (bucket === undefined) tiers.set(tier, [item]);
    else bucket.push(item);
  }
  return [...tiers.keys()]
    .sort((one, other) => one - other)
    .flatMap((tier) => shuffled(tiers.get(tier) ?? [], random));
}

/** How many last letters of a word count towards its fit with another's. */
export const ENDING_LETTERS = 3;

/**
 * The Words a Distractor may be, best first, so a reader can't reject one by
 * its form: only the Words of the answer's part of speech, never another;
 * among them those of the answer's `gender` first (nouns; a plural-only noun
 * meets plural-only ones), then those whose Lemma shares more of the answer's
 * last three letters (in lower case), random within a tier.
 */
export const distractorOrder = (answer: Word, others: readonly Word[], random: Random): Word[] => {
  const ending = answer.lemma.toLowerCase();
  return byFit(
    others.filter((word) => word.partOfSpeech === answer.partOfSpeech),
    (word) =>
      (word.gender === answer.gender ? 0 : ENDING_LETTERS + 1) +
      ENDING_LETTERS -
      sharedEnding(ending, word.lemma.toLowerCase(), ENDING_LETTERS),
    random,
  );
};
