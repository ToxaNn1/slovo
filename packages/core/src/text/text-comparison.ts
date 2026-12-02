import { PartOfSpeechSchema, type LanguageTraits, type PartOfSpeech } from '@slovo/contracts';

import type { Edition } from '../edition/edition';
import { STRESS_MARK } from '../entries/stress';

/**
 * What a text is compared for: a typed answer against a Round's right answer
 * (Game), a Search query against an Entry's text, or a Definition or an option
 * against another (Distractors).
 */
export type ComparisonPurpose = 'typedAnswer' | 'searchQuery' | 'definition';

/** The Edition traits text is compared by. */
export type TextComparisonEdition = Pick<Edition, 'searchLetters'> & {
  readonly languageTraits: Pick<
    LanguageTraits,
    'apostrophes' | 'sortLocale' | 'reflexiveEndings' | 'partOfSpeechSigns' | 'nounClasses'
  >;
};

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

/** Whether a part of speech is a function word's (a preposition, conjunction, particle or interjection). */
export const isFunctionPart = (part: PartOfSpeech | undefined): boolean =>
  part !== undefined && FUNCTION_PARTS.has(part);

/** A stretch of a text, from its first character to the one after its last, in UTF-16 places. */
export interface FoundRange {
  readonly start: number;
  readonly end: number;
}

/** How the Edition compares text: the Comparison Key of a text for each purpose. */
export interface TextComparison {
  /** The Comparison Key of the text for the purpose. */
  key(text: string, purpose: ComparisonPurpose): string;
  /** Whether two texts have the same Comparison Key for the purpose. */
  same(one: string, other: string, purpose: ComparisonPurpose): boolean;
  /**
   * Where the text first holds the sought text by the rules every Comparison
   * Key shares (case, Stress marks, apostrophes), as written in the text, the
   * Stress marks after its last letter included; with `wholeWord`, only where
   * no letter, mark, digit, hyphen or apostrophe of the Edition stands next to
   * it; with `toWordEdges`, grown over the letters, marks, digits, hyphens
   * and apostrophes next to it, so it holds the whole words it falls in. Nothing
   * when it holds none, or the sought text is empty. Both texts are taken as
   * written in one Unicode form.
   */
  find(
    text: string,
    sought: string,
    options?: { readonly wholeWord?: boolean; readonly toWordEdges?: boolean },
  ): FoundRange | undefined;
  /** Whether the Edition reads the character as an apostrophe. */
  isApostrophe(character: string): boolean;
  /**
   * Whether the Lemma ends, after letters of its own, in one of the Edition's
   * reflexive endings, whatever its case and Stress marks; never in an
   * Edition that names none.
   */
  isReflexive(lemma: string): boolean;
  /**
   * The word in lower case without the reflexive ending `isReflexive` reads
   * in it («користуватися» → «користувати»), its Stress marks left out; the
   * word in lower case when it ends in none.
   */
  withoutReflexiveEnding(word: string): string;
  /**
   * The part of speech a dictionary form shows by the Edition's part of
   * speech signs, whatever its case and Stress marks: a word's is the one
   * whose words list it, else the one whose longest ending it ends in after
   * letters of its own; a form of several words is a verb when one of them
   * is, else takes its last word's that is no function word (see
   * `isFunctionPart`), else its first word's. Unknown when no sign names it.
   */
  partOfSpeechOf(form: string): PartOfSpeech | undefined;
  /**
   * The Edition's noun class of a dictionary form, whatever its case and
   * Stress marks: the class listing its first word any class lists
   * («знімок екрана» takes «знімок»'s). Unknown when no class lists a word
   * of it, or the Edition gives no classes.
   */
  nounClassOf(form: string): string | undefined;
  /** The text in lower case, by the Edition's locale, as every Comparison Key folds it. */
  lowerCase(text: string): string;
  /** The apostrophe a Comparison Key writes for each the Edition reads as one; none in an Edition that lists none. */
  readonly apostrophe: string | undefined;
}

/**
 * The Edition's text comparison, and the reflexivity it reads from a Lemma's
 * letters. Every Comparison Key folds case with the
 * Edition's locale, takes out Stress marks, writes each of the Edition's
 * apostrophes as its first and drops spaces at the ends. Letters stay
 * distinct otherwise, so г and ґ, е and ё never match: decomposing first
 * takes out a Stress mark typed over a precomposed letter and keeps the
 * diaeresis of ё. A Search query also reads the Edition's Search letters as
 * the ones they map to, since a reader looking a word up
 * shouldn't have to know its spelling; a Definition or option reads every run
 * of spaces inside it as one.
 */
export function createTextComparison({
  languageTraits: {
    apostrophes = [],
    sortLocale,
    reflexiveEndings = [],
    partOfSpeechSigns = {},
    nounClasses = {},
  },
  searchLetters,
}: TextComparisonEdition): TextComparison {
  const [apostrophe] = apostrophes;
  const readAsApostrophe = new Set(apostrophes);
  const isApostrophe = (character: string) => readAsApostrophe.has(character);
  const lowerCase = (text: string) => text.toLocaleLowerCase(sortLocale);
  const withApostrophe = (text: string) =>
    Array.from(text, (character) =>
      apostrophe !== undefined && isApostrophe(character) ? apostrophe : character,
    ).join('');
  /** The text as every Comparison Key writes it, before its ends are dropped. */
  const keyed = (text: string) =>
    withApostrophe(lowerCase(text.normalize('NFD').replaceAll(STRESS_MARK, '').normalize('NFC')));
  const typedAnswer = (text: string) => keyed(text).trim();
  const isWordCharacter = (character: string) =>
    /[\p{L}\p{M}\p{N}-]/u.test(character) || isApostrophe(character);
  function find(
    text: string,
    sought: string,
    {
      wholeWord = false,
      toWordEdges = false,
    }: { readonly wholeWord?: boolean; readonly toWordEdges?: boolean } = {},
  ): FoundRange | undefined {
    const wanted = keyed(sought);
    if (wanted === '') return undefined;
    let plain = '';
    /** The place in the text of each place in `plain` that begins a letter's keyed form. */
    const placeAt = new Map<number, number>();
    let place = 0;
    // A letter is keyed with the marks after it, so a decomposed letter recomposes as in `keyed(sought)`.
    for (const [letter] of text.matchAll(/\P{M}?\p{M}*/gu)) {
      if (letter === '') continue;
      const form = keyed(letter);
      if (form !== '' && !placeAt.has(plain.length)) placeAt.set(plain.length, place);
      plain += form;
      place += letter.length;
    }
    /** The place in the text where the character after `plain`'s place stands, past Stress marks; the end of the text when none. */
    const endAt = (at: number) =>
      placeAt.get(at) ?? (at === plain.length ? text.length : undefined);
    for (let at = plain.indexOf(wanted); at >= 0; at = plain.indexOf(wanted, at + 1)) {
      const start = placeAt.get(at);
      const end = endAt(at + wanted.length);
      if (start === undefined || end === undefined) continue;
      if (
        wholeWord &&
        (isWordCharacter(text.charAt(start - 1)) || isWordCharacter(text.charAt(end)))
      )
        continue;
      if (!toWordEdges) return { start, end };
      let from = start;
      let to = end;
      while (from > 0 && isWordCharacter(text.charAt(from - 1))) from -= 1;
      while (to < text.length && isWordCharacter(text.charAt(to))) to += 1;
      return { start: from, end: to };
    }
    return undefined;
  }
  const keyFor: Readonly<Record<ComparisonPurpose, (text: string) => string>> = {
    typedAnswer,
    searchQuery: (text) =>
      Array.from(typedAnswer(text), (letter) => searchLetters[letter] ?? letter).join(''),
    definition: (text) => typedAnswer(text).replace(/\s+/g, ' '),
  };
  /** The reflexive ending a word given as its typed-answer key ends in, after letters of its own. */
  const reflexiveEndingOf = (plain: string): string | undefined =>
    reflexiveEndings
      .map(lowerCase)
      .find((ending) => plain.length > ending.length && plain.endsWith(ending));
  const signs = PartOfSpeechSchema.options.flatMap((part) => {
    const sign = partOfSpeechSigns[part];
    if (sign === undefined) return [];
    const { words = [], endings = [] } = sign;
    return [{ part, words: new Set(words.map(typedAnswer)), endings: endings.map(typedAnswer) }];
  });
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
  const partOfSpeechOf = (form: string): PartOfSpeech | undefined => {
    const parts = typedAnswer(form).split(/\s+/u).map(partOfWord);
    if (parts.includes('verb')) return 'verb';
    const content = parts.filter((part) => !isFunctionPart(part));
    return content.length > 0 ? content.at(-1) : parts[0];
  };
  const classOfNoun = new Map(
    Object.entries(nounClasses).flatMap(([name, nouns]) =>
      nouns.map((noun): readonly [string, string] => [typedAnswer(noun), name]),
    ),
  );
  const nounClassOf = (form: string): string | undefined =>
    typedAnswer(form)
      .split(/\s+/u)
      .map((word) => classOfNoun.get(word))
      .find((name) => name !== undefined);

  return {
    key: (text, purpose) => keyFor[purpose](text),
    same: (one, other, purpose) => keyFor[purpose](one) === keyFor[purpose](other),
    find,
    isApostrophe,
    isReflexive: (lemma) => reflexiveEndingOf(typedAnswer(lemma)) !== undefined,
    withoutReflexiveEnding: (word) => {
      const plain = typedAnswer(word);
      return plain.slice(0, plain.length - (reflexiveEndingOf(plain)?.length ?? 0));
    },
    partOfSpeechOf,
    nounClassOf,
    lowerCase,
    apostrophe,
  };
}
