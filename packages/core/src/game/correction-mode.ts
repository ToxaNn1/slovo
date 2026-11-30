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

/** How many letters at the end of two words that match count towards a fit. */
const ENDING_LETTERS = 2;

/** How many letters two words share at their ends, up to {@link ENDING_LETTERS}. */
function sharedEnding(one: string, other: string): number {
  let shared = 0;
  while (
    shared < ENDING_LETTERS &&
    shared < one.length &&
    shared < other.length &&
    one.charAt(one.length - 1 - shared) === other.charAt(other.length - 1 - shared)
  )
    shared += 1;
  return shared;
}

/** A standard form a Round may offer, and whether it is its Correction's main equivalent as written. */
interface Shape {
  readonly text: string;
  readonly asWritten: boolean;
}

/**
 * The shapes a Distractor of another Correction may take: its main
 * equivalent as written, and its standard form as its own sentence marks it.
 */
function shapesOf(correction: Correction, comparison: TextComparison): readonly Shape[] {
  const main = mainEquivalentOf(correction);
  const form = standardFormOf(correction, comparison);
  const asWritten = comparison.lowerCase(form) === comparison.lowerCase(main);
  return asWritten
    ? [{ text: main, asWritten: true }]
    : [
        { text: main, asWritten: true },
        { text: form, asWritten: false },
      ];
}

/**
 * How well a shape fits where the right form stands, read from the letters
 * alone so it holds in any Edition's language: words ending alike (the same
 * case ending), the same number of words, and a form as written where the
 * right one is as written, inflected where it is inflected. A Distractor in
 * another grammatical form than the sentence needs gives the Round away.
 */
function fitOf(right: Shape, shape: Shape, comparison: TextComparison): number {
  const wordsOf = (text: string) => comparison.lowerCase(text).split(/\s+/u);
  const rightWords = wordsOf(right.text);
  const words = wordsOf(shape.text);
  const ending = Math.max(
    ...rightWords.flatMap((one) => words.map((other) => sharedEnding(one, other))),
  );
  return (
    2 * ending +
    (rightWords.length === words.length ? 2 : 0) +
    (right.asWritten === shape.asWritten ? 1 : 0)
  );
}

/**
 * «Обери правильне», the Core's Correction mode, on when the Edition turns
 * Corrections on: a Round shows a Correction's «people often say» sentence,
 * its non-standard form marked where the sentence holds it as written, and
 * four standard forms, the right one the Correction's standard form as its
 * standard example sentence marks it, in the form the sentence needs.
 * The three Distractors are standard forms of other eligible Corrections, of
 * the same Correction Type first, those that fit the right form's grammatical
 * form best next (each its main equivalent or its form as its own sentence
 * marks it, whichever fits better), never one alike the right option or one
 * of this Correction's own equivalents, no two options alike.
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
    const rightShape: Shape = {
      text: right,
      asWritten: comparison.lowerCase(right) === comparison.lowerCase(mainEquivalentOf(answer)),
    };
    const taken = new Set([right, ...answer.standardEquivalents].map(keyOf));
    const others = eligible.filter(
      (entry): entry is Correction =>
        entry.kind === 'correction' && entry.id !== answer.id && plays(entry),
    );
    /** Each Correction's shapes, the best fitting first, its Correction's best fit first. */
    const fittest = (group: readonly Correction[]) =>
      shuffled(group, random)
        .map((other) =>
          shapesOf(other, comparison)
            .map((shape) => ({ text: shape.text, fit: fitOf(rightShape, shape, comparison) }))
            .sort((one, other) => other.fit - one.fit),
        )
        .sort((one, other) => (other[0]?.fit ?? 0) - (one[0]?.fit ?? 0));
    const distractors: string[] = [];
    for (const shapes of [
      ...fittest(others.filter(({ correctionType }) => correctionType === answer.correctionType)),
      ...fittest(others.filter(({ correctionType }) => correctionType !== answer.correctionType)),
    ]) {
      if (distractors.length === ROUND_OPTIONS - 1) break;
      const shape = shapes.find(({ text }) => !taken.has(keyOf(text)));
      if (shape === undefined) continue;
      taken.add(keyOf(shape.text));
      distractors.push(shape.text);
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
