import type { Word } from '@slovo/contracts';

import { definitionAmongSeveral } from '../entries/definition-among-several';
import type { Random } from '../ports';
import type { TextComparison } from '../text/text-comparison';
import { distractorOrder, optionsOf, pickDistractors } from './distractors';
import type { RoundContent, RoundOption } from './game-mode';
import { areSynonyms, definitionOfEntry } from './guess-word';

/** The stable id analytics name the Word Meaning question by, where a Game Mode has its own. */
export const WORD_MEANING_ID = 'word-meaning';

const optionOf = (text: string): RoundOption => ({ text, stressedVowels: [] });

/**
 * Whether the Word Meaning question may ask the Word: not when the Definition
 * it would show, its Short Definition or else its primary Definition, holds
 * its own Lemma by the Edition's text comparison, which would give the answer
 * away.
 */
export const asksWordMeaning = (word: Word, comparison: TextComparison): boolean =>
  comparison.find(definitionAmongSeveral(word), word.lemma) === undefined;

/**
 * The Round of the Word Meaning question (CONTEXT.md): the Word's
 * Lemma, asked by its meaning (`labelKind` `meaning`), and four Definitions,
 * whole, its own among them. Each Word shows its Short Definition, or its
 * primary Definition when it has none, as the right option and as a
 * Distractor alike (ADR 0211). The three Distractors are of other Eligible
 * Words of its part of speech, never another (`distractorOrder`), never a Word whose primary Definition or shown text is one of this
 * Word's own Definitions, nor a homonym's nor a synonym's, whichever of the
 * two lists the other, no two options with one Comparison Key of the text
 * shown. Nothing when four distinct Definitions cannot be found. Its sheet
 * shows the primary Definition and the Word's first Example, if it has one.
 */
export function wordMeaningRound({
  answer,
  eligible,
  random,
  comparison,
}: {
  answer: Word;
  /** Every Eligible Word, the answer among them: where Distractors come from. */
  eligible: readonly Word[];
  random: Random;
  comparison: TextComparison;
}): Extract<RoundContent, { readonly form: 'pick' }> | undefined {
  const keyOf = (text: string) => comparison.key(text, 'definition');
  const right = definitionAmongSeveral(answer);
  const taken = [answer.primaryDefinition, ...answer.extraDefinitions].map(keyOf);
  // A homonym shares the Lemma and a synonym the meaning, so either's Definition would be right too.
  const others = eligible.filter(
    (word) =>
      word.id !== answer.id &&
      !comparison.same(word.lemma, answer.lemma, 'typedAnswer') &&
      !areSynonyms(comparison, answer, word),
  );
  /** Another Word's shown Definition, ruled out where its primary Definition is one of the answer's. */
  const offers = function* () {
    for (const other of distractorOrder(answer, others, random, comparison)) {
      const shown = definitionAmongSeveral(other);
      yield [
        {
          key: keyOf(shown),
          ruledOutBy: definitionOfEntry(comparison, other),
          shown,
          id: other.id,
        },
      ];
    }
  };
  const picked = pickDistractors(keyOf(right), offers(), { taken });
  const chosen = optionsOf(
    { shown: right, id: answer.id },
    picked.map(({ shown, id }) => ({ shown, id })),
    random,
  );
  if (chosen === undefined) return undefined;
  const { options, correct } = chosen;
  return {
    form: 'pick',
    prompt: answer.lemma,
    labelKind: 'meaning',
    options: options.map(({ shown }) => optionOf(shown)),
    keys: options.map(({ id }) => id),
    correct,
    sheet: { answer: optionOf(answer.primaryDefinition), example: answer.examples[0] },
  };
}
