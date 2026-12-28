import { nonStandardSentenceOf, plays } from './correction-mode';
import { standardFormOf } from './distractors';
import type { GameMode } from './game-mode';

/**
 * «Впиши слово», the Core's typed Correction mode, on while the
 * Edition turns Corrections on: a Round shows a Correction's «people often
 * say» sentence, its non-standard form highlighted as «Обери правильне»
 * highlights it, and the reader types the Correction's standard form, compared by
 * its Comparison Key as a typed answer: the standard form as the standard
 * example sentence marks it, in the form the sentence needs, is right and
 * shown as the answer, and so is any of its standard equivalents. It asks
 * about no stress trap, since the comparison ignores Stress marks. Its sheet
 * shows the marked standard form and the Correction's explanation.
 */
export const typeWordMode: GameMode = {
  id: 'type-word',
  group: 'meaning',
  presentation: { head: 'ink', card: 'instead' },
  entryKind: 'correction',
  isOn: (edition) => edition.isFeatureEnabled('gameTypeWord'),
  buildRound({ answer, comparison }) {
    if (answer.kind !== 'correction' || !plays(answer)) return undefined;
    const { text: prompt, range: highlight } = nonStandardSentenceOf(answer, comparison);
    const right = standardFormOf(answer, comparison);
    const alsoRight = answer.standardEquivalents.filter(
      (equivalent) => !comparison.same(equivalent, right, 'typedAnswer'),
    );
    return {
      form: 'typed',
      prompt,
      ...(highlight === undefined ? {} : { highlight }),
      expected: right,
      ...(alsoRight.length === 0 ? {} : { alsoRight }),
      sheet: {
        answer: { text: right, stressedVowels: [] },
        example: undefined,
        explanation: answer.explanation,
      },
    };
  },
};
