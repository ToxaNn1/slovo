import type { Word } from '@slovo/contracts';

import { definitionAmongSeveral } from '../entries/definition-among-several';
import type { Random } from '../ports';
import { distractorOrder, optionsOf, pickDistractors } from '../game/distractors';
import type { TextComparison } from '../text/text-comparison';

/**
 * A quiz of three meanings, as Yesterday and the Due Quiz ask it: the Word's
 * own Definition and two of other Words, in the order the quiz shows them.
 * Each Word shows its Short Definition, or its primary Definition when it has
 * none (ADR 0211).
 */
export interface MeaningQuiz {
  readonly meanings: readonly string[];
  /** The place of the Word's own meaning among `meanings`. */
  readonly right: number;
}

/** The meanings of a quiz. */
const QUIZ_MEANINGS = 3;

/**
 * The quiz of `word` over the `others` Words, in the order `random` gives:
 * its meaning and the first two distinct meanings of other Words of its part
 * of speech, never another, in the order `distractorOrder` gives; a homonym's never, since the quiz shows the one
 * Lemma. Each Word shows its Short Definition, or its primary Definition when
 * it has none, the right meaning and the Distractors alike (ADR 0211).
 * Meanings are distinct by the Comparison Key for a Definition of the text
 * shown, and no Distractor is a Word whose primary Definition is the asked
 * Word's own or the text it shows. Nothing when the others have no two such
 * meanings.
 */
export function meaningQuiz(
  word: Word,
  others: readonly Word[],
  random: Random,
  comparison: Pick<TextComparison, 'key' | 'isReflexive' | 'lowerCase'>,
): MeaningQuiz | undefined {
  const keyOf = (meaning: string) => comparison.key(meaning, 'definition');
  const right = definitionAmongSeveral(word);
  const candidates = others.filter((other) => other.lemma !== word.lemma);
  const offers = function* () {
    for (const other of distractorOrder(word, candidates, random, comparison)) {
      const shown = definitionAmongSeveral(other);
      yield [{ key: keyOf(shown), ruledOutBy: keyOf(other.primaryDefinition), shown }];
    }
  };
  const picked = pickDistractors(keyOf(right), offers(), {
    taken: [keyOf(word.primaryDefinition)],
    count: QUIZ_MEANINGS - 1,
  });
  const chosen = optionsOf(
    right,
    picked.map(({ shown }) => shown),
    random,
    QUIZ_MEANINGS - 1,
  );
  if (chosen === undefined) return undefined;
  return { meanings: chosen.options, right: chosen.correct };
}
