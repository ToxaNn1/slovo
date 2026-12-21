import type { Word } from '@slovo/contracts';

import type { HeroWord } from './hero-word';
import { lemmaParts } from './word-page';

// The page's script reads the Words from `hero-word`, which imports nothing, so the
// contracts never reach the browser.
export { parseHeroWords, type HeroWord } from './hero-word';

/** The Words the owner picked for the hero (16.12), in the order they come. */
const PICKED = ['гризота', 'сизигія', 'залюбки'];
const COUNT = 3;
/** The longest Lemma the stars still spell legibly across a phone. */
const MAX_LETTERS = 8;

type HeroSource = Pick<
  Word,
  'id' | 'lemma' | 'stress' | 'rarity' | 'primaryDefinition' | 'shortDefinition'
>;

/**
 * The hero's three Words: the picked ones that are live, then other rare
 * one-word Lemmas short enough to spell in stars, in id order.
 */
export function heroWords(words: readonly HeroSource[]): HeroWord[] {
  const byLemma = new Map(words.map((word) => [word.lemma, word]));
  const picked = PICKED.flatMap((lemma) => byLemma.get(lemma) ?? []);
  const others = words.filter(
    (word) =>
      !picked.includes(word) &&
      word.rarity >= 4 &&
      /^\p{L}+$/u.test(word.lemma) &&
      Array.from(word.lemma).length <= MAX_LETTERS,
  );
  return [...picked, ...others].slice(0, COUNT).map((word) => ({
    letters: word.lemma.toLocaleUpperCase('uk'),
    stressed: lemmaParts(word)
      .map((part) => part.text)
      .join('')
      .toLocaleUpperCase('uk'),
    meaning: word.shortDefinition ?? word.primaryDefinition,
  }));
}
