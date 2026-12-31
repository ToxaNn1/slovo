/** A no-break space, which holds the words on its sides on one line. */
const NO_BREAK = ' ';

/**
 * The text as drawn with its last word held to the word before it by a
 * no-break space, so a short last word such as «тем.» never stands alone
 * on the last line (QA 10.12). A text of one or two words stays free to wrap.
 * One space is swapped for one character, so a range in the text still holds.
 */
export function unwidowed(text: string): string {
  const last = text.lastIndexOf(' ');
  if (last <= 0 || text.slice(0, last).trim().split(/\s+/u).length < 2) return text;
  return `${text.slice(0, last)}${NO_BREAK}${text.slice(last + 1)}`;
}

/**
 * The text as drawn with each one-letter word, such as «і», «у», «з» or «в»,
 * stressed or not, and each number held to the word after it by a no-break
 * space, so it never ends a line or stands alone on one: «Людина і / тіло»
 * wraps as «Людина / і тіло», «ціль: 1 з / 10 слів» as «ціль: / 1 з 10 слів»
 * (QA 10.12). Only spaces between words are swapped, never a letter inside
 * one, one space for one character, so a range in the text still holds. With
 * `numbers` false a number is left free: in a column a word wide, «500» held to
 * «підтверджених» made one long word of the two, which shrank the text.
 */
export function shortWordsHeld(text: string, numbers = true): string {
  const held = numbers
    ? /(?<=^|[\s«„“"'(])(\p{L}\p{M}*|\p{Nd}+) (?=\S)/gu
    : /(?<=^|[\s«„“"'(])(\p{L}\p{M}*) (?=\S)/gu;
  return text.replace(held, `$1${NO_BREAK}`);
}
