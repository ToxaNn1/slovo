import type { SynonymRow, Word } from '@slovo/contracts';

import { definitionAmongSeveral } from '../entries/definition-among-several';
import { optionsOf, pickDistractors } from '../game/distractors';
import { QUIZ_MEANINGS, type MeaningQuiz } from '../knowledge/meaning-quiz';
import type { Random } from '../ports';
import { shuffled } from '../shuffled';
import type { TextComparison } from '../text/text-comparison';
import type { OwnWord } from './own-words';

/**
 * The quiz of an Own Word: its meaning and two of the `words` of its part of
 * speech, of any for «Інше», in the order `random` gives. A Word is left out
 * when it may be the Own Word's synonym: when it, a synonym of it or a
 * neighbour of a Synonym Row is the Own Word itself or a word of its meaning.
 * So is a Word with the same meaning. Nothing when no two are left.
 */
export function ownWordQuiz(
  own: OwnWord,
  words: readonly Word[],
  synonymRows: readonly SynonymRow[],
  random: Random,
  comparison: Pick<TextComparison, 'key'>,
): MeaningQuiz | undefined {
  const keyOf = (text: string) => comparison.key(text, 'definition');
  const near = new Set([own.text, ...own.meaning.split(/[^\p{L}\p{M}\p{N}'’ʼ-]+/u)].map(keyOf));
  near.delete('');
  for (const { dominant, members } of synonymRows) {
    const row = [dominant, ...members].map(({ text }) => keyOf(text));
    if (row.includes(keyOf(own.text))) for (const key of row) near.add(key);
  }
  const mayBeSynonym = (word: Word) =>
    [word.lemma, ...word.synonyms].some((text) => near.has(keyOf(text)));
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
