import {
  formInSentence,
  parseNonStandardExample,
  parseStandardExample,
  type Correction,
} from '@slovo/contracts';

import {
  ROUND_OPTIONS,
  type GameMode,
  type RoundInput,
  type RoundOption,
  type TextRange,
} from './game-mode';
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
 * The parts of a Correction's standard form as its standard example sentence
 * marks them, in the form the sentence needs («підписників», not
 * «підписник»), the first letter in lower case only where the form opens the
 * sentence; nothing when the marks are broken, which the content schema refuses.
 */
function standardPartsOf(
  correction: Correction,
  comparison: TextComparison,
): readonly string[] | undefined {
  const parsed = parseStandardExample(correction.examplePair.standard);
  if (parsed.kind === 'broken') return undefined;
  const parts = parsed.segments
    .filter(({ kind }) => kind === 'standardForm')
    .map(({ text }) => text);
  const [first, ...rest] = parts;
  if (first === undefined || parsed.segments[0]?.kind !== 'standardForm') return parts;
  return [comparison.lowerCase(first.charAt(0)) + first.slice(1), ...rest];
}

/**
 * A Correction's standard form as its standard example sentence marks it,
 * the parts of a form marked in parts joined with a space («взяти … до уваги»
 * as «взяти до уваги»): the form a reader types. The main standard
 * equivalent when the marks are broken.
 */
export const standardFormOf = (correction: Correction, comparison: TextComparison): string =>
  standardPartsOf(correction, comparison)?.join(' ') ?? mainEquivalentOf(correction);

/**
 * A Correction's standard form in sentence form, its parts joined with «…»
 * («взяти … до уваги»): the right option beside the Correction's own
 * Distractors, which take the same form. The main standard equivalent when
 * the marks are broken.
 */
export function standardFormInSentenceOf(
  correction: Correction,
  comparison: TextComparison,
): string {
  const parts = standardPartsOf(correction, comparison);
  return parts === undefined ? mainEquivalentOf(correction) : formInSentence(parts);
}

/**
 * A Correction's «people often say» sentence as a Round shows it: without the
 * marks around its non-standard form, and where the form stands in it, one
 * range per marked part. A sentence that marks nothing is searched for the
 * non-standard form as written; no range when the search finds none.
 */
export function nonStandardPromptOf(
  correction: Correction,
  comparison: TextComparison,
  options: { readonly toWordEdges?: boolean } = {},
): { readonly prompt: string; readonly formRanges: readonly TextRange[] } {
  const sentence = correction.examplePair.nonStandard;
  const parsed = parseNonStandardExample(sentence);
  if (parsed.kind !== 'marked') {
    const found =
      parsed.kind === 'unmarked'
        ? comparison.find(sentence, correction.nonStandardForm, options)
        : undefined;
    return { prompt: sentence, formRanges: found === undefined ? [] : [found] };
  }
  let prompt = '';
  const formRanges: TextRange[] = [];
  for (const { kind, text } of parsed.segments) {
    if (kind === 'nonStandardForm') {
      formRanges.push({ start: prompt.length, end: prompt.length + text.length });
    }
    prompt += text;
  }
  return { prompt, formRanges };
}

/** The range from the first of the ranges to the end of the last, which a Round highlights; none for none. */
export function spanOf(ranges: readonly TextRange[]): TextRange | undefined {
  const [first] = ranges;
  const last = ranges.at(-1);
  return first === undefined || last === undefined
    ? undefined
    : { start: first.start, end: last.end };
}

/** The three Distractors of a Round: other eligible Corrections' main standard equivalents. */
function borrowedDistractors(
  answer: Correction,
  right: string,
  { eligible, random, comparison }: Pick<RoundInput, 'eligible' | 'random' | 'comparison'>,
): readonly string[] | undefined {
  const keyOf = (text: string) => comparison.key(text, 'definition');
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
  return distractors.length < ROUND_OPTIONS - 1 ? undefined : distractors;
}

/**
 * «Обери правильне», the Core's Correction mode, on when the Edition turns
 * Corrections on: a Round shows a Correction's «people often say» sentence
 * without its marks, its non-standard form highlighted from its first marked
 * part to its last, or where the sentence holds it as written when it marks
 * none, and four standard forms. A Correction with its own Distractors offers
 * them, the right option then its standard form in sentence form
 * («взяти … до уваги»). Without them, the right option is its standard form as
 * its standard example sentence marks it, in the form the sentence needs, and
 * the three Distractors are the main standard equivalents of other eligible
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
  buildRound(input) {
    const { answer, random, comparison } = input;
    if (answer.kind !== 'correction' || !plays(answer)) return undefined;
    const right =
      answer.distractors === undefined
        ? standardFormOf(answer, comparison)
        : standardFormInSentenceOf(answer, comparison);
    const distractors = answer.distractors ?? borrowedDistractors(answer, right, input);
    if (distractors === undefined) return undefined;
    const options = shuffled([right, ...distractors], random);
    const { prompt, formRanges } = nonStandardPromptOf(answer, comparison, { toWordEdges: true });
    const highlight = spanOf(formRanges);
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
