import { fill, type EditionStrings } from '@slovo/contracts';
import { STRESS_MARK, withoutStress } from './stress';

type StressStrings = Pick<EditionStrings['wordCard'], 'stress' | 'stressOr' | 'stressOrdinals'>;

/**
 * What VoiceOver reads for text with Stress, such as a Lemma or a stress
 * trap's form: the text without its Stress marks, which break a word in the
 * voices, then where the Stress falls («наголос на а»). When every valid
 * Stress falls on the same letter, its places in the word tell them apart
 * («наголос на перше або друге у»). The text alone when it has no stressed
 * vowel.
 */
export function stressLabel(
  { stress, stressOr, stressOrdinals }: StressStrings,
  text: string,
  stressedVowels: readonly string[],
): string {
  const spoken = withoutStress(text);
  if (stressedVowels.length === 0) return spoken;
  const [letter] = stressedVowels;
  const ordinals = placesOfOneLetter(text, stressedVowels)?.flatMap(
    (place) => stressOrdinals[place] ?? [],
  );
  const vowels =
    ordinals?.length === stressedVowels.length
      ? `${ordinals.join(` ${stressOr} `)} ${letter ?? ''}`
      : stressedVowels.join(` ${stressOr} `);
  return `${spoken}, ${fill(stress, { vowels })}`;
}

/**
 * The zero-based places, among all the letter's occurrences in the text, of
 * the stressed vowels when there are several and they are all one letter.
 * Undefined when they differ, or when the text neither marks its Stress nor
 * stresses every occurrence of the letter, so the places cannot be known.
 */
function placesOfOneLetter(text: string, stressedVowels: readonly string[]): number[] | undefined {
  const [letter] = stressedVowels;
  if (stressedVowels.length < 2 || stressedVowels.some((vowel) => vowel !== letter))
    return undefined;
  const characters = Array.from(text);
  const occurrences = characters.filter((character) => character === letter);
  if (text.includes(STRESS_MARK)) {
    const places: number[] = [];
    let seen = 0;
    characters.forEach((character, position) => {
      if (character !== letter) return;
      if (characters[position + 1] === STRESS_MARK) places.push(seen);
      seen += 1;
    });
    return places.length === stressedVowels.length ? places : undefined;
  }
  return occurrences.length === stressedVowels.length
    ? occurrences.map((_, place) => place)
    : undefined;
}
