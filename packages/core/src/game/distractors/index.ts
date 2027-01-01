import type { Word } from '@slovo/contracts';

import { keptPerEntry } from '../../kept-per-entry';
import type { Random } from '../../ports';
import type { TextComparison } from '../../text/text-comparison';
import { ENDING_LETTERS, sharedEnding } from './letters';
import { optionsOf, pickDistractors, ROUND_OPTIONS, type Offer, type PickedOptions } from './pick';

export { correctionOptions } from './correction-fit';
export {
  optionsOf,
  ownDistractorKey,
  pickDistractors,
  PICKY_READS,
  ROUND_OPTIONS,
  type PickedOptions,
} from './pick';
export { holdsRootOf, lengthsFit, looksAlike, nearlySame, sharesRoot } from './kinship';
export { sharedEnding } from './letters';
export { poolFirst } from './pool';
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
    shunned,
  }: {
    readonly keyOf: (value: T) => string;
    readonly ruledOutBy?: (value: T) => string;
    readonly taken?: Iterable<string>;
    readonly count?: number;
    /** Whether a candidate is taken only when nothing else is left, beside the Distractors picked so far (see `pickDistractors`). */
    readonly shunned?: (value: T, picked: readonly T[]) => boolean;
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
    ...(shunned === undefined
      ? {}
      : {
          shunned: ({ value }: { readonly value: T }, picked: readonly { readonly value: T }[]) =>
            shunned(
              value,
              picked.map((each) => each.value),
            ),
        }),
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
 * Distractors never shuffles the thousands behind them. With `from` and
 * `below`, only the items of a tier from `from` up to, not including,
 * `below`; with `unfit`, none it names, asked only of the items in that span.
 */
function* byFit<T>(
  items: readonly T[],
  tierOf: (item: T) => number,
  random: Random,
  {
    from = 0,
    below = Infinity,
    unfit,
  }: {
    readonly from?: number;
    readonly below?: number;
    readonly unfit?: ((item: T) => boolean) | undefined;
  } = {},
): Generator<T, void, undefined> {
  const tiers = new Map<number, T[]>();
  for (const item of items) {
    const tier = tierOf(item);
    if (tier < from || tier >= below || unfit?.(item) === true) continue;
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

/** Words grouped by each of the last `ENDING_LETTERS` endings of their Lemma. */
interface WordsByEnding {
  readonly all: Word[];
  readonly byEnding: Map<string, Word[]>;
}

const wordsByEnding = (): WordsByEnding => ({ all: [], byEnding: new Map() });

function addByEnding(group: WordsByEnding, word: Word, lowerCase: string): void {
  group.all.push(word);
  const most = Math.min(ENDING_LETTERS, lowerCase.length);
  for (let letters = 1; letters <= most; letters += 1) {
    const ending = lowerCase.slice(-letters);
    const sharing = group.byEnding.get(ending);
    if (sharing === undefined) group.byEnding.set(ending, [word]);
    else sharing.push(word);
  }
}

/**
 * The Words of a list by their part of speech, in their order, and among
 * those of one by each of the last `ENDING_LETTERS` endings of their Lemma
 * in lower case, both all together and by Category: grouped once for the
 * list, as every Round of a plan draws its Distractors from the same list.
 */
const wordsByForm = keptPerEntry((comparison: WordFitComparison, words: readonly Word[]) => {
  const byPartOfSpeech = new Map<
    string,
    WordsByEnding & { readonly byCategory: Map<string, WordsByEnding> }
  >();
  for (const word of words) {
    let ofPartOfSpeech = byPartOfSpeech.get(word.partOfSpeech);
    if (ofPartOfSpeech === undefined) {
      ofPartOfSpeech = { ...wordsByEnding(), byCategory: new Map() };
      byPartOfSpeech.set(word.partOfSpeech, ofPartOfSpeech);
    }
    let ofCategory = ofPartOfSpeech.byCategory.get(word.categoryId);
    if (ofCategory === undefined) {
      ofCategory = wordsByEnding();
      ofPartOfSpeech.byCategory.set(word.categoryId, ofCategory);
    }
    const { lowerCase } = lemmaOf(comparison, word);
    addByEnding(ofPartOfSpeech, word, lowerCase);
    addByEnding(ofCategory, word, lowerCase);
  }
  return byPartOfSpeech;
});

/** The widest gap of rarity between the answer and a Distractor still close to it. */
const CLOSE_RARITY = 1;

/** The lowest rarity of an answer a Word of rarity 1 is offered for only when nothing else is. */
const RARE_ANSWER = 4;

/** The most of number, aspect and reflexivity one Word can miss of another (`formMisses`). */
const MOST_FORM_MISSES = 3;

/**
 * The Words a Distractor may be, best first, so a reader can't reject one by
 * its form or its topic: only the Words of the answer's part of speech,
 * never another, and none that is `unfit`; among them those that miss fewer
 * of its number, aspect and reflexivity first (`formMisses`), then those of
 * its Category, then those of a rarity at most one away from its own, then
 * those of its `gender` (nouns), then those whose Lemma shares more of its
 * last three letters (in lower case), random within a tier. A Word of rarity
 * 1 comes for an answer of rarity 4 or 5 behind every other Word. Category
 * and rarity only rank, never leave a Word out, so a Round with too few
 * close Words is filled from the next tier. Drawn as it is read, so it is
 * read once.
 *
 * The best tiers, a Word of the answer's form and gender that shares three,
 * two or one last letters with it, are read first from the Words of its
 * Category with that ending, then, past its Category, from all the Words
 * with that ending (`wordsByForm`); the Words of its Category are ranked
 * whole only when a pick reads past the first, and all the Words of its
 * part of speech only when a pick reads past the second. A Word is asked
 * whether it is unfit only when its tier is read. A caller that draws again
 * and again from one list passes the same list each time, and says which
 * Words to leave out with `unfit`.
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
  /** The tiers one gender missed spans: every ending tier below it. */
  const genderTier = ENDING_LETTERS + 1;
  /** The tiers a rarity far off spans: both gender tiers below it. */
  const rarityTier = 2 * genderTier;
  /** The tiers another Category spans: both rarity tiers below it. */
  const categoryTier = 2 * rarityTier;
  /** The tiers one form missed spans: both Category tiers below it. */
  const formTier = 2 * categoryTier;
  /** The tiers a Word of rarity 1 for a rare answer is put behind: every other tier. */
  const commonTier = (MOST_FORM_MISSES + 1) * formTier;
  const tierOf = (word: Word) =>
    Number(answer.rarity >= RARE_ANSWER && word.rarity === 1) * commonTier +
    formMisses(answer, word, comparison) * formTier +
    Number(word.categoryId !== answer.categoryId) * categoryTier +
    Number(Math.abs(word.rarity - answer.rarity) > CLOSE_RARITY) * rarityTier +
    (word.gender === answer.gender ? 0 : genderTier) +
    ENDING_LETTERS -
    sharedEnding(ending, lemmaOf(comparison, word).lowerCase);
  /** The best tiers from `base`, a Word of the answer's form and gender that shares letters, read from `group`'s Words with that ending alone. */
  function* sharingEnding(group: WordsByEnding, base: number): Generator<Word, void, undefined> {
    for (let shared = Math.min(ENDING_LETTERS, ending.length); shared > 0; shared -= 1) {
      const tier = base + ENDING_LETTERS - shared;
      const sharing = group.byEnding.get(ending.slice(-shared));
      if (sharing === undefined) continue;
      yield* byFit(sharing, tierOf, random, { from: tier, below: tier + 1, unfit });
    }
  }
  const ofCategory = ofPartOfSpeech.byCategory.get(answer.categoryId);
  if (ofCategory !== undefined) {
    yield* sharingEnding(ofCategory, 0);
    yield* byFit(ofCategory.all, tierOf, random, {
      from: ENDING_LETTERS,
      below: categoryTier,
      unfit,
    });
  }
  yield* sharingEnding(ofPartOfSpeech, categoryTier);
  yield* byFit(ofPartOfSpeech.all, tierOf, random, {
    from: categoryTier + ENDING_LETTERS,
    unfit,
  });
}
