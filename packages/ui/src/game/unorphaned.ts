/**
 * The prompt as drawn, a dash kept with the words on both sides of it, so
 * «— …» never stands alone on the last line, and a one-letter word, such
 * as a preposition, kept with the word after it, whatever the Edition's
 * language. Each space swapped is one character for one, so a highlight's
 * range still holds.
 */
export function unorphaned(prompt: string): string {
  return prompt.replace(/ ([—–]) /gu, ' $1 ').replace(/(^|[\s«„“"'(])(\p{L}) /gu, '$1$2 ');
}
