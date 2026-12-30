/** A no-break space, which holds the words on both sides of it on one line. */
const NBSP = '\u00A0';

/**
 * The prompt as drawn: a dash kept with the word before it, so no line starts
 * with one, and with the word after it when that is the last, so «— …» never
 * stands alone on the last line; and a one-letter word, such as a preposition,
 * kept with the word after it, whatever the Edition's language. Each space
 * swapped is one character for one, so a highlight's range still holds.
 */
export function unorphaned(prompt: string): string {
  return prompt
    .replace(/ ([—–]) (?=\S+$)/gu, `${NBSP}$1${NBSP}`)
    .replace(/ (?=[—–] )/gu, NBSP)
    .replace(/(^|[\s«„“"'(])(\p{L}) /gu, `$1$2${NBSP}`);
}
