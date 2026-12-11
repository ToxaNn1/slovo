import type { Idiom, Word } from '@slovo/contracts';

import type { Random } from '../ports';
import { createTextComparison, type TextComparisonEdition } from '../text/text-comparison';
import { distractorOrder } from './distractors';
import { areSynonyms } from './guess-word';
import { idiomDistractorOrder, playsIdiomMeaning } from './idiom-meaning-mode';

/**
 * The candidates for a Word's or an Idiom's Distractor pool, a window of
 * `count` after the first `skip`, by the Core's own order (ADR 0232): for a
 * Word, the other live Words of its part of speech by `distractorOrder`,
 * never a homonym or a synonym; for an Idiom, the other live Idioms that play
 * Idiom Meaning, by its order. `write-pools` offers them to its writer, so a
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
      : idiomOrder(asked, entries, random);
  const window: (Word | Idiom)[] = [];
  let place = 0;
  for (const candidate of order) {
    if (place >= skip + count) break;
    if (place >= skip) window.push(candidate);
    place += 1;
  }
  return window;
}

function wordOrder(
  asked: Word,
  entries: readonly (Word | Idiom)[],
  edition: TextComparisonEdition,
  random: Random,
): Iterable<Word> {
  const comparison = createTextComparison(edition);
  const others = entries.filter(
    (other): other is Word =>
      other.kind === 'word' &&
      !other.retired &&
      other.id !== asked.id &&
      !comparison.same(other.lemma, asked.lemma, 'typedAnswer') &&
      !areSynonyms(comparison, asked, other),
  );
  return distractorOrder(asked, others, random, comparison);
}

function idiomOrder(
  asked: Idiom,
  entries: readonly (Word | Idiom)[],
  random: Random,
): Iterable<Idiom> {
  const others = entries.filter(
    (other): other is Idiom =>
      other.kind === 'idiom' && !other.retired && other.id !== asked.id && playsIdiomMeaning(other),
  );
  return idiomDistractorOrder(asked, others, random);
}
