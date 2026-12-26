import type { SynonymRow, Word } from '@slovo/contracts';

import { definitionAmongSeveral } from '../entries/definition-among-several';
import { optionsOf, pickDistractors } from '../game/distractors';
import { QUIZ_MEANINGS, type MeaningQuiz } from '../knowledge/meaning-quiz';
import type { Random } from '../ports';
import { shuffled } from '../shuffled';
import type { TextComparison } from '../text/text-comparison';
import { nearOwnWord } from '../own-words/near-own-word';
import type { OwnWord } from '../own-words/own-words';

/**
 * The quiz of an Own Word: its meaning and two of the `words` of its part of
 * speech, of any for «Інше», in the order `random` gives. A Word is left out
 * when it may be the Own Word's synonym (see `nearOwnWord`) or has the same
 * meaning. Nothing when no two are left.
 */
export function ownWordQuiz(
  own: OwnWord,
  words: readonly Word[],
  synonymRows: readonly SynonymRow[],
  random: Random,
  comparison: Pick<TextComparison, 'key'>,
): MeaningQuiz | undefined {
  const keyOf = (text: string) => comparison.key(text, 'definition');
  const mayBeSynonym = nearOwnWord(own, synonymRows, comparison);
  const offers = function* () {
    const fitting = words.filter(
      (word) => own.partOfSpeech === 'other' || word.partOfSpeech === own.partOfSpeech,
    );
    for (const word of shuffled(fitting, random)) {
      if (mayBeSynonym(word)) continue;
      const shown = definitionAmongSeveral(word);
      yield [{ key: keyOf(shown), ruledOutBy: keyOf(word.primaryDefinition), shown }];
    }
  };
  const picked = pickDistractors(keyOf(own.meaning), offers(), { count: QUIZ_MEANINGS - 1 });
  const chosen = optionsOf(
    own.meaning,
    picked.map(({ shown }) => shown),
    random,
    QUIZ_MEANINGS - 1,
  );
  return chosen === undefined ? undefined : { meanings: chosen.options, right: chosen.correct };
}
