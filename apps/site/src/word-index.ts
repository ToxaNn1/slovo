import { STRESS_MARK, type Word } from '@slovo/contracts';

/** A letter of the alphabet index and the last part of its page's address. */
export interface IndexLetter {
  letter: string;
  slug: string;
}

/** The Ukrainian alphabet in its order, each letter with its own slug (no two alike). */
export const ALPHABET: readonly IndexLetter[] = [
  ['а', 'a'],
  ['б', 'b'],
  ['в', 'v'],
  ['г', 'h'],
  ['ґ', 'g'],
  ['д', 'd'],
  ['е', 'e'],
  ['є', 'ye'],
  ['ж', 'zh'],
  ['з', 'z'],
  ['и', 'y'],
  ['і', 'i'],
  ['ї', 'yi'],
  ['й', 'j'],
  ['к', 'k'],
  ['л', 'l'],
  ['м', 'm'],
  ['н', 'n'],
  ['о', 'o'],
  ['п', 'p'],
  ['р', 'r'],
  ['с', 's'],
  ['т', 't'],
  ['у', 'u'],
  ['ф', 'f'],
  ['х', 'kh'],
  ['ц', 'ts'],
  ['ч', 'ch'],
  ['ш', 'sh'],
  ['щ', 'shch'],
  ['ю', 'yu'],
  ['я', 'ya'],
].map(([letter, slug]) => ({ letter: letter ?? '', slug: slug ?? '' }));

const collator = new Intl.Collator('uk', { sensitivity: 'base', ignorePunctuation: true });

/** A Lemma without Stress marks, for sorting and for its first letter. */
const plain = (lemma: string) => lemma.replaceAll(STRESS_MARK, '');

/** Words in the order of the Ukrainian alphabet by Lemma; of two alike, the first by id. */
export function alphabetical<T extends Pick<Word, 'id' | 'lemma'>>(words: readonly T[]): T[] {
  return [...words].sort(
    (a, b) => collator.compare(plain(a.lemma), plain(b.lemma)) || (a.id < b.id ? -1 : 1),
  );
}

/** The index letter a Lemma starts with, or none when it starts with no letter of the alphabet. */
export function letterOf(lemma: string): IndexLetter | undefined {
  const first = Array.from(plain(lemma).trim().toLowerCase())[0];
  return ALPHABET.find(({ letter }) => letter === first);
}

/** The Words under each letter, alphabetical; a letter no Lemma starts with is left out. */
export function wordsByLetter<T extends Pick<Word, 'id' | 'lemma'>>(
  words: readonly T[],
): { letter: IndexLetter; words: T[] }[] {
  const sorted = alphabetical(words);
  return ALPHABET.map((letter) => ({
    letter,
    words: sorted.filter((word) => letterOf(word.lemma)?.slug === letter.slug),
  })).filter((group) => group.words.length > 0);
}

/** The Words just before and after a Word in the alphabet, none past either end. */
export function alphabetNeighbours<T extends Pick<Word, 'id' | 'lemma'>>(
  word: Pick<Word, 'id'>,
  sorted: readonly T[],
): { previous: T | undefined; next: T | undefined } {
  const at = positionsOf(sorted).get(word.id);
  if (at === undefined) return { previous: undefined, next: undefined };
  return { previous: sorted[at - 1], next: sorted[at + 1] };
}

/** Each Word's place in a sorted list, built once per list, which every Word page shares. */
const positions = new WeakMap<readonly object[], ReadonlyMap<string, number>>();

function positionsOf(sorted: readonly Pick<Word, 'id'>[]): ReadonlyMap<string, number> {
  const known = positions.get(sorted);
  if (known !== undefined) return known;
  const built = new Map(sorted.map(({ id }, at) => [id, at]));
  positions.set(sorted, built);
  return built;
}

/**
 * A number with the noun phrase in its Ukrainian form: «1 слово», «3 слова»,
 * «5 слів», the number grouped the Ukrainian way. The forms go one, few
 * (2–4), many.
 */
export function countOf(n: number, [one, few, many]: readonly [string, string, string]): string {
  const tens = n % 100;
  const units = n % 10;
  const form =
    tens >= 11 && tens <= 14 ? many : units === 1 ? one : units >= 2 && units <= 4 ? few : many;
  return `${n.toLocaleString('uk')} ${form}`;
}

/** The forms of «слово» for countOf. */
export const WORDS = ['слово', 'слова', 'слів'] as const;

/** The forms of «рідкісне українське слово» for countOf. */
export const RARE_WORDS = [
  'рідкісне українське слово',
  'рідкісні українські слова',
  'рідкісних українських слів',
] as const;
