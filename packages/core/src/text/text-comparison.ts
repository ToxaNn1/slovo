import { STRESS_MARK, type LanguageTraits } from '@slovo/contracts';

import type { Edition } from '../edition/edition';

/**
 * What a text is compared for: a typed answer against a Round's right answer
 * (Game), a Search query against an Entry's text, or a Definition or an option
 * against another (Distractors).
 */
export type ComparisonPurpose = 'typedAnswer' | 'searchQuery' | 'definition';

/** The Edition traits text is compared by. */
export type TextComparisonEdition = Pick<Edition, 'searchLetters'> & {
  readonly languageTraits: Pick<LanguageTraits, 'apostrophes' | 'sortLocale' | 'reflexiveEndings'>;
};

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

/**
 * Writes each character of the text that `characters` names as the one it
 * maps to, in one pass of a regular expression: building an array of every
 * character of a text took most of the first Search (26.12). A name of more
 * than one character is never one character, so it is left out.
 */
function writingAs(characters: ReadonlyMap<string, string>): (text: string) => string {
  const single = [...characters.keys()].filter((character) => Array.from(character).length === 1);
  if (single.length === 0) return (text) => text;
  const codePoint = (character: string) => `\\u{${(character.codePointAt(0) ?? 0).toString(16)}}`;
  const pattern = new RegExp(`[${single.map(codePoint).join('')}]`, 'gu');
  return (text) => text.replace(pattern, (character) => characters.get(character) ?? character);
}

/** How a text reads with its Stress marks taken out and its letters composed. */
const withoutStressMarks = (text: string): string =>
  text.normalize('NFD').replaceAll(STRESS_MARK, '').normalize('NFC');

/** The characters most texts are written in: up to the end of Cyrillic Supplement, and the dashes, quotes and dots. */
const COMMON_CHARACTERS: readonly (readonly [from: number, to: number])[] = [
  [0x0000, 0x052f],
  [0x2010, 0x2027],
];

/**
 * A text of nothing but common characters that are no marks and read the same
 * without Stress marks, so it has none to take out and no letter to compose:
 * most texts. To normalize a text is a call out of JavaScript on Android,
 * the most of the time a Comparison Key took there (01.01). The characters
 * are tried once, on the first text.
 */
let plainText: RegExp | undefined;
function isPlain(text: string): boolean {
  plainText ??= new RegExp(
    `^[${COMMON_CHARACTERS.flatMap(([from, to]) =>
      Array.from({ length: to - from + 1 }, (_, place) => from + place),
    )
      .filter((code) => {
        const character = String.fromCharCode(code);
        return !/\p{M}/u.test(character) && withoutStressMarks(character) === character;
      })
      .map((code) => `\\u${code.toString(16).padStart(4, '0')}`)
      .join('')}]*$`,
  );
  return plainText.test(text);
}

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
   * The word in lower case without the reflexive ending `isReflexive` finds
   * («знатися» → «знати»); in lower case as it is when it has none.
   */
  withoutReflexiveEnding(word: string): string;
  /** The text in lower case, by the Edition's locale, as every Comparison Key folds it. */
  lowerCase(text: string): string;
  /** The text in upper case, by the Edition's locale. */
  upperCase(text: string): string;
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
  languageTraits: { apostrophes = [], sortLocale, reflexiveEndings = [] },
  searchLetters,
}: TextComparisonEdition): TextComparison {
  const [apostrophe] = apostrophes;
  const readAsApostrophe = new Set(apostrophes);
  const isApostrophe = (character: string) => readAsApostrophe.has(character);
  const lowerCase = foldsCaseItsOwnWay(sortLocale)
    ? keptPerText((text) => text.toLocaleLowerCase(sortLocale))
    : (text: string) => text.toLowerCase();
  const upperCase = foldsCaseItsOwnWay(sortLocale)
    ? (text: string) => text.toLocaleUpperCase(sortLocale)
    : (text: string) => text.toUpperCase();
  const withApostrophe = writingAs(
    new Map(apostrophe === undefined ? [] : apostrophes.map((other) => [other, apostrophe])),
  );
  const withSearchLetters = writingAs(new Map(Object.entries(searchLetters)));
  /** The text as every Comparison Key writes it, before its ends are dropped. */
  const keyOf = (text: string) =>
    withApostrophe(lowerCase(isPlain(text) ? text : withoutStressMarks(text)));
  const keyed = keptPerText(keyOf);
  const typedAnswer = keptPerText((text) => keyOf(text).trim());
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
    searchQuery: keptPerText((text) => withSearchLetters(typedAnswer(text))),
    definition: keptPerText((text) => {
      const key = keyOf(text).trim();
      // Most texts have single spaces alone, which there is nothing to write anew of.
      return /\s\s|[^\S ]/.test(key) ? key.replace(/\s+/g, ' ') : key;
    }),
  };
  /** The reflexive ending a word given in lower case, with no Stress mark, ends in, after letters of its own. */
  const reflexiveEndingsLowerCase = reflexiveEndings.map(lowerCase);
  const reflexiveEndingOf = (plain: string): string | undefined =>
    reflexiveEndingsLowerCase.find(
      (ending) => plain.length > ending.length && plain.endsWith(ending),
    );

  return {
    key: (text, purpose) => keyFor[purpose](text),
    same: (one, other, purpose) => keyFor[purpose](one) === keyFor[purpose](other),
    find,
    isApostrophe,
    isReflexive: (lemma) => reflexiveEndingOf(typedAnswer(lemma)) !== undefined,
    withoutReflexiveEnding: (word) => {
      const plain = lowerCase(word);
      return plain.slice(0, plain.length - (reflexiveEndingOf(plain)?.length ?? 0));
    },
    lowerCase,
    upperCase,
    apostrophe,
  };
}
