import type { Word } from '@slovo/contracts';

import { shuffled, type HeroWord } from './hero-word';
import { lemmaParts } from './word-page';

// The page's script reads the Words from `hero-word`, which imports nothing, so the
// contracts never reach the browser.
export { parseHeroWords, type HeroWord } from './hero-word';

/** How many Words a build puts on the page; the browser shuffles them on every visit. */
const COUNT = 100;
/** The longest Lemma the stars still spell legibly across a phone. */
const MAX_LETTERS = 8;
/** The longest meaning that leaves the stars their room over it: three lines on a phone. */
const MAX_MEANING = 90;

type HeroSource = Pick<Word, 'lemma' | 'stress' | 'primaryDefinition' | 'shortDefinition'>;

/**
 * The Words the hero draws from: a random pick of the live ones of any Rarity,
 * the one-word Lemmas short enough to spell in stars whose meaning fits the card.
 */
export function heroWords(
  words: readonly HeroSource[],
  random: () => number = Math.random,
): HeroWord[] {
  const fitting = words.filter(
    (word) =>
      /^\p{L}+$/u.test(word.lemma) &&
      Array.from(word.lemma).length <= MAX_LETTERS &&
      Array.from(meaningOf(word)).length <= MAX_MEANING,
  );
  return shuffled(fitting, random)
    .slice(0, COUNT)
    .map((word) => ({
      letters: word.lemma.toLocaleUpperCase('uk'),
      stressed: lemmaParts(word)
        .map((part) => part.text)
        .join('')
        .toLocaleUpperCase('uk'),
      meaning: meaningOf(word),
    }));
}

const meaningOf = (word: HeroSource) => word.shortDefinition ?? word.primaryDefinition;
