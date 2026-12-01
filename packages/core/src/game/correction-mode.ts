import { parseNonStandardExample, parseStandardExample, type Correction } from '@slovo/contracts';

import { ROUND_OPTIONS, type GameMode, type RoundOption, type TextRange } from './game-mode';
import { nearlyAlike, sharedEnding } from '../entries/form-fit';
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
 * How many letters at the end of two words that match count towards a fit:
 * three tell a case or gender ending apart from a look-alike («-ння», «-сня»).
 */
const ENDING_LETTERS = 3;

/**
 * How a sentence changed a main equivalent: the letters of its ending it
 * left out, and the letters it put in their place.
 */
interface Inflection {
  readonly removed: string;
  readonly added: string;
}

const AS_WRITTEN: Inflection = { removed: '', added: '' };

/**
 * A standard form a Round may offer: whether it is its Correction's main
 * equivalent as written, and how its sentence inflected that equivalent.
 */
interface Shape {
  readonly text: string;
  readonly asWritten: boolean;
  readonly inflection: Inflection;
}

/**
 * How a form inflects the main equivalent, in its first word that differs
 * from the main's («пропозицію» of «пропозиція»: «я» to «ю»; «їжею
 * нашвидкуруч» of «їжа нашвидкуруч»: «а» to «ею»), or in the whole form when
 * it has another number of words.
 */
function inflectionOf(main: string, form: string, comparison: TextComparison): Inflection {
  const wordsOf = (text: string) => comparison.lowerCase(text).split(/\s+/u);
  const mains = wordsOf(main);
  const forms = wordsOf(form);
  const pairs: (readonly [string, string])[] =
    mains.length === forms.length
      ? mains.map((one, index): readonly [string, string] => [one, forms[index] ?? ''])
      : [[mains.join(' '), forms.join(' ')]];
  const [mainWord, formWord] = pairs.find(([one, other]) => one !== other) ?? ['', ''];
  let common = 0;
  while (common < mainWord.length && mainWord[common] === formWord[common]) common += 1;
  return { removed: mainWord.slice(common), added: formWord.slice(common) };
}

/**
 * The shapes a Distractor of another Correction may take: its main
 * equivalent as written, and its standard form as its own sentence marks it.
 */
function shapesOf(correction: Correction, comparison: TextComparison): readonly Shape[] {
  const main = mainEquivalentOf(correction);
  const form = standardFormOf(correction, comparison);
  const asWritten = { text: main, asWritten: true, inflection: AS_WRITTEN };
  return comparison.lowerCase(form) === comparison.lowerCase(main)
    ? [asWritten]
    : [
        asWritten,
        { text: form, asWritten: false, inflection: inflectionOf(main, form, comparison) },
      ];
}

/** Whether two texts are as long and end in the same letter. */
const alike = (one: string, other: string): boolean =>
  one.length === other.length && one.at(-1) === other.at(-1);

/**
 * Whether a shape takes the right form's grammatical form, read from the
 * letters alone so it holds in any Edition's language: both as written, or
 * both inflected alike, leaving out and putting in as many letters, ending
 * alike («а» to «ею» and «а» to «ою» do; «а» to «ею» and «я» to «ю» of
 * «пропозицію» don't, nor «ь» to «ю», though their last letters match).
 */
const takesForm = (right: Shape, shape: Shape): boolean =>
  right.asWritten === shape.asWritten &&
  alike(right.inflection.removed, shape.inflection.removed) &&
  alike(right.inflection.added, shape.inflection.added);

/**
 * How well a shape fits where the right form stands, the lower the better:
 * a shape that takes the right form's grammatical form (see `takesForm`)
 * first; one that doesn't next as written (its dictionary form), last
 * inflected, an obviously other form that gives the Round away. Within each,
 * more of the right form's last three letters shared and the same number of
 * words fit better.
 */
function tierOf(right: Shape, shape: Shape, comparison: TextComparison): number {
  const wordsOf = (text: string) => comparison.lowerCase(text).split(/\s+/u);
  const rightWords = wordsOf(right.text);
  const words = wordsOf(shape.text);
  const ending = Math.max(
    ...rightWords.flatMap((one) => words.map((other) => sharedEnding(one, other, ENDING_LETTERS))),
  );
  const standing = takesForm(right, shape) ? 0 : shape.asWritten ? 1 : 2;
  return (
    10 * standing + 2 * (ENDING_LETTERS - ending) + (rightWords.length === words.length ? 0 : 2)
  );
}

/**
 * «Обери правильне», the Core's Correction mode, on when the Edition turns
 * Corrections on: a Round shows a Correction's «people often say» sentence,
 * its non-standard form highlighted as the content marks it (found as
 * written in a sentence that marks nothing, see `nonStandardSentenceOf`), and
 * four standard forms, the right one the Correction's standard form as its
 * standard example sentence marks it, in the form the sentence needs.
 * The three Distractors are standard forms of other eligible Corrections, of
 * the same Correction Type first, those that fit the right form's grammatical
 * form best next (each its main equivalent or its form as its own sentence
 * marks it, whichever fits better, see `tierOf`), never one alike the right
 * option or one of this Correction's own equivalents, no two options alike,
 * and two options a few letters apart only when no other Distractor is
 * left among the Corrections of the same Correction Type, or then among the
 * rest.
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
    const main = mainEquivalentOf(answer);
    const asWritten = comparison.lowerCase(right) === comparison.lowerCase(main);
    const rightShape: Shape = {
      text: right,
      asWritten,
      inflection: asWritten ? AS_WRITTEN : inflectionOf(main, right, comparison),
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
            .map((shape) => ({
              key: keyOf(shape.text),
              text: shape.text,
              tier: tierOf(rightShape, shape, comparison),
            }))
            .sort((one, other) => one.tier - other.tier),
        )
        .sort((one, other) => (one[0]?.tier ?? 0) - (other[0]?.tier ?? 0));
    const distractors: string[] = [];
    const optionKeys = [keyOf(right)];
    /**
     * Takes Distractors from a group in order, a Correction's best shape
     * still free, one a few letters apart from an option only when nothing
     * else of the group is left (never a worse shape in its place).
     */
    const takeFrom = (group: readonly Correction[]) => {
      const candidates = fittest(group);
      const chosen = new Set<number>();
      for (const closeToo of [false, true])
        candidates.forEach((shapes, index) => {
          if (distractors.length === ROUND_OPTIONS - 1 || chosen.has(index)) return;
          const shape = shapes.find(({ key }) => !taken.has(key));
          if (shape === undefined) return;
          if (!closeToo && optionKeys.some((option) => nearlyAlike(option, shape.key))) return;
          chosen.add(index);
          taken.add(shape.key);
          optionKeys.push(shape.key);
          distractors.push(shape.text);
        });
    };
    takeFrom(others.filter(({ correctionType }) => correctionType === answer.correctionType));
    takeFrom(others.filter(({ correctionType }) => correctionType !== answer.correctionType));
    if (distractors.length < ROUND_OPTIONS - 1) return undefined;
    const options = shuffled([right, ...distractors], random);
    const { text: prompt, range: highlight } = nonStandardSentenceOf(answer, comparison);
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
