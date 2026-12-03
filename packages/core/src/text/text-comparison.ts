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
/**
 * The languages whose lower case differs from every other's (Unicode
 * SpecialCasing): Turkish, Azerbaijani and Lithuanian. Every other locale
 * folds case as the root does, so its text is folded without reading the
 * locale, which Hermes parses again on every call.
 */
const OWN_LOWER_CASE: ReadonlySet<string> = new Set(['tr', 'az', 'lt']);

/** Whether the locale folds case its own way: one of those languages, or none named. */
const foldsCaseItsOwnWay = (locale: string | undefined): boolean =>
  locale === undefined || OWN_LOWER_CASE.has((locale.split(/[-_]/)[0] ?? '').toLowerCase());

/** How many texts a comparison keeps the keys of before it starts afresh. */
const KEPT_TEXTS = 20_000;

/**
 * The work done once per text and kept: a Comparison Key is read again for
 * the same texts on every planning of the Game Modes and every Search.
 */
function keptPerText(work: (text: string) => string): (text: string) => string {
  const kept = new Map<string, string>();
  return (text) => {
    let done = kept.get(text);
    if (done === undefined) {
      if (kept.size >= KEPT_TEXTS) kept.clear();
      done = work(text);
      kept.set(text, done);
    }
    return done;
  };
}

const FUNCTION_PARTS: ReadonlySet<PartOfSpeech> = new Set([
  'preposition',
  'conjunction',
  'particle',
  'interjection',
]);

/** Whether a part of speech is a function word's (a preposition, conjunction, particle or interjection). */
/** The words of a text, split at its spaces. */
const wordsOf = (text: string): string[] => text.split(/\s+/u);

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
   * letters of its own, else a noun when the Edition classes it (see
   * `nounClassOf`). A form of several words is its head's: the part whose
   * phrases list it whole («до речі» an adverb); a preposition when it opens
   * with one, a word or a phrase («протягом року», «зважаючи на щось»); a
   * verb when one of its words is; a noun when it holds a noun the Edition
   * classes («щасливий кінець»); else its last word's that is no function
   * word (see `isFunctionPart`), else its first word's. Unknown when no sign
   * names it.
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
  const lowerCase = foldsCaseItsOwnWay(sortLocale)
    ? keptPerText((text) => text.toLocaleLowerCase(sortLocale))
    : (text: string) => text.toLowerCase();
  const withApostrophe = (text: string) =>
    Array.from(text, (character) =>
      apostrophe !== undefined && isApostrophe(character) ? apostrophe : character,
    ).join('');
  /** The text as every Comparison Key writes it, before its ends are dropped. */
  const keyed = keptPerText((text) =>
    withApostrophe(lowerCase(text.normalize('NFD').replaceAll(STRESS_MARK, '').normalize('NFC'))),
  );
  const typedAnswer = keptPerText((text) => keyed(text).trim());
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
    searchQuery: keptPerText((text) =>
      Array.from(typedAnswer(text), (letter) => searchLetters[letter] ?? letter).join(''),
    ),
    definition: keptPerText((text) => typedAnswer(text).replace(/\s+/g, ' ')),
  };
  /** The reflexive ending a word given as its typed-answer key ends in, after letters of its own. */
  const reflexiveEndingsLowerCase = reflexiveEndings.map(lowerCase);
  const reflexiveEndingOf = (plain: string): string | undefined =>
    reflexiveEndingsLowerCase.find(
      (ending) => plain.length > ending.length && plain.endsWith(ending),
    );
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
