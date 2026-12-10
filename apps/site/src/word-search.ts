/**
 * The site's Word search: the suggestions under the search field on the
 * dictionary pages. It reads a query the way the app's Search does: no
 * Stress marks, lower case, each apostrophe as the Edition's first, the
 * Edition's Search letters as the ones they map to (ґ as г), and a query typed
 * on the Latin layout as the Edition's own keys. The index is built at the
 * build and fetched by the page once, on the reader's first touch of the field.
 */

/** How the Edition reads a query, from its Language Traits and Search letters. */
export interface SearchRules {
  apostrophes: readonly string[];
  searchLetters: Readonly<Record<string, string>>;
  latinKeys: Readonly<Record<string, string>>;
}

/** One live Word in the index: its Lemma with Stress marks, its page slug, its primary Definition. */
export type IndexedWord = readonly [lemma: string, slug: string, definition: string];

export interface SearchIndex {
  rules: SearchRules;
  words: readonly IndexedWord[];
}

/** A suggestion: a Word found by its Lemma, or «за значенням» by its Definition. */
export interface Suggestion {
  lemma: string;
  slug: string;
  definition: string;
  by: 'lemma' | 'meaning';
}

/** A query must be this long before Definitions are searched too, as in the app. */
const MEANING_MIN_LENGTH = 3;

/** The text as the search compares it. */
export function searchKey(text: string, rules: SearchRules): string {
  const [apostrophe] = rules.apostrophes;
  const plain = text
    .normalize('NFD')
    .replaceAll('́', '')
    .normalize('NFC')
    .toLocaleLowerCase('uk')
    .trim();
  return Array.from(plain, (letter) =>
    apostrophe !== undefined && rules.apostrophes.includes(letter)
      ? apostrophe
      : (rules.searchLetters[letter] ?? letter),
  ).join('');
}

/** Whether a word of the key starts with the query; a word starts after a space, a hyphen or a sign. */
function startsAWord(key: string, query: string): boolean {
  for (let at = key.indexOf(query); at !== -1; at = key.indexOf(query, at + 1))
    if (at === 0 || !/[\p{L}ʼ]/u.test(key.charAt(at - 1))) return true;
  return false;
}

/**
 * Up to `limit` suggestions for a query: the Lemmas that match, the exact
 * one first, then by the alphabet; then, for a query of three letters or
 * more, the Words whose Definition has a word starting with it. A query on
 * the Latin layout is read as the Edition's keys when it finds nothing as typed.
 */
export function suggest(index: SearchIndex, query: string, limit = 8): Suggestion[] {
  const found = suggestFor(index, searchKey(query, index.rules), limit);
  if (found.length > 0) return found;
  const typed = Array.from(query.toLowerCase(), (key) => index.rules.latinKeys[key] ?? key).join(
    '',
  );
  return typed === query.toLowerCase()
    ? []
    : suggestFor(index, searchKey(typed, index.rules), limit);
}

const collator = new Intl.Collator('uk');

interface Keyed {
  suggestion: Omit<Suggestion, 'by'>;
  lemmaKey: string;
  definitionKey: string;
}

/** Each Word with its keys, worked out once per index rather than on every key press. */
const keyedIndexes = new WeakMap<SearchIndex, readonly Keyed[]>();

function keysOf(index: SearchIndex): readonly Keyed[] {
  let keyed = keyedIndexes.get(index);
  if (keyed === undefined) {
    keyed = index.words.map(([lemma, slug, definition]) => ({
      suggestion: { lemma, slug, definition },
      lemmaKey: searchKey(lemma, index.rules),
      definitionKey: searchKey(definition, index.rules),
    }));
    keyedIndexes.set(index, keyed);
  }
  return keyed;
}

function suggestFor(index: SearchIndex, query: string, limit: number): Suggestion[] {
  if (query === '') return [];
  const keyed = keysOf(index);
  const byLemma = keyed
    .filter(({ lemmaKey }) => startsAWord(lemmaKey, query))
    .sort(
      (a, b) =>
        Number(b.lemmaKey === query) - Number(a.lemmaKey === query) ||
        Number(b.lemmaKey.startsWith(query)) - Number(a.lemmaKey.startsWith(query)) ||
        collator.compare(a.lemmaKey, b.lemmaKey),
    )
    .map(({ suggestion }) => ({ ...suggestion, by: 'lemma' as const }));
  if (
    byLemma.length >= limit ||
    [...new Intl.Segmenter('uk').segment(query)].length < MEANING_MIN_LENGTH
  )
    return byLemma.slice(0, limit);
  const shown = new Set(byLemma.map(({ slug }) => slug));
  const byMeaning = keyed
    .filter(
      ({ suggestion, definitionKey }) =>
        !shown.has(suggestion.slug) && startsAWord(definitionKey, query),
    )
    .map(({ suggestion }) => ({ ...suggestion, by: 'meaning' as const }));
  return [...byLemma, ...byMeaning].slice(0, limit);
}
