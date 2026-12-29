import type { Word } from '@slovo/contracts';

import { definitionAmongSeveral } from '../entries/definition-among-several';
import { renderStress, stressedVowelsOf } from '../entries/stress';
import type { Random } from '../ports';
import type { TextComparison } from '../text/text-comparison';
import {
  distractorOrder,
  holdsRootOf,
  lengthsFit,
  nearlySame,
  optionsOf,
  pickDistractors,
  looksAlike,
  poolFirst,
  sharesRoot,
} from './distractors';
import type { RoundContent, RoundOption } from './game-mode';
import { areSynonyms, definitionOfEntry, picksAsk } from './guess-word';

/** The stable id analytics name the Word Meaning question by, where a Game Mode has its own. */
export const WORD_MEANING_ID = 'word-meaning';

const optionOf = (text: string): RoundOption => ({ text, stressedVowels: [] });

/**
 * Whether the Word Meaning question may ask the Word: one of an open class
 * (see `picksAsk`), and not when the Definition it would show, its Short
 * Definition or else its primary Definition, holds its own Lemma by the
 * Edition's text comparison, or another word of its root (`holdsRootOf`),
 * which would give the answer away (QA 10.12).
 */
export const asksWordMeaning = (word: Word, comparison: TextComparison): boolean => {
  if (!picksAsk(word)) return false;
  const shown = definitionAmongSeveral(word);
  return (
    comparison.find(shown, word.lemma) === undefined && !holdsRootOf(comparison, shown, word.lemma)
  );
};

/**
 * The Round of the Word Meaning question (CONTEXT.md): the Word's
 * Lemma, asked by its meaning (`labelKind` `meaning`), and four Definitions,
 * whole, its own among them. Each Word shows its Short Definition, or its
 * primary Definition when it has none, as the right option and as a
 * Distractor alike (ADR 0211). The three Distractors are of other Eligible
 * Words of its part of speech, never another (`distractorOrder`), never a Word whose primary Definition or shown text is one of this
 * Word's own Definitions, nor a homonym's nor a synonym's, whichever of the
 * two lists the other, no two options with one Comparison Key of the text
 * shown. Only when nothing else is left (QA 10.12), a Definition that reads
 * as the right one or another option's (`nearlySame`), one of a Word whose
 * Lemma shares the answer's root or that holds it, or one whose length stands
 * out against the right one's (`lengthsFit`). Nothing when four distinct
 * Definitions cannot be found. A Word with a Distractor pool takes its
 * Distractors from the pool first, at random (see `poolFirst`, ADR 0232). Its sheet
 * shows the primary Definition and the Word's first Example, if it has one,
 * and names the Word asked for the Game Review.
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
  const offered = (word: Word): word is Word =>
    word.id !== answer.id &&
    !comparison.same(word.lemma, answer.lemma, 'typedAnswer') &&
    !areSynonyms(comparison, answer, word);
  /** Another Word's shown Definition, ruled out where its primary Definition is one of the answer's. */
  const offers = function* () {
    const order = distractorOrder(answer, eligible, random, comparison, (word) => !offered(word));
    for (const other of poolFirst(answer, eligible, offered, order, random)) {
      const shown = definitionAmongSeveral(other);
      yield [
        {
          key: keyOf(shown),
          ruledOutBy: definitionOfEntry(comparison, other),
          shown,
          id: other.id,
          lemma: other.lemma,
        },
      ];
    }
  };
  /**
   * A Definition a reader could take for the right one or another option's, one of a
   * Word of the answer's root or that holds it, or one that stands out by its length.
   */
  const shunned = (offer: { shown: string; lemma: string }, picked: readonly { shown: string }[]) =>
    !lengthsFit(right, offer.shown) ||
    sharesRoot(comparison, answer.lemma, offer.lemma) ||
    looksAlike(comparison, answer.lemma, offer.lemma) ||
    holdsRootOf(comparison, offer.shown, answer.lemma) ||
    [right, ...picked.map(({ shown }) => shown)].some((option) =>
      nearlySame(comparison, option, offer.shown),
    );
  const picked = pickDistractors(keyOf(right), offers(), { taken, shunned });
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
    sheet: {
      asked: { text: renderStress(answer), stressedVowels: stressedVowelsOf(answer) },
      answer: optionOf(answer.primaryDefinition),
      example: answer.examples[0],
    },
  };
}
