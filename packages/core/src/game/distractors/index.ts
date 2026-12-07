import type { Word } from '@slovo/contracts';

import { keptPerEntry } from '../../kept-per-entry';
import type { Random } from '../../ports';
import type { TextComparison } from '../../text/text-comparison';
import { ENDING_LETTERS, sharedEnding } from './letters';
import { optionsOf, pickDistractors, ROUND_OPTIONS, type Offer, type PickedOptions } from './pick';

export { correctionOptions } from './correction-fit';
export { optionsOf, pickDistractors, ROUND_OPTIONS, type PickedOptions } from './pick';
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
 * The order is drawn as it is read (see `byFit`), so it is read once.
 */
export function byEnding<T>(
  items: readonly T[],
  ending: string,
  endingOf: (item: T) => string | undefined,
  random: Random,
  stepOf: (item: T) => number = () => 0,
): Generator<T, void, undefined> {
  return byFit(
    items,
    (item) => {
      const text = endingOf(item);
      return (
        stepOf(item) * (ENDING_LETTERS + 2) +
        (text === undefined ? ENDING_LETTERS + 1 : ENDING_LETTERS - sharedEnding(ending, text))
      );
    },
    random,
  );
}

/**
 * The items, those of a lower tier first, each tier in a random order. It
 * buckets the items by their tier instead of sorting them, and draws each
 * next item of a tier only when it is read, so a pick that needs three
 * Distractors never shuffles the thousands behind them. With `tiers`, only
 * the items of a tier from `from` up to, not including, `below`.
 */
function* byFit<T>(
  items: readonly T[],
  tierOf: (item: T) => number,
  random: Random,
  { from = 0, below = Infinity }: { readonly from?: number; readonly below?: number } = {},
): Generator<T, void, undefined> {
  const tiers = new Map<number, T[]>();
  for (const item of items) {
    const tier = tierOf(item);
    if (tier < from || tier >= below) continue;
    const bucket = tiers.get(tier);
    if (bucket === undefined) tiers.set(tier, [item]);
    else bucket.push(item);
  }
  for (const tier of [...tiers.keys()].sort((one, other) => one - other)) {
    const bucket = tiers.get(tier) ?? [];
    // Fisher–Yates from the front: each place is drawn when it is read.
    for (let place = 0; place < bucket.length; place += 1) {
      const left = bucket.length - place;
      const other = place + (left > 1 ? Math.floor(random.next() * left) : 0);
      [bucket[place], bucket[other]] = [bucket[other] as T, bucket[place] as T];
      yield bucket[place] as T;
    }
  }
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
 * The Words of a list by their part of speech, in their order, and among
 * those of one by each of the last `ENDING_LETTERS` endings of their Lemma
 * in lower case: grouped once for the list, as every Round of a plan draws
 * its Distractors from the same list.
 */
const wordsByForm = keptPerEntry((comparison: WordFitComparison, words: readonly Word[]) => {
  const byPartOfSpeech = new Map<
    string,
    { readonly all: Word[]; readonly byEnding: Map<string, Word[]> }
  >();
  for (const word of words) {
    let ofPartOfSpeech = byPartOfSpeech.get(word.partOfSpeech);
    if (ofPartOfSpeech === undefined) {
      ofPartOfSpeech = { all: [], byEnding: new Map() };
      byPartOfSpeech.set(word.partOfSpeech, ofPartOfSpeech);
    }
    ofPartOfSpeech.all.push(word);
    const { lowerCase } = lemmaOf(comparison, word);
    const most = Math.min(ENDING_LETTERS, lowerCase.length);
    for (let letters = 1; letters <= most; letters += 1) {
      const ending = lowerCase.slice(-letters);
      const sharing = ofPartOfSpeech.byEnding.get(ending);
      if (sharing === undefined) ofPartOfSpeech.byEnding.set(ending, [word]);
      else sharing.push(word);
    }
  }
  return byPartOfSpeech;
});

/**
 * The Words a Distractor may be, best first, so a reader can't reject one by
 * its form: only the Words of the answer's part of speech, never another,
 * and none that is `unfit`; among them those that miss fewer of its number,
 * aspect and reflexivity first (`formMisses`), then those of its `gender`
 * (nouns), then those whose Lemma shares more of its last three letters (in
 * lower case), random within a tier. Drawn as it is read, so it is read once.
 *
 * The best tiers, a Word of the answer's form and gender that shares three,
 * two or one last letters with it, are read from the Words with that ending
 * alone (`wordsByForm`); all the Words of its part of speech are ranked, and
 * asked whether they are unfit, only when a pick reads past them. A caller
 * that draws again and again from one list passes the same list each time,
 * and says which Words to leave out with `unfit`.
 */
export function* distractorOrder(
  answer: Word,
  others: readonly Word[],
  random: Random,
  comparison: WordFitComparison,
  unfit?: (word: Word) => boolean,
): Generator<Word, void, undefined> {
  const ofPartOfSpeech = wordsByForm(comparison, others).get(answer.partOfSpeech);
  if (ofPartOfSpeech === undefined) return;
  const ending = lemmaOf(comparison, answer).lowerCase;
  /** The tiers one form missed spans: every gender and ending tier below it. */
  const formTier = 2 * (ENDING_LETTERS + 1);
  const tierOf = (word: Word) =>
    formMisses(answer, word, comparison) * formTier +
    (word.gender === answer.gender ? 0 : ENDING_LETTERS + 1) +
    ENDING_LETTERS -
    sharedEnding(ending, lemmaOf(comparison, word).lowerCase);
  const fit = (words: readonly Word[]) =>
    unfit === undefined ? words : words.filter((word) => !unfit(word));
  for (let shared = Math.min(ENDING_LETTERS, ending.length); shared > 0; shared -= 1) {
    // The one tier of the answer's form and gender that shares exactly as many letters.
    const tier = ENDING_LETTERS - shared;
    const sharing = ofPartOfSpeech.byEnding.get(ending.slice(-shared));
    if (sharing === undefined) continue;
    yield* byFit(fit(sharing), tierOf, random, { from: tier, below: tier + 1 });
  }
  yield* byFit(fit(ofPartOfSpeech.all), tierOf, random, { from: ENDING_LETTERS });
}
