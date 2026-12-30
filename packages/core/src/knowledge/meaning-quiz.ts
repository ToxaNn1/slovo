import type { Word } from '@slovo/contracts';

import { definitionAmongSeveral } from '../entries/definition-among-several';
import type { Random } from '../ports';
import { distractorOrder, optionsOf, pickDistractors, poolFirst } from '../game/distractors';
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

/**
 * A quiz and the key of each meaning, in the same order, which Analytics name
 * a meaning by and the reader never sees: the id of the Word it is of.
 */
export interface KeyedMeaningQuiz {
  readonly quiz: MeaningQuiz;
  readonly keys: readonly string[];
}

/** The meanings of a quiz. */
export const QUIZ_MEANINGS = 3;

/**
 * The quiz of `word` over the `others` Words, in the order `random` gives,
 * and the id of the Word of each meaning:
 * its meaning and the first two distinct meanings of other Words of its part
 * of speech, never another, in the order `distractorOrder` gives; a homonym's never, since the quiz shows the one
 * Lemma. Each Word shows its Short Definition, or its primary Definition when
 * it has none, the right meaning and the Distractors alike (ADR 0211).
 * Meanings are distinct by the Comparison Key for a Definition of the text
 * shown, and no Distractor is a Word whose primary Definition is the asked
 * Word's own or the text it shows. A Word with a Distractor pool takes them
 * from the pool first, at random (see `poolFirst`, ADR 0232). Nothing when
 * the others have no two such meanings. The others may hold `word` itself,
 * which its own Lemma rules out: a caller asking many Words passes one list.
 */
export function meaningQuiz(
  word: Word,
  others: readonly Word[],
  random: Random,
  comparison: Pick<TextComparison, 'key' | 'isReflexive' | 'lowerCase'>,
): KeyedMeaningQuiz | undefined {
  const keyOf = (meaning: string) => comparison.key(meaning, 'definition');
  const right = definitionAmongSeveral(word);
  const offered = (other: Word): other is Word => other.lemma !== word.lemma;
  const offers = function* () {
    // The others whole, never a list made per Word: their grouping is kept per list (`distractorOrder`).
    const order = distractorOrder(word, others, random, comparison, (other) => !offered(other));
    for (const other of poolFirst(word, others, offered, order, random)) {
      const shown = definitionAmongSeveral(other);
      yield [
        { key: keyOf(shown), ruledOutBy: keyOf(other.primaryDefinition), shown, id: other.id },
      ];
    }
  };
  const picked = pickDistractors(keyOf(right), offers(), {
    taken: [keyOf(word.primaryDefinition)],
    count: QUIZ_MEANINGS - 1,
  });
  const chosen = optionsOf(
    { shown: right, id: word.id },
    picked.map(({ shown, id }) => ({ shown, id })),
    random,
    QUIZ_MEANINGS - 1,
  );
  if (chosen === undefined) return undefined;
  return {
    quiz: { meanings: chosen.options.map(({ shown }) => shown), right: chosen.correct },
    keys: chosen.options.map(({ id }) => id),
  };
}
