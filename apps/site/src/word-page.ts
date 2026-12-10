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

/**
 * The letters of the Lemma's longest run with no space or hyphen, where a line
 * may break: the hero heading takes its size from it so the run fits on one line.
 */
export function longestRun(lemma: string): number {
  return Math.max(...lemma.split(/[\s-]+/u).map((run) => Array.from(run).length));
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
  const rowKin = new Set(
    rows
      .map((row) => [row.dominant, ...row.members].map(({ text }) => plain(text)))
      .filter((texts) => texts.includes(lemma))
      .flat(),
  );
  const sameCategory = words
    .filter((other) => other.categoryId === word.categoryId)
    .sort((a, b) => (a.id < b.id ? -1 : 1));
  const at = sameCategory.findIndex((other) => other.id === word.id);
  const following = [...sameCategory.slice(at + 1), ...sameCategory.slice(0, Math.max(at, 0))];
  const byId = [...words].sort((a, b) => (a.id < b.id ? -1 : 1));
  const tiers = [
    byId.filter((other) => named.has(plain(other.lemma))),
    byId.filter((other) => [...other.synonyms, ...other.antonyms].map(plain).includes(lemma)),
    byId.filter((other) => rowKin.has(plain(other.lemma))),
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
  const byLemma = new Map<string, string>();
  for (const word of [...words].sort((a, b) => (a.id < b.id ? -1 : 1))) {
    const slug = slugs.get(word.id);
    if (slug !== undefined && !byLemma.has(plain(word.lemma))) byLemma.set(plain(word.lemma), slug);
  }
  return synonyms.map((text) => ({ text, slug: byLemma.get(plain(text)) }));
}

/** The page's meta description: the primary definition, cut at a word near 155 characters. */
export function metaDescription({
  lemma,
  primaryDefinition,
}: Pick<Word, 'lemma' | 'primaryDefinition'>): string {
  const text = `${lemma} — ${primaryDefinition}`;
  if (text.length <= 155) return text;
  const cut = text.slice(0, 154);
  return `${cut.slice(0, cut.lastIndexOf(' ')).replace(/[\s,;:.—-]+$/, '')}…`;
}
