import { STRESS_MARK, type Word } from '@slovo/contracts';

import type { LandingEdition } from './edition';

/** A run of a Lemma's letters, the stressed vowel with its mark on its own. */
export interface LemmaPart {
  text: string;
  stressed: boolean;
}

/** The Lemma in runs, so a page can colour each stressed vowel. */
export function lemmaParts({ lemma, stress }: Pick<Word, 'lemma' | 'stress'>): LemmaPart[] {
  const stressed = new Set(stress);
  const parts: LemmaPart[] = [];
  Array.from(lemma).forEach((letter, position) => {
    if (stressed.has(position)) parts.push({ text: `${letter}${STRESS_MARK}`, stressed: true });
    else {
      const last = parts.at(-1);
      if (last !== undefined && !last.stressed) last.text += letter;
      else parts.push({ text: letter, stressed: false });
    }
  });
  return parts;
}

/** The width of a letter of the word font at its heaviest, in em, rounded up. */
function letterWidth(letter: string): number {
  if (/[іїʼ’'-]/iu.test(letter)) return 0.35;
  if (/[жфшщ]/iu.test(letter)) return 1.25;
  if (/[мю]/iu.test(letter)) return 1.1;
  return /д/iu.test(letter) ? 0.9 : 0.82;
}

/**
 * The width in em of the Lemma's widest run with no space or hyphen, where a
 * line may break: the hero heading takes its size from it so the run fits on
 * one line.
 */
export function widestRun(lemma: string): number {
  const widths = lemma
    .split(/\s+|(?<=-)/u)
    .map((run) => Array.from(run).reduce((sum, letter) => sum + letterWidth(letter), 0));
  return Number(Math.max(...widths).toFixed(2));
}

/** The part of speech with a noun's gender, as the Edition writes it: «іменник, чоловічий рід». */
export function grammarLine(
  { partOfSpeech, gender }: Pick<Word, 'partOfSpeech' | 'gender'>,
  labels: Pick<LandingEdition['wordCard'], 'partsOfSpeech' | 'genders' | 'partOfSpeechWithGender'>,
): string {
  const part = labels.partsOfSpeech[partOfSpeech].full;
  if (gender === undefined) return part;
  return labels.partOfSpeechWithGender
    .replace('{partOfSpeech}', part)
    .replace('{gender}', labels.genders[gender].full);
}

/** The five rarity bars, the lit ones first. */
export function rarityBars(rarity: Word['rarity']): boolean[] {
  return [1, 2, 3, 4, 5].map((step) => step <= rarity);
}

/** What similar Words are chosen by. */
type Similar = Pick<Word, 'id' | 'lemma' | 'categoryId' | 'partOfSpeech' | 'synonyms' | 'antonyms'>;

/** The texts of a Synonym Row a similar Word may share with the page's Word. */
interface RowTexts {
  dominant: { text: string };
  members: readonly { text: string }[];
}

const byIdOrder = (a: { id: string }, b: { id: string }) => (a.id < b.id ? -1 : 1);

/** Positions in a list of Words, each list in the Words' id order. */
interface SimilarIndex {
  /** The Words of each Lemma. */
  byLemma: ReadonlyMap<string, readonly number[]>;
  /** The Words that name a Lemma as a Synonym or an Antonym. */
  naming: ReadonlyMap<string, readonly number[]>;
  /** The Words of each Category. */
  byCategory: ReadonlyMap<string, readonly number[]>;
}

/** The texts of every Synonym Row each text stands in, built once per list of Rows, which every Word page shares. */
const rowKins = new WeakMap<readonly RowTexts[], ReadonlyMap<string, readonly string[]>>();

function rowKinOf(rows: readonly RowTexts[]): ReadonlyMap<string, readonly string[]> {
  const known = rowKins.get(rows);
  if (known !== undefined) return known;
  const kin = new Map<string, string[]>();
  for (const row of rows) {
    const texts = [row.dominant, ...row.members].map(({ text }) => plain(text));
    for (const text of new Set(texts)) {
      const list = kin.get(text);
      if (list === undefined) kin.set(text, [...texts]);
      else list.push(...texts);
    }
  }
  rowKins.set(rows, kin);
  return kin;
}

/** Built once per list of Words, which every Word page shares, so a page costs no pass over them all. */
const similarIndexes = new WeakMap<readonly Similar[], SimilarIndex>();

function similarIndex(words: readonly Similar[]): SimilarIndex {
  const known = similarIndexes.get(words);
  if (known !== undefined) return known;
  const push = (map: Map<string, number[]>, key: string, at: number) => {
    const list = map.get(key);
    if (list === undefined) map.set(key, [at]);
    else if (list.at(-1) !== at) list.push(at);
  };
  const byLemma = new Map<string, number[]>();
  const naming = new Map<string, number[]>();
  const byCategory = new Map<string, number[]>();
  const inIdOrder = words.map((word, at) => ({ id: word.id, word, at })).sort(byIdOrder);
  for (const { word, at } of inIdOrder) {
    push(byLemma, plain(word.lemma), at);
    for (const text of [...word.synonyms, ...word.antonyms]) push(naming, plain(text), at);
    push(byCategory, word.categoryId, at);
  }
  const index = { byLemma, naming, byCategory };
  similarIndexes.set(words, index);
  return index;
}

/**
 * The live Words a Word page offers next, closest first: the Words it names
 * as Synonyms or Antonyms or that name it, then the Words of a Synonym Row it
 * stands in, then the Words of its Category of its part of speech, then the
 * rest of its Category. Inside a Category the Words follow it in id order,
 * wrapping round, so every page shows different ones.
 */
export function similarWords<T extends Similar>(
  word: T,
  words: readonly T[],
  rows: readonly RowTexts[],
  count = 6,
): T[] {
  const lemma = plain(word.lemma);
  const named = new Set([...word.synonyms, ...word.antonyms].map(plain));
  const rowKin = rowKinOf(rows).get(lemma) ?? [];
  const index = similarIndex(words);
  const at = (positions: readonly number[] | undefined) =>
    (positions ?? []).flatMap((position) => words[position] ?? []);
  const sameCategory = at(index.byCategory.get(word.categoryId));
  const here = sameCategory.findIndex((other) => other.id === word.id);
  const following = [...sameCategory.slice(here + 1), ...sameCategory.slice(0, Math.max(here, 0))];
  const withLemmas = (lemmas: Iterable<string>) =>
    [...new Set([...lemmas].flatMap((text) => at(index.byLemma.get(text))))].sort(byIdOrder);
  const tiers = [
    withLemmas(named),
    at(index.naming.get(lemma)),
    withLemmas(rowKin),
    following.filter((other) => other.partOfSpeech === word.partOfSpeech),
    following,
  ];
  const chosen = new Map<string, T>();
  for (const other of tiers.flat()) {
    if (other.id !== word.id && plain(other.lemma) !== lemma && !chosen.has(other.id))
      chosen.set(other.id, other);
  }
  return [...chosen.values()].slice(0, count);
}

/** How a Synonym or a Lemma is matched to a page: no Stress marks, lower case. */
const plain = (text: string) => text.replaceAll(STRESS_MARK, '').toLowerCase().trim();

/**
 * Each Synonym with the slug of the Word page it names, or none when no live
 * Word has that Lemma. Of two Words with one Lemma, the first by id wins.
 */
export function synonymLinks(
  synonyms: readonly string[],
  words: readonly Pick<Word, 'id' | 'lemma'>[],
  slugs: ReadonlyMap<string, string>,
): { text: string; slug: string | undefined }[] {
  const byLemma = slugsByLemma(words, slugs);
  return synonyms.map((text) => ({ text, slug: byLemma.get(plain(text)) }));
}

/** Each Lemma's slug, the lowest id's when Lemmas repeat; built once per list of Words, which every Word page shares. */
const lemmaSlugs = new WeakMap<object, WeakMap<object, ReadonlyMap<string, string>>>();

function slugsByLemma(
  words: readonly Pick<Word, 'id' | 'lemma'>[],
  slugs: ReadonlyMap<string, string>,
): ReadonlyMap<string, string> {
  const forWords = lemmaSlugs.get(words) ?? new WeakMap<object, ReadonlyMap<string, string>>();
  lemmaSlugs.set(words, forWords);
  const known = forWords.get(slugs);
  if (known !== undefined) return known;
  const byLemma = new Map<string, string>();
  for (const word of [...words].sort((a, b) => (a.id < b.id ? -1 : 1))) {
    const slug = slugs.get(word.id);
    if (slug !== undefined && !byLemma.has(plain(word.lemma))) byLemma.set(plain(word.lemma), slug);
  }
  forWords.set(slugs, byLemma);
  return byLemma;
}

/**
 * The page's meta description: the Lemma, a dash and the primary definition
 * going on in lower case, as one sentence, cut at a word near 155 characters.
 * An abbreviation that opens the definition keeps its capitals.
 */
export function metaDescription({
  lemma,
  primaryDefinition,
}: Pick<Word, 'lemma' | 'primaryDefinition'>): string {
  const [first = '', second = ''] = Array.from(primaryDefinition);
  const abbreviation = second !== second.toLowerCase();
  const definition = abbreviation
    ? primaryDefinition
    : `${first.toLowerCase()}${primaryDefinition.slice(first.length)}`;
  const text = `${lemma} — ${definition}`;
  if (text.length <= 155) return text;
  const cut = text.slice(0, 154);
  return `${cut.slice(0, cut.lastIndexOf(' ')).replace(/[\s,;:.—-]+$/, '')}…`;
}
