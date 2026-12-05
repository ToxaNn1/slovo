import type { Word } from '@slovo/contracts';

import { keptPerEntry } from '../../kept-per-entry';
import type { Random } from '../../ports';
import { shuffled } from '../../shuffled';
import type { TextComparison } from '../../text/text-comparison';
import { ENDING_LETTERS, sharedEnding } from './letters';
import { optionsOf, pickDistractors, ROUND_OPTIONS, type Offer, type PickedOptions } from './pick';

export { correctionOptions } from './correction-fit';
export { optionsOf, pickDistractors, ROUND_OPTIONS, type Offer, type PickedOptions } from './pick';
export { standardFormOf } from './standard-form';
export type { DistractorTraits } from './grammar';

/**
 * The options of a pick: the right one and `count` Distractors drawn from
 * the candidates in their order (see `pickDistractors`), each Distractor
 * its candidate's value; nothing with fewer.
 */
export function pickOptions<T>(
  right: T,
  candidates: Iterable<T>,
  {
    keyOf,
    ruledOutBy,
    taken,
    count = ROUND_OPTIONS - 1,
  }: {
    readonly keyOf: (value: T) => string;
    readonly ruledOutBy?: (value: T) => string;
    readonly taken?: Iterable<string>;
    readonly count?: number;
  },
  random: Random,
): PickedOptions<T> | undefined {
  function* groups(): Generator<readonly (Offer & { readonly value: T })[]> {
    for (const value of candidates)
      yield [
        ruledOutBy === undefined
          ? { key: keyOf(value), value }
          : { key: keyOf(value), ruledOutBy: ruledOutBy(value), value },
      ];
  }
  const picked = pickDistractors(keyOf(right), groups(), {
    count,
    ...(taken === undefined ? {} : { taken }),
  });
  return optionsOf(
    right,
    picked.map(({ value }) => value),
    random,
    count,
  );
}

/**
 * The items, those whose text ends more like `ending` first, over its last
 * three letters, those of a higher `stepOf` behind all of a lower one, an
 * item with no text behind those of its step, random within a tier. Both
 * texts are compared as given, so the caller passes them in lower case.
 */
export function byEnding<T>(
  items: readonly T[],
  ending: string,
  endingOf: (item: T) => string | undefined,
  random: Random,
  stepOf: (item: T) => number = () => 0,
): T[] {
  return byFit(
    items,
    (item) => {
      const text = endingOf(item);
      return (
        stepOf(item) * (ENDING_LETTERS + 1) +
        (text === undefined ? ENDING_LETTERS + 1 : ENDING_LETTERS - sharedEnding(ending, text))
      );
    },
    random,
  );
}

/**
 * The items, those of a lower tier first, each tier in a random order. It
 * buckets the items by their tier instead of sorting them, so a long list
 * costs one pass.
 */
function byFit<T>(items: readonly T[], tierOf: (item: T) => number, random: Random): T[] {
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

/** What the Word fit reads of the Edition's text comparison. */
export type WordFitComparison = Pick<TextComparison, 'isReflexive' | 'lowerCase'>;

/** A Word's Lemma in lower case and whether it is reflexive, read once per Word. */
const lemmaOf = keptPerEntry((comparison: WordFitComparison, word: Word) => ({
  lowerCase: comparison.lowerCase(word.lemma),
  reflexive: comparison.isReflexive(word.lemma),
}));

/**
 * How many of the answer's number, aspect and reflexivity the other Word
 * misses: a plural-only noun meets plural-only ones; a verb meets one of its
 * aspect, a verb of both aspects or of none named meeting either; a verb
 * meets one as reflexive as itself, by the Edition's reflexive endings.
 */
function formMisses(answer: Word, other: Word, comparison: WordFitComparison): number {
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
    Number(isVerb && lemmaOf(comparison, answer).reflexive !== lemmaOf(comparison, other).reflexive)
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
export function distractorOrder(
  answer: Word,
  others: readonly Word[],
  random: Random,
  comparison: WordFitComparison,
): Word[] {
  const ending = lemmaOf(comparison, answer).lowerCase;
  /** The tiers one form missed spans: every gender and ending tier below it. */
  const formTier = 2 * (ENDING_LETTERS + 1);
  return byFit(
    others.filter((word) => word.partOfSpeech === answer.partOfSpeech),
    (word) =>
      formMisses(answer, word, comparison) * formTier +
      (word.gender === answer.gender ? 0 : ENDING_LETTERS + 1) +
      ENDING_LETTERS -
      sharedEnding(ending, lemmaOf(comparison, word).lowerCase),
    random,
  );
}
