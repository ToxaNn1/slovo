import { parseNonStandardExample, parseStandardExample, type Correction } from '@slovo/contracts';

import { ROUND_OPTIONS, type GameMode, type RoundOption, type TextRange } from './game-mode';
import { keptPerEntry } from '../kept-per-entry';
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
 * A standard form a Round may offer: the main equivalent of its Correction,
 * whether it is that equivalent as written, and how its sentence inflected
 * that equivalent, with what a fit reads of it worked out once.
 */
interface Shape {
  readonly text: string;
  readonly main: string;
  readonly asWritten: boolean;
  readonly inflection: Inflection;
  /** The form's Comparison Key as a Definition. */
  readonly key: string;
  /** The form's words in lower case. */
  readonly formWords: readonly string[];
  /** The main equivalent's words, each with its reflexive ending left out. */
  readonly mainWords: readonly string[];
  /** How many words the form has. */
  readonly wordCount: number;
}

/** The shape of a form of the main equivalent, with what a fit reads of it. */
function shapeOf(
  comparison: TextComparison,
  { text, main, asWritten, inflection }: Pick<Shape, 'text' | 'main' | 'asWritten' | 'inflection'>,
): Shape {
  return {
    text,
    main,
    asWritten,
    inflection,
    key: comparison.key(text, 'definition'),
    formWords: comparison.lowerCase(text).split(/\s+/u),
    mainWords: main.split(/\s+/u).map((word) => comparison.withoutReflexiveEnding(word)),
    wordCount: text.split(/\s+/u).length,
  };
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
  const asWritten = shapeOf(comparison, {
    text: main,
    main,
    asWritten: true,
    inflection: AS_WRITTEN,
  });
  return comparison.lowerCase(form) === comparison.lowerCase(main)
    ? [asWritten]
    : [
        asWritten,
        shapeOf(comparison, {
          text: form,
          main,
          asWritten: false,
          inflection: inflectionOf(main, form, comparison),
        }),
      ];
}

/**
 * What a Round reads of another Correction offered as a Distractor: the head
 * part of speech and the noun class of its main equivalent, and its shapes.
 */
const asDistractorOf = keptPerEntry((comparison: TextComparison, correction: Correction) => {
  const main = mainEquivalentOf(correction);
  return {
    part: comparison.partOfSpeechOf(main),
    nounClass: comparison.nounClassOf(main),
    shapes: shapesOf(correction, comparison),
  };
});

/**
 * What a Round reads of the Correction it asks about: its main equivalent's
 * head part of speech and noun class, its keys, and the shapes of its right
 * form, inflected as its sentence needs it when that differs from the main
 * equivalent, and as written (the standard form itself when it does not).
 */
const asAnswerOf = keptPerEntry((comparison: TextComparison, answer: Correction) => {
  const main = mainEquivalentOf(answer);
  const form = standardFormOf(answer, comparison);
  const inflected: Shape | undefined =
    comparison.lowerCase(form) === comparison.lowerCase(main)
      ? undefined
      : shapeOf(comparison, {
          text: form,
          main,
          asWritten: false,
          inflection: inflectionOf(main, form, comparison),
        });
  const asWritten = shapeOf(comparison, {
    text: inflected === undefined ? form : main,
    main,
    asWritten: true,
    inflection: AS_WRITTEN,
  });
  return {
    part: comparison.partOfSpeechOf(main),
    nounClass: comparison.nounClassOf(main),
    equivalentKeys: answer.standardEquivalents.map((text) => comparison.key(text, 'definition')),
    inflected,
    asWritten,
  };
});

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

/** How much a step of a shape's form outweighs every fit within it, and its Correction Type. */
const FIT_PER_STANDING = 30;

/** How many of their last three letters the most alike words of two lists share. */
function endingShared(ones: readonly string[], others: readonly string[]): number {
  let most = -Infinity;
  for (const word of ones)
    for (const otherWord of others)
      most = Math.max(most, sharedEnding(word, otherWord, ENDING_LETTERS));
  return most;
}

/**
 * How a shape's form stands to the right form's: 0 when it takes the right
 * form's grammatical form (see `takesForm`), or is inflected too and ends in
 * the right form's last three letters («підлітків» for «підписників»); 1 as
 * written (its dictionary form); 2 inflected otherwise, an obviously other
 * form that gives the Round away.
 */
function standingOf(right: Shape, shape: Shape): 0 | 1 | 2 {
  if (takesForm(right, shape)) return 0;
  if (shape.asWritten) return 1;
  if (right.asWritten) return 2;
  return endingShared(right.formWords, shape.formWords) === ENDING_LETTERS ? 0 : 2;
}

/**
 * How well a shape fits where the right form stands, the lower the better:
 * first its form (see `standingOf`); within it, the Correction's main equivalent
 * ending more like the right one's (a sign of the same part of speech, read
 * from the letters alone so it holds in any Edition's language, a reflexive
 * ending left out: «користуватися» ends like «шукати»), the shape ending more
 * like the right form, and the same number of words fit better, a letter
 * of the main equivalent's ending weighing more than one of the shape's.
 */
function fitOf(right: Shape, shape: Shape): number {
  const formEnding = endingShared(right.formWords, shape.formWords);
  const mainEnding = endingShared(right.mainWords, shape.mainWords);
  const sameWords = right.wordCount === shape.wordCount;
  const withinStanding =
    3 * (ENDING_LETTERS - mainEnding) + 2 * (ENDING_LETTERS - formEnding) + (sameWords ? 0 : 4);
  return FIT_PER_STANDING * standingOf(right, shape) + withinStanding;
}

/** A shape of another Correction as a Distractor for a right form. */
interface Candidate {
  readonly key: string;
  readonly text: string;
  /** Whether it takes the right form's grammatical form (see `standingOf`). */
  readonly inForm: boolean;
  /** How well it fits, its Correction Type counted (see `fitOf`), the lower the better. */
  readonly fit: number;
}

const candidatesKept = new WeakMap<Shape, WeakMap<Correction, readonly Candidate[]>>();

/**
 * The shapes of the other Correction as Distractors for the right form of a
 * Correction of the type, its best fit first, one of another Correction Type
 * a step behind; kept for the pair, as both the right form and the other
 * Correction's shapes are kept per Correction.
 */
function candidatesOf(
  right: Shape,
  correctionType: Correction['correctionType'],
  other: Correction,
  comparison: TextComparison,
): readonly Candidate[] {
  let ofRight = candidatesKept.get(right);
  if (ofRight === undefined) {
    ofRight = new WeakMap();
    candidatesKept.set(right, ofRight);
  }
  let candidates = ofRight.get(other);
  if (candidates === undefined) {
    const typeStep = other.correctionType === correctionType ? 0 : 1;
    candidates = asDistractorOf(comparison, other)
      .shapes.map((shape) => ({
        key: shape.key,
        text: shape.text,
        inForm: standingOf(right, shape) === 0,
        fit: fitOf(right, shape) + typeStep,
      }))
      .sort((one, another) => one.fit - another.fit);
    ofRight.set(other, candidates);
  }
  return candidates;
}

/**
 * «Обери правильне», the Core's Correction mode, on when the Edition turns
 * Corrections on: a Round shows a Correction's «people often say» sentence,
 * its non-standard form highlighted as the content marks it (found as
 * written in a sentence that marks nothing, see `nonStandardSentenceOf`), and
 * four standard forms, the right one the Correction's standard form as its
 * standard example sentence marks it, in the form the sentence needs, while
 * three Distractors take that form (see `standingOf`); else its main
 * standard equivalent as written, so all four stand in their dictionary
 * form and none gives the Round away by its form.
 * The three Distractors are standard forms of other eligible Corrections
 * whose main equivalents have the right one's head part of speech, as the
 * Edition's signs tell it (see `TextComparison.partOfSpeechOf`): a single word
 * or a phrase headed alike, never a noun phrase for an adjective
 * («щасливий кінець» for «випадковий») nor a prepositional phrase for an
 * adverb («протягом року» for «раптом»). For a noun the Edition classes
 * (Language Traits `nounClasses`), only nouns of its class, so each fits the
 * sentence frame as the right one does («Дякую за відгук / цінник / рецепт»).
 * No Round with fewer than three, never one of another kind in their place.
 * Among them, those that fit the right
 * form's grammatical form and ending best first (each its main equivalent or its form as its own sentence marks it,
 * whichever fits better, see `fitOf`), the same Correction Type breaking a
 * tie, never one alike the right option or one of this Correction's own
 * equivalents, no two options alike, and two options a few letters apart
 * only when no other Distractor is left.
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
    const { part, nounClass, equivalentKeys, inflected, asWritten } = asAnswerOf(
      comparison,
      answer,
    );
    const others = eligible.filter((entry): entry is Correction => {
      if (entry.kind !== 'correction' || entry.id === answer.id || !plays(entry)) return false;
      const other = asDistractorOf(comparison, entry);
      return other.part === part && (nounClass === undefined || other.nounClass === nounClass);
    });
    /**
     * Three Distractors for a right option of the given shape: each
     * Correction's best fitting shape still free, its Correction's best fit
     * first, one of another Correction Type a step behind, one a few letters
     * apart from an option only when nothing else is left (never a worse
     * shape in its place). Tells which take the right one's form (see
     * `standingOf`).
     */
    const distractorsFor = (rightShape: Shape) => {
      const taken = new Set([rightShape.key, ...equivalentKeys]);
      const candidates = shuffled(others, random)
        .map((other) => candidatesOf(rightShape, answer.correctionType, other, comparison))
        .sort((one, other) => (one[0]?.fit ?? 0) - (other[0]?.fit ?? 0));
      const picked: { text: string; inForm: boolean }[] = [];
      const optionKeys = [rightShape.key];
      const chosen = new Set<number>();
      for (const closeToo of [false, true])
        candidates.forEach((shapes, index) => {
          if (picked.length === ROUND_OPTIONS - 1 || chosen.has(index)) return;
          const shape = shapes.find(({ key }) => !taken.has(key));
          if (shape === undefined) return;
          if (!closeToo && optionKeys.some((option) => nearlyAlike(option, shape.key))) return;
          chosen.add(index);
          taken.add(shape.key);
          optionKeys.push(shape.key);
          picked.push(shape);
        });
      return picked;
    };
    /** The inflected right form while three Distractors take its form, else the main equivalent as written. */
    const pickedFor = (): { right: Shape; picked: readonly { text: string }[] } => {
      if (inflected !== undefined) {
        const picked = distractorsFor(inflected);
        if (picked.filter(({ inForm }) => inForm).length === ROUND_OPTIONS - 1)
          return { right: inflected, picked };
      }
      return { right: asWritten, picked: distractorsFor(asWritten) };
    };
    const chosen = pickedFor();
    const right = chosen.right.text;
    const distractors = chosen.picked.map(({ text }) => text);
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
