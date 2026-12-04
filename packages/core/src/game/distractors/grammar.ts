import { PartOfSpeechSchema, type LanguageTraits, type PartOfSpeech } from '@slovo/contracts';

import type { TextComparison } from '../../text/text-comparison';

/** The Edition's Language Traits the Distractor fit reads a form's grammar by. */
export type DistractorTraits = Pick<
  LanguageTraits,
  'reflexiveEndings' | 'partOfSpeechSigns' | 'nounClasses'
>;

/** What the Distractor fit reads of a dictionary form by the Edition's signs. */
export interface Grammar {
  readonly comparison: TextComparison;
  /**
   * The part of speech a dictionary form shows by the Edition's part of
   * speech signs, whatever its case and Stress marks: a word's is the one
   * whose words list it, else the one whose longest ending it ends in after
   * letters of its own, else a noun when the Edition classes it (see
   * `nounClassOf`). A form of several words is its head's: the part whose
   * phrases list it whole («до речі» an adverb); a preposition when it opens
   * with one, a word or a phrase («протягом року», «зважаючи на щось»); a
   * verb when one of its words is; a noun when it holds a noun the Edition
   * classes («щасливий кінець»); else its last word's that is no function
   * word, else its first word's. Unknown when no sign names it.
   */
  partOfSpeechOf(form: string): PartOfSpeech | undefined;
  /**
   * The Edition's noun class of a dictionary form, whatever its case and
   * Stress marks: the class listing its first word any class lists
   * («знімок екрана» takes «знімок»'s). Unknown when no class lists a word
   * of it, or the Edition gives no classes.
   */
  nounClassOf(form: string): string | undefined;
  /**
   * The word in lower case without the reflexive ending it ends in after
   * letters of its own («користуватися» → «користувати»), its Stress marks
   * left out; the word in lower case when it ends in none.
   */
  withoutReflexiveEnding(word: string): string;
}

/**
 * The parts of speech that only tie other words together or stand apart
 * from them: next to a noun, a verb or an adjective one stands out at once.
 */
const FUNCTION_PARTS: ReadonlySet<PartOfSpeech> = new Set([
  'preposition',
  'conjunction',
  'particle',
  'interjection',
]);

const isFunctionPart = (part: PartOfSpeech | undefined): boolean =>
  part !== undefined && FUNCTION_PARTS.has(part);

/** The words of a text, split at its spaces. */
const wordsOf = (text: string): string[] => text.split(/\s+/u);

function createGrammar(
  { reflexiveEndings = [], partOfSpeechSigns = {}, nounClasses = {} }: DistractorTraits,
  comparison: TextComparison,
): Grammar {
  const typedAnswer = (text: string) => comparison.key(text, 'typedAnswer');
  const reflexiveEndingsLowerCase = reflexiveEndings.map((ending) => comparison.lowerCase(ending));
  const signs = PartOfSpeechSchema.options.flatMap((part) => {
    const sign = partOfSpeechSigns[part];
    if (sign === undefined) return [];
    const { words = [], endings = [], phrases = [] } = sign;
    return [
      {
        part,
        words: new Set(words.map(typedAnswer)),
        endings: endings.map(typedAnswer),
        phrases: phrases.map((phrase) => wordsOf(typedAnswer(phrase))),
      },
    ];
  });
  /** Whether a form's words open with a phrase's, word for word. */
  const opensWith = (words: readonly string[], phrase: readonly string[]): boolean =>
    phrase.length <= words.length && phrase.every((word, place) => words[place] === word);
  /** A word's part of speech, the word given as its typed-answer key. */
  const partOfWord = (plain: string): PartOfSpeech | undefined => {
    const listed = signs.find(({ words }) => words.has(plain));
    if (listed !== undefined) return listed.part;
    let longest: { part: PartOfSpeech; length: number } | undefined;
    for (const { part, endings } of signs)
      for (const ending of endings)
        if (
          plain.length > ending.length &&
          plain.endsWith(ending) &&
          ending.length > (longest?.length ?? 0)
        )
          longest = { part, length: ending.length };
    return longest?.part;
  };
  const classOfNoun = new Map(
    Object.entries(nounClasses).flatMap(([name, nouns]) =>
      nouns.map((noun): readonly [string, string] => [typedAnswer(noun), name]),
    ),
  );
  const nounClassOf = (form: string): string | undefined =>
    wordsOf(typedAnswer(form))
      .map((word) => classOfNoun.get(word))
      .find((name) => name !== undefined);
  const partOfSpeechOf = (form: string): PartOfSpeech | undefined => {
    const words = wordsOf(typedAnswer(form));
    const whole = signs.find(({ phrases }) =>
      phrases.some((phrase) => phrase.length === words.length && opensWith(words, phrase)),
    );
    if (whole !== undefined) return whole.part;
    if (words.length === 1)
      return partOfWord(words[0] ?? '') ?? (nounClassOf(form) === undefined ? undefined : 'noun');
    const opensWithPreposition = signs.some(
      ({ part, words: listed, phrases }) =>
        part === 'preposition' &&
        (listed.has(words[0] ?? '') || phrases.some((phrase) => opensWith(words, phrase))),
    );
    if (opensWithPreposition) return 'preposition';
    const parts = words.map(partOfWord);
    if (parts.includes('verb')) return 'verb';
    if (nounClassOf(form) !== undefined) return 'noun';
    const content = parts.filter((part) => !isFunctionPart(part));
    return content.length > 0 ? content.at(-1) : parts[0];
  };
  return {
    comparison,
    partOfSpeechOf,
    nounClassOf,
    withoutReflexiveEnding: (word) => {
      const plain = typedAnswer(word);
      const ending = reflexiveEndingsLowerCase.find(
        (each) => plain.length > each.length && plain.endsWith(each),
      );
      return plain.slice(0, plain.length - (ending?.length ?? 0));
    },
  };
}

const kept = new WeakMap<DistractorTraits, WeakMap<TextComparison, Grammar>>();

/** The grammar the Distractor fit reads by the Edition's traits and comparison, built once for the pair. */
export function grammarOf(traits: DistractorTraits, comparison: TextComparison): Grammar {
  let ofTraits = kept.get(traits);
  if (ofTraits === undefined) {
    ofTraits = new WeakMap();
    kept.set(traits, ofTraits);
  }
  let grammar = ofTraits.get(comparison);
  if (grammar === undefined) {
    grammar = createGrammar(traits, comparison);
    ofTraits.set(comparison, grammar);
  }
  return grammar;
}
