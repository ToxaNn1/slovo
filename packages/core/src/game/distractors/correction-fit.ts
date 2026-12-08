import type { Correction } from '@slovo/contracts';

import { keptPerEntry } from '../../kept-per-entry';
import type { Random } from '../../ports';
import { shuffled } from '../../shuffled';
import type { TextComparison } from '../../text/text-comparison';
import { inCaseOf, mainEquivalentOf, standardFormOf } from './standard-form';
import { grammarOf, type DistractorTraits, type Grammar } from './grammar';
import {
  optionsOf,
  ownDistractorKey,
  pickDistractors,
  ROUND_OPTIONS,
  type KeyedOptions,
  type PickedOptions,
} from './pick';
import { ENDING_LETTERS, sharedEnding } from './letters';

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
  grammar: Grammar,
  { text, main, asWritten, inflection }: Pick<Shape, 'text' | 'main' | 'asWritten' | 'inflection'>,
): Shape {
  return {
    text,
    main,
    asWritten,
    inflection,
    key: grammar.comparison.key(text, 'definition'),
    formWords: grammar.comparison.lowerCase(text).split(/\s+/u),
    mainWords: main.split(/\s+/u).map((word) => grammar.withoutReflexiveEnding(word)),
    wordCount: text.split(/\s+/u).length,
  };
}

/**
 * How a form inflects the main equivalent, in its first word that differs
 * from the main's («пропозицію» of «пропозиція»: «я» to «ю»; «їжею
 * нашвидкуруч» of «їжа нашвидкуруч»: «а» to «ею»), or in the whole form when
 * it has another number of words.
 */
function inflectionOf(main: string, form: string, grammar: Grammar): Inflection {
  const wordsOf = (text: string) => grammar.comparison.lowerCase(text).split(/\s+/u);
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
function shapesOf(correction: Correction, grammar: Grammar): readonly Shape[] {
  const main = mainEquivalentOf(correction);
  const form = standardFormOf(correction, grammar.comparison);
  const asWritten = shapeOf(grammar, {
    text: main,
    main,
    asWritten: true,
    inflection: AS_WRITTEN,
  });
  return grammar.comparison.lowerCase(form) === grammar.comparison.lowerCase(main)
    ? [asWritten]
    : [
        asWritten,
        shapeOf(grammar, {
          text: form,
          main,
          asWritten: false,
          inflection: inflectionOf(main, form, grammar),
        }),
      ];
}

/**
 * What a Round reads of another Correction offered as a Distractor: the head
 * part of speech and the noun class of its main equivalent, and its shapes.
 */
const asDistractorOf = keptPerEntry((grammar: Grammar, correction: Correction) => {
  const main = mainEquivalentOf(correction);
  return {
    part: grammar.partOfSpeechOf(main),
    nounClass: grammar.nounClassOf(main),
    shapes: shapesOf(correction, grammar),
  };
});

/**
 * What a Round reads of the Correction it asks about: its main equivalent's
 * head part of speech and noun class, its keys, and the shapes of its right
 * form, inflected as its sentence needs it when that differs from the main
 * equivalent, and as written (the standard form itself when it does not).
 */
const asAnswerOf = keptPerEntry((grammar: Grammar, answer: Correction) => {
  const main = mainEquivalentOf(answer);
  const form = standardFormOf(answer, grammar.comparison);
  const inflected: Shape | undefined =
    grammar.comparison.lowerCase(form) === grammar.comparison.lowerCase(main)
      ? undefined
      : shapeOf(grammar, {
          text: form,
          main,
          asWritten: false,
          inflection: inflectionOf(main, form, grammar),
        });
  const asWritten = shapeOf(grammar, {
    text: inflected === undefined ? form : main,
    main,
    asWritten: true,
    inflection: AS_WRITTEN,
  });
  return {
    part: grammar.partOfSpeechOf(main),
    nounClass: grammar.nounClassOf(main),
    equivalentKeys: answer.standardEquivalents.map((text) =>
      grammar.comparison.key(text, 'definition'),
    ),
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
    for (const otherWord of others) most = Math.max(most, sharedEnding(word, otherWord));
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
  /** The id of the Correction it is a form of. */
  readonly entryId: string;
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
  grammar: Grammar,
): readonly Candidate[] {
  let ofRight = candidatesKept.get(right);
  if (ofRight === undefined) {
    ofRight = new WeakMap();
    candidatesKept.set(right, ofRight);
  }
  let candidates = ofRight.get(other);
  if (candidates === undefined) {
    const typeStep = other.correctionType === correctionType ? 0 : 1;
    candidates = asDistractorOf(grammar, other)
      .shapes.map((shape) => ({
        key: shape.key,
        text: shape.text,
        entryId: other.id,
        inForm: standingOf(right, shape) === 0,
        fit: fitOf(right, shape) + typeStep,
      }))
      .sort((one, another) => one.fit - another.fit);
    ofRight.set(other, candidates);
  }
  return candidates;
}

/**
 * The options of a pick for a Correction (`answer`), and the place of the
 * right one. A Correction with Distractors of its own offers its standard
 * form, as its standard sentence marks it, among those three (ADR 0228).
 * Else among other Corrections that play: the right option is the
 * Correction's standard form as its standard example sentence marks it, in
 * the form the sentence needs, while three Distractors take that form (see
 * `standingOf`); else its main standard equivalent as written, so all four
 * stand in their dictionary form and none gives the Round away by its form.
 * The three Distractors are standard forms of the other Corrections whose
 * main equivalents have the right one's head part of speech, as the
 * Edition's signs tell it (see `Grammar.partOfSpeechOf`): a single word or a
 * phrase headed alike, never a noun phrase for an adjective nor a
 * prepositional phrase for an adverb. For a noun the Edition classes
 * (Language Traits `nounClasses`), only nouns of its class, so each fits the
 * sentence frame as the right one does. Nothing with fewer than three, never
 * one of another kind in their place. Among them, those that fit the right
 * form's grammatical form and ending best first (each its main equivalent or
 * its form as its own sentence marks it, whichever fits better, see
 * `fitOf`), the same Correction Type breaking a tie, never one alike the
 * right option or one of this Correction's own equivalents, no two options
 * alike, and two options a few letters apart only when no other Distractor
 * is left. Every option takes the first-letter case of the right one, so
 * none gives the Round away by a capital (see `inCaseOf`).
 */
export function correctionOptions({
  answer,
  others,
  random,
  comparison,
  traits,
}: {
  readonly answer: Correction;
  /** The other Corrections a Distractor may come from. */
  readonly others: readonly Correction[];
  readonly random: Random;
  readonly comparison: TextComparison;
  readonly traits: DistractorTraits;
}): KeyedOptions<string> | undefined {
  if (answer.distractors !== undefined)
    return keyed(
      optionsOf(
        { text: standardFormOf(answer, comparison), entryId: answer.id },
        answer.distractors.map((text, index) => ({ text, entryId: ownDistractorKey(index) })),
        random,
      ),
      comparison,
    );
  const grammar = grammarOf(traits, comparison);
  const { part, nounClass, equivalentKeys, inflected, asWritten } = asAnswerOf(grammar, answer);
  const fitting = others.filter((entry) => {
    const other = asDistractorOf(grammar, entry);
    return other.part === part && (nounClass === undefined || other.nounClass === nounClass);
  });
  /**
   * Three Distractors for a right option of the given shape: each
   * Correction's best fitting shape still free, its Correction's best fit
   * first, one of another Correction Type a step behind, one a few letters
   * apart from an option only when nothing else is left (never a worse
   * shape in its place).
   */
  const distractorsFor = (rightShape: Shape) =>
    pickDistractors(
      rightShape.key,
      shuffled(fitting, random)
        .map((other) => candidatesOf(rightShape, answer.correctionType, other, grammar))
        .sort((one, other) => (one[0]?.fit ?? 0) - (other[0]?.fit ?? 0)),
      { taken: equivalentKeys, apart: true },
    );
  /** The inflected right form while three Distractors take its form, else the main equivalent as written. */
  const pickedFor = (): { right: Shape; picked: readonly Candidate[] } => {
    if (inflected !== undefined) {
      const picked = distractorsFor(inflected);
      if (picked.filter(({ inForm }) => inForm).length === ROUND_OPTIONS - 1)
        return { right: inflected, picked };
    }
    return { right: asWritten, picked: distractorsFor(asWritten) };
  };
  const { right, picked } = pickedFor();
  return keyed(
    optionsOf(
      { text: right.text, entryId: answer.id },
      picked.map(({ text, entryId }) => ({ text, entryId })),
      random,
    ),
    comparison,
  );
}

/**
 * The texts of the options, each in the first-letter case of the right one,
 * and the key of each: its Correction's id, or its own Distractor's key.
 */
function keyed(
  picked: PickedOptions<{ readonly text: string; readonly entryId: string }> | undefined,
  comparison: TextComparison,
): KeyedOptions<string> | undefined {
  if (picked === undefined) return undefined;
  const right = picked.options[picked.correct]?.text ?? '';
  return {
    options: picked.options.map(({ text }) => inCaseOf(right, text, comparison)),
    keys: picked.options.map(({ entryId }) => entryId),
    correct: picked.correct,
  };
}
