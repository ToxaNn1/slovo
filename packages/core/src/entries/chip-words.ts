import type { Register, Word } from '@slovo/contracts';

/** What the Words on a Card back share with the card's Word. */
export type ChipWordsLike =
  /** Its Category alone. */
  | 'category'
  /** Its part of speech and gender. */
  | 'partOfSpeech'
  /** Its region. */
  | 'region'
  /** This register label. */
  | Register;

/** How many Words a Card back lists. */
const WORDS_ON_A_BACK = 3;

/** What of a Word decides whether it is like another. */
type Traits = Pick<Word, 'partOfSpeech'> & {
  readonly registers: readonly Register[];
  readonly gender?: Word['gender'] | undefined;
  readonly region?: string | undefined;
};

function isLike(like: ChipWordsLike, word: Traits, other: Traits): boolean {
  switch (like) {
    case 'category':
      return true;
    case 'partOfSpeech':
      return other.partOfSpeech === word.partOfSpeech && other.gender === word.gender;
    case 'region':
      return word.region !== undefined && other.region === word.region;
    default:
      return other.registers.includes(like);
  }
}

/**
 * Up to 3 Words for the Card back of the Word: those after it in `words`,
 * the live Words of its Category in the Language Pack's order, round again
 * from the first, that are like it; never the Word itself. A Word the list
 * doesn't have, a Retired one, starts from the first.
 */
export function chipWords<Listed extends Traits & Pick<Word, 'id'>>(
  words: readonly Listed[],
  word: Traits & { readonly wordId: string },
  like: ChipWordsLike,
): readonly Listed[] {
  const place = words.findIndex(({ id }) => id === word.wordId);
  return [...words.slice(place + 1), ...words.slice(0, Math.max(place, 0))]
    .filter((other) => isLike(like, word, other))
    .slice(0, WORDS_ON_A_BACK);
}
