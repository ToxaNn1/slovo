import type { Word } from '@slovo/contracts';

import type { Random } from '../ports';
import {
  createTextComparison,
  type TextComparison,
  type TextComparisonEdition,
} from '../text/text-comparison';
import { distractorOrder } from './distractors';
import { poolFirst } from './distractors/pool';
import { areSynonyms } from './guess-word';
import { wordMeaningRound } from './word-meaning';

/** What the lead games would offer beside a Word, for a check of new Words before they are added. */
export interface WordGameOptions {
  /** The Lemmas «Вгадай слово» draws as Distractors, at most three, best first. */
  readonly guessWord: readonly string[];
  /** The other Definitions «Значення слова» shows beside the Word's; undefined when it cannot ask the Word. */
  readonly wordMeaning: readonly string[] | undefined;
}

interface OptionsAsk {
  readonly word: Word;
  /** Every Eligible Word, the Word among them. */
  readonly eligible: readonly Word[];
  readonly random: Random;
}

/**
 * The Lemmas «Вгадай слово» draws beside the Word: `WordGameOptions.guessWord`
 * alone. A caller that asks for many Words passes one `comparison`, which keeps
 * what it has read of each Word.
 */
export function guessWordOptions({
  word,
  eligible,
  comparison,
  random,
}: OptionsAsk & { readonly comparison: TextComparison }): string[] {
  const offered = (other: Word): other is Word =>
    other.id !== word.id &&
    !comparison.same(other.lemma, word.lemma, 'typedAnswer') &&
    !areSynonyms(comparison, word, other);
  const order = distractorOrder(word, eligible, random, comparison, (other) => !offered(other));
  const guessWord: string[] = [];
  for (const other of poolFirst(word, eligible, offered, order, random)) {
    if (!guessWord.includes(other.lemma)) guessWord.push(other.lemma);
    if (guessWord.length === 3) break;
  }
  return guessWord;
}

/**
 * The options the games give a Word among the eligible Words, by the Core's
 * own Distractor order and Word Meaning Round, the Word's Distractor pool
 * first (ADR 0232): never a homonym's nor a synonym's Lemma, never another
 * part of speech. A new Word that would stand
 * among options with the wrong endings, or as a silly answer, shows here.
 */
export function wordGameOptions({
  word,
  eligible,
  edition,
  random,
}: OptionsAsk & { readonly edition: TextComparisonEdition }): WordGameOptions {
  const comparison = createTextComparison(edition);
  const guessWord = guessWordOptions({ word, eligible, comparison, random });
  const meaning = wordMeaningRound({ answer: word, eligible, random, comparison });
  const wordMeaning = meaning?.options
    .filter((_, index) => index !== meaning.correct)
    .map(({ text }) => text);
  return { guessWord, wordMeaning };
}
