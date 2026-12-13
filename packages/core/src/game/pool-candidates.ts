import type { Idiom, Word } from '@slovo/contracts';

import type { Random } from '../ports';
import {
  createTextComparison,
  type TextComparison,
  type TextComparisonEdition,
} from '../text/text-comparison';
import {
  distractorOrder,
  holdsRootOf,
  lengthsFit,
  looksAlike,
  nearlySame,
  sharesRoot,
} from './distractors';
import { areSynonyms } from './guess-word';
import { idiomDistractorOrder, playsIdiomMeaning } from './idiom-meaning-mode';
import { inGames } from '../entries/in-games';

/**
 * The candidates for a Word's or an Idiom's Distractor pool, a window of
 * `count` after the first `skip`, by the Core's own order (ADR 0232): for a
 * Word, the other live Words of its part of speech by `distractorOrder`,
 * never a homonym or a synonym; for an Idiom, the other live Idioms that play
 * Idiom Meaning, by its order. Neither ever offers one that stands out by its
 * form beside the asked Entry (`wordFormFits`, `meaningsFit`). `write-pools` offers them to its writer, so a
 * pool starts from what the games would draw without one. One `random` for
 * every window of an Entry gives the same order each time it is asked.
 */
export function poolCandidates({
  asked,
  entries,
  edition,
  random,
  skip,
  count,
}: {
  readonly asked: Word | Idiom;
  /** Every Entry of the Edition, of any kind, the asked one among them. */
  readonly entries: readonly (Word | Idiom)[];
  readonly edition: TextComparisonEdition;
  readonly random: Random;
  readonly skip: number;
  readonly count: number;
}): readonly (Word | Idiom)[] {
  const order =
    asked.kind === 'word'
      ? wordOrder(asked, entries, edition, random)
      : idiomOrder(asked, entries, edition, random);
  const window: (Word | Idiom)[] = [];
  let place = 0;
  for (const candidate of order) {
    if (place >= skip + count) break;
    if (place >= skip) window.push(candidate);
    place += 1;
  }
  return window;
}

/** What every window of one run reads: its comparison and its live Words and Idioms. */
interface Prepared {
  readonly edition: TextComparisonEdition;
  readonly comparison: TextComparison;
  readonly words: readonly Word[];
  readonly idioms: readonly Idiom[];
}

/**
 * Prepared once per list of Entries, as a run asks for a window of each of
 * its thousands of Entries from the same list: one comparison and one list
 * of each kind keep `distractorOrder`'s grouping from being redone per call.
 */
const prepared = new WeakMap<readonly (Word | Idiom)[], Prepared>();

function preparedOf(entries: readonly (Word | Idiom)[], edition: TextComparisonEdition): Prepared {
  const kept = prepared.get(entries);
  if (kept?.edition === edition) return kept;
  const fresh: Prepared = {
    edition,
    comparison: createTextComparison(edition),
    words: entries.filter(
      (entry): entry is Word => entry.kind === 'word' && !entry.retired && inGames(entry),
    ),
    idioms: entries.filter(
      (entry): entry is Idiom =>
        entry.kind === 'idiom' && !entry.retired && inGames(entry) && playsIdiomMeaning(entry),
    ),
  };
  prepared.set(entries, fresh);
  return fresh;
}

function wordOrder(
  asked: Word,
  entries: readonly (Word | Idiom)[],
  edition: TextComparisonEdition,
  random: Random,
): Iterable<Word> {
  const { comparison, words } = preparedOf(entries, edition);
  const unfit = (other: Word) =>
    other.id === asked.id ||
    comparison.same(other.lemma, asked.lemma, 'typedAnswer') ||
    areSynonyms(comparison, asked, other) ||
    !wordFormFits(comparison, asked, other);
  return distractorOrder(asked, words, random, comparison, unfit);
}

function idiomOrder(
  asked: Idiom,
  entries: readonly (Word | Idiom)[],
  edition: TextComparisonEdition,
  random: Random,
): Iterable<Idiom> {
  const { comparison, idioms } = preparedOf(entries, edition);
  const others = idioms.filter(
    (other) => other.id !== asked.id && meaningsFit(comparison, asked, other),
  );
  return idiomDistractorOrder(asked, others, random);
}

/** The most times longer one Lemma may be than the other beside it (measured on 7 208 judged options, 11.12). */
const LEMMA_LENGTH_TIMES = 2;

/** Whether a Definition ends as a sentence does, so its last mark never sets an option apart. */
const endsAsSentence = (text: string): boolean => /[.!?…]$/u.test(text.trimEnd());

/**
 * Whether a candidate's meaning sits beside the asked one's without standing
 * out (the Distractor algorithm, step 4): the same last mark, a like length
 * (`lengthsFit`, as every Round asks), and never one that reads as the same.
 */
function meaningsFit(
  comparison: TextComparison,
  asked: Word | Idiom,
  other: Word | Idiom,
): boolean {
  return (
    endsAsSentence(asked.primaryDefinition) === endsAsSentence(other.primaryDefinition) &&
    lengthsFit(asked.primaryDefinition, other.primaryDefinition) &&
    !nearlySame(comparison, asked.primaryDefinition, other.primaryDefinition)
  );
}

/**
 * Whether a candidate Word sits beside the asked one in both games a pool
 * plays: its meaning fits (`meaningsFit`); its Lemma is at most twice as long
 * or as short; and it is neither of the asked Word's root nor like it, nor is
 * the root in its Definition, as the Rounds shun them too.
 */
function wordFormFits(comparison: TextComparison, asked: Word, other: Word): boolean {
  const [shorter, longer] = [asked.lemma.length, other.lemma.length].sort((a, b) => a - b);
  return (
    meaningsFit(comparison, asked, other) &&
    (longer ?? 0) <= LEMMA_LENGTH_TIMES * (shorter ?? 0) &&
    !sharesRoot(comparison, asked.lemma, other.lemma) &&
    !looksAlike(comparison, asked.lemma, other.lemma) &&
    !holdsRootOf(comparison, other.primaryDefinition, asked.lemma)
  );
}
