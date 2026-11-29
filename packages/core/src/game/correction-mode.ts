import { parseStandardExample, type Correction } from '@slovo/contracts';

import { ROUND_OPTIONS, type GameMode, type RoundOption } from './game-mode';
import { shuffled } from '../shuffled';
import type { TextComparison } from '../text/text-comparison';

const optionOf = (text: string): RoundOption => ({ text, stressedVowels: [] });

/**
 * Whether the mode plays the Correction: a stress trap's forms differ only in
 * their Stress marks, so a Round would be trivial and a Distractor would give
 * the Round away.
 */
export const plays = (correction: Correction): boolean =>
  correction.correctionType !== 'wrongStress';

/** A Correction's main standard equivalent, the Distractor a Round asking about another Correction may offer. */
export const mainEquivalentOf = (correction: Correction): string =>
  correction.standardEquivalents[0];

/**
 * A Correction's standard form as its standard example sentence marks it,
 * in the form the sentence needs («підписників», not «підписник»): the
 * parts of a form marked in parts joined with a space («взяти … до уваги» as
 * «взяти до уваги»), its first letter in lower case only where it opens the
 * sentence. The main standard equivalent when the marks are broken, which
 * the content schema refuses.
 */
export function standardFormOf(correction: Correction, comparison: TextComparison): string {
  const parsed = parseStandardExample(correction.examplePair.standard);
  if (parsed.kind === 'broken') return mainEquivalentOf(correction);
  const form = parsed.segments
    .filter(({ kind }) => kind === 'standardForm')
    .map(({ text }) => text)
    .join(' ');
  return parsed.segments[0]?.kind === 'standardForm'
    ? comparison.lowerCase(form.charAt(0)) + form.slice(1)
    : form;
}

/**
 * «Обери правильне», the Core's Correction mode, on when the Edition turns
 * Corrections on: a Round shows a Correction's «people often say» sentence,
 * its non-standard form marked where the sentence holds it as written, and
 * four standard forms, the right one the Correction's standard form as its
 * standard example sentence marks it, in the form the sentence needs.
 * The three Distractors are the main standard equivalents of other eligible
 * Corrections, of the same Correction Type first, never one alike the right
 * option or one of this Correction's own equivalents, no two options alike.
 * It asks about no stress trap and offers none. Its sheet shows the right
 * option and the Correction's explanation.
 */
export const correctionMode: GameMode = {
  id: 'correction',
  group: 'meaning',
  entryKind: 'correction',
  isOn: (edition) => edition.isFeatureEnabled('gameCorrection'),
  buildRound({ answer, eligible, random, comparison }) {
    if (answer.kind !== 'correction' || !plays(answer)) return undefined;
    const keyOf = (text: string) => comparison.key(text, 'definition');
    const right = standardFormOf(answer, comparison);
    const taken = new Set([right, ...answer.standardEquivalents].map(keyOf));
    const others = eligible.filter(
      (entry): entry is Correction =>
        entry.kind === 'correction' && entry.id !== answer.id && plays(entry),
    );
    const distractors: string[] = [];
    for (const other of [
      ...shuffled(
        others.filter(({ correctionType }) => correctionType === answer.correctionType),
        random,
      ),
      ...shuffled(
        others.filter(({ correctionType }) => correctionType !== answer.correctionType),
        random,
      ),
    ]) {
      if (distractors.length === ROUND_OPTIONS - 1) break;
      const text = mainEquivalentOf(other);
      if (taken.has(keyOf(text))) continue;
      taken.add(keyOf(text));
      distractors.push(text);
    }
    if (distractors.length < ROUND_OPTIONS - 1) return undefined;
    const options = shuffled([right, ...distractors], random);
    const prompt = answer.examplePair.nonStandard;
    const highlight = comparison.find(prompt, answer.nonStandardForm, { toWordEdges: true });
    return {
      form: 'pick',
      prompt,
      ...(highlight === undefined ? {} : { highlight }),
      options: options.map(optionOf),
      correct: options.indexOf(right),
      sheet: { answer: optionOf(right), example: undefined, explanation: answer.explanation },
    };
  },
};
