import { parseNonStandardExample, parseStandardExample, type Correction } from '@slovo/contracts';

import { correctionOptions } from './distractors';
import type { GameMode, RoundOption, TextRange } from './game-mode';
import type { TextComparison } from '../text/text-comparison';

const optionOf = (text: string): RoundOption => ({ text, stressedVowels: [] });

/**
 * Whether the mode plays the Correction: a stress trap's forms differ only in
 * their Stress marks, so a Round would be trivial and a Distractor would give
 * the Round away.
 */
export const plays = (correction: Correction): boolean =>
  correction.correctionType !== 'wrongStress';

/** A sentence with its marks left out, and the range its marked form spans, if it marks one. */
export interface MarkedSentence {
  readonly text: string;
  /** From the first marked part to the end of the last; nothing when the sentence marks no form. */
  readonly range: TextRange | undefined;
  /** How many parts the form is marked in. */
  readonly parts: number;
}

/** The sentence its pieces make, and the range from its first marked piece to the end of its last. */
function sentenceOf(pieces: readonly { marked: boolean; text: string }[]): MarkedSentence {
  let text = '';
  let start: number | undefined;
  let end = 0;
  let parts = 0;
  for (const piece of pieces) {
    if (piece.marked) {
      start ??= text.length;
      end = text.length + piece.text.length;
      parts += 1;
    }
    text += piece.text;
  }
  return { text, range: start === undefined ? undefined : { start, end }, parts };
}

/**
 * A Correction's «people often say» sentence as a Round shows it, its marks
 * left out, and the range of its non-standard form: the part the content
 * marks, inflected as the sentence holds it, or, in a sentence that marks
 * nothing, the non-standard form as written found at word edges.
 */
export function nonStandardSentenceOf(
  correction: Correction,
  comparison: TextComparison,
): MarkedSentence {
  const text = correction.examplePair.nonStandard;
  const parsed = parseNonStandardExample(text);
  if (parsed.kind === 'marked')
    return sentenceOf(
      parsed.segments.map((segment) => ({
        marked: segment.kind === 'nonStandardForm',
        text: segment.text,
      })),
    );
  const range = comparison.find(text, correction.nonStandardForm, { toWordEdges: true });
  return { text, range, parts: range === undefined ? 0 : 1 };
}

/** A Correction's standard example sentence, its marks left out, and the range of its marked standard form. */
export function standardSentenceOf(correction: Correction): MarkedSentence {
  const text = correction.examplePair.standard;
  const parsed = parseStandardExample(text);
  if (parsed.kind === 'broken') return { text, range: undefined, parts: 0 };
  return sentenceOf(
    parsed.segments.map((segment) => ({
      marked: segment.kind === 'standardForm',
      text: segment.text,
    })),
  );
}

/**
 * «Обери правильне», the Core's Correction mode, on when the Edition turns
 * Corrections on: a Round shows a Correction's «people often say» sentence,
 * its non-standard form highlighted as the content marks it (found as
 * written in a sentence that marks nothing, see `nonStandardSentenceOf`), and
 * four options, the right standard form and three Distractors: the
 * Correction's own when it has them, else other Corrections' standard forms
 * as the Distractor fit offers them (see `correctionOptions`).
 * It asks about no stress trap and offers none. Its sheet shows the right
 * option and the Correction's explanation.
 */
export const correctionMode: GameMode = {
  id: 'correction',
  group: 'meaning',
  // A sentence and the forms to put in it read in one weight, whatever their length (board g5).
  presentation: { questionFace: 'text', optionFace: 'text' },
  entryKind: 'correction',
  isOn: (edition) => edition.isFeatureEnabled('gameCorrection'),
  buildRound({ answer, eligible, random, edition, comparison }) {
    if (answer.kind !== 'correction' || !plays(answer)) return undefined;
    const picked = correctionOptions({
      answer,
      others: eligible.filter(
        (entry): entry is Correction =>
          entry.kind === 'correction' && entry.id !== answer.id && plays(entry),
      ),
      random,
      comparison,
      traits: edition.languageTraits,
    });
    if (picked === undefined) return undefined;
    const { options, keys, correct } = picked;
    const right = options[correct] ?? '';
    const { text: prompt, range: highlight } = nonStandardSentenceOf(answer, comparison);
    return {
      form: 'pick',
      prompt,
      ...(highlight === undefined ? {} : { highlight }),
      options: options.map(optionOf),
      keys,
      correct,
      sheet: { answer: optionOf(right), example: undefined, explanation: answer.explanation },
    };
  },
};
