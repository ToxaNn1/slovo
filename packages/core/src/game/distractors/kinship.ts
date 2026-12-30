import type { TextComparison } from '../../text/text-comparison';
import { nearlyAlike } from './letters';

/** What the kinship of two texts reads of the Edition's text comparison. */
export type KinshipComparison = Pick<TextComparison, 'lowerCase' | 'withoutReflexiveEnding'>;

/** The fewest letters in a row two words share for one to carry the other's root. */
const ROOT_LETTERS = 4;

/** The longest run of letters the two texts share, compared as given. */
function longestSharedRun(one: string, other: string): number {
  let longest = 0;
  let previous: number[] = Array.from({ length: other.length + 1 }, () => 0);
  for (let row = 1; row <= one.length; row += 1) {
    const current: number[] = Array.from({ length: other.length + 1 }, () => 0);
    for (let column = 1; column <= other.length; column += 1) {
      if (one[row - 1] !== other[column - 1]) continue;
      const run = (previous[column - 1] ?? 0) + 1;
      current[column] = run;
      if (run > longest) longest = run;
    }
    previous = current;
  }
  return longest;
}

/**
 * Whether two words read as sharing a root: in lower case, the Edition's
 * reflexive endings left out («знатися» and «боятися» share none), they share
 * a run of at least four letters that is at least half the shorter word
 * («ойконім», «епонім»; «кобза», «кобзар»). A rough, language-agnostic sign:
 * it takes a long common ending for a root too («-ування»), so a Round only
 * puts two such words side by side when nothing else is left.
 */
export function sharesRoot(comparison: KinshipComparison, one: string, other: string): boolean {
  const plainOne = comparison.withoutReflexiveEnding(one);
  const plainOther = comparison.withoutReflexiveEnding(other);
  const run = longestSharedRun(plainOne, plainOther);
  return run >= ROOT_LETTERS && run * 2 >= Math.min(plainOne.length, plainOther.length);
}

/** The fewest letters of the shorter word for a letter or two apart to read as a look-alike, not as two short words. */
const LOOK_ALIKE_LETTERS = 5;

/**
 * Whether two words look alike: in lower case, of five letters or more, a
 * few letters apart at most (see `nearlyAlike`), a root of their own shared
 * or not («відсіля», «відтіля»). A reader tells the right one by its look,
 * so a Round only puts two such words side by side when nothing else is
 * left (QA 10.12).
 */
export function looksAlike(comparison: KinshipComparison, one: string, other: string): boolean {
  if (Math.min(one.length, other.length) < LOOK_ALIKE_LETTERS) return false;
  return nearlyAlike(comparison.lowerCase(one), comparison.lowerCase(other));
}

/** The words of a text, in lower case: its runs of letters and marks. */
const wordsOf = (comparison: KinshipComparison, text: string): string[] =>
  comparison.lowerCase(text).match(/[\p{L}\p{M}]+/gu) ?? [];

/** Whether a word of the text shares a root with the word (see `sharesRoot`), another form of it included. */
export const holdsRootOf = (comparison: KinshipComparison, text: string, word: string): boolean =>
  wordsOf(comparison, text).some((each) => sharesRoot(comparison, each, word));

/** The fewest letters of a word that count towards what a Definition says. */
const MEANING_WORD_LETTERS = 3;

/** How many first letters of a word stand for it, so two forms of one word count as one. */
const STEM_LETTERS = 5;

/** The share of the shorter Definition's words the other must hold for the two to read as one. */
const SAME_MEANING_SHARE = 0.7;

/** The stems of a Definition's words of three letters or more. */
const stemsOf = (comparison: KinshipComparison, text: string): Set<string> =>
  new Set(
    wordsOf(comparison, text)
      .filter((each) => each.length >= MEANING_WORD_LETTERS)
      .map((each) => each.slice(0, STEM_LETTERS)),
  );

/**
 * Whether two Definitions read as one, so a reader could rightly pick
 * either: the shorter's words, two at least, each by its first five letters
 * and those under three letters left out, are at least 70% the other's
 * («Назва населеного пункту», «Назва населених пунктів»).
 */
export function nearlySame(comparison: KinshipComparison, one: string, other: string): boolean {
  const ones = stemsOf(comparison, one);
  const others = stemsOf(comparison, other);
  const [fewer, more] = ones.size <= others.size ? [ones, others] : [others, ones];
  if (fewer.size === 0) return false;
  if (fewer.size === 1) return more.size === 1 && [...fewer].every((stem) => more.has(stem));
  const shared = [...fewer].filter((stem) => more.has(stem)).length;
  return shared >= SAME_MEANING_SHARE * fewer.size;
}

/** The least share of the longer option the shorter one's length is, for neither to stand out. */
const LENGTH_SHARE = 0.6;

/** How many characters apart two options may be whatever their share, so short ones always fit. */
const LENGTH_SLACK = 12;

/**
 * Whether two options are of a like length, so a reader can't tell the
 * right one by it: the shorter is at least 60% of the longer, or at most 12
 * characters shorter.
 */
export function lengthsFit(one: string, other: string): boolean {
  const shorter = Math.min(one.length, other.length);
  const longer = Math.max(one.length, other.length);
  return longer - shorter <= LENGTH_SLACK || shorter >= LENGTH_SHARE * longer;
}
