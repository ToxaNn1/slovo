/** The hero's Word as the page carries it to its script; no runtime imports, so it stays small in the browser. */

/** A Word the hero's stars gather into: its letters, the same with the Stress marked, and what it means. */
export interface HeroWord {
  letters: string;
  stressed: string;
  meaning: string;
}

const isHeroWord = (value: unknown): value is HeroWord =>
  typeof value === 'object' &&
  value !== null &&
  'letters' in value &&
  typeof value.letters === 'string' &&
  value.letters !== '' &&
  'stressed' in value &&
  typeof value.stressed === 'string' &&
  'meaning' in value &&
  typeof value.meaning === 'string';

/** The hero's Words from the JSON the page carries; anything else in it is left out. */
export function parseHeroWords(json: string): HeroWord[] {
  let value: unknown;
  try {
    value = JSON.parse(json);
  } catch {
    return [];
  }
  if (!Array.isArray(value)) return [];
  return value.filter(isHeroWord).map(({ letters, stressed, meaning }) => ({
    letters,
    stressed,
    meaning,
  }));
}

/** The items in a random order, every order as likely (Fisher–Yates); the given list stays as it is. */
export function shuffled<T>(items: readonly T[], random: () => number = Math.random): T[] {
  const rest = [...items];
  const order: T[] = [];
  while (rest.length > 0) order.push(...rest.splice(Math.floor(random() * rest.length), 1));
  return order;
}
