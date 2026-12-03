import type { Word } from '@slovo/contracts';

import type { Random } from '../ports';
import { keptPerEntry } from '../kept-per-entry';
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
 * What the Edition's text comparison tells of a Lemma's form, declared here so
 * `entries` never imports `text`, which reads the Stress mark from `entries`.
 */
interface FormTraits {
  /** Whether the Lemma ends in one of the Edition's reflexive endings. */
  isReflexive(lemma: string): boolean;
  /** The text in lower case by the Edition's locale. */
  lowerCase(text: string): string;
}

/** A Word's Lemma in lower case and whether it is reflexive, read once per Word. */
const lemmaOf = keptPerEntry((traits: FormTraits, word: Word) => ({
  lowerCase: traits.lowerCase(word.lemma),
  reflexive: traits.isReflexive(word.lemma),
}));

/**
 * How many of the answer's number, aspect and reflexivity the other Word
 * misses: a plural-only noun meets plural-only ones; a verb meets one of its
 * aspect, a verb of both aspects or of none named meeting either; a verb
 * meets one as reflexive as itself, by the Edition's reflexive endings.
 */
function formMisses(answer: Word, other: Word, traits: FormTraits): number {
  const pluralOnly = (word: Word) => word.gender === 'plural-only';
  const aspectFits =
    answer.aspect === undefined ||
    other.aspect === undefined ||
    answer.aspect === 'both' ||
    other.aspect === 'both' ||
    answer.aspect === other.aspect;
  const isVerb = answer.partOfSpeech === 'verb';
  return (
    Number(pluralOnly(answer) !== pluralOnly(other)) +
    Number(!aspectFits) +
    Number(isVerb && lemmaOf(traits, answer).reflexive !== lemmaOf(traits, other).reflexive)
  );
}

/**
 * The Words a Distractor may be, best first, so a reader can't reject one by
 * its form: only the Words of the answer's part of speech, never another;
 * among them those that miss fewer of its number, aspect and reflexivity
 * first (`formMisses`), then those of its `gender` (nouns), then those whose
 * Lemma shares more of its last three letters (in lower case), random within
 * a tier.
 */
export const distractorOrder = (
  answer: Word,
  others: readonly Word[],
  random: Random,
  traits: FormTraits,
): Word[] => {
  const ending = lemmaOf(traits, answer).lowerCase;
  /** The tiers one form missed spans: every gender and ending tier below it. */
  const formTier = 2 * (ENDING_LETTERS + 1);
  return byFit(
    others.filter((word) => word.partOfSpeech === answer.partOfSpeech),
    (word) =>
      formMisses(answer, word, traits) * formTier +
      (word.gender === answer.gender ? 0 : ENDING_LETTERS + 1) +
      ENDING_LETTERS -
      sharedEnding(ending, lemmaOf(traits, word).lowerCase, ENDING_LETTERS),
    random,
  );
};

/**
 * Whether two texts are a few letters apart at most, swapped, added or left
 * out: one letter in every four of the longer text, at least one
 * («невдача», «невдаха»; «невдачею», «невдахою»). Two options that close read
 * as one, so a Round offers them together only when nothing else is left. It
 * compares the letters as given, so the caller passes both as Comparison Keys.
 */
export function nearlyAlike(one: string, other: string): boolean {
  const most = Math.max(1, Math.floor(Math.max(one.length, other.length) / 4));
  if (Math.abs(one.length - other.length) > most) return false;
  let previous = Array.from({ length: other.length + 1 }, (_, index) => index);
  for (let row = 1; row <= one.length; row += 1) {
    const current = [row];
    for (let column = 1; column <= other.length; column += 1)
      current.push(
        Math.min(
          (previous[column] ?? 0) + 1,
          (current[column - 1] ?? 0) + 1,
          (previous[column - 1] ?? 0) + (one[row - 1] === other[column - 1] ? 0 : 1),
        ),
      );
    previous = current;
  }
  return (previous[other.length] ?? 0) <= most;
}
