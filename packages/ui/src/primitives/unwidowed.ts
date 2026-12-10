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
