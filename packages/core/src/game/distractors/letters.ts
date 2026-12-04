/**
 * How many last letters of two words count towards their fit: three tell a
 * case or gender ending apart from a look-alike («-ння», «-сня»).
 */
export const ENDING_LETTERS = 3;

/**
 * How many letters the two texts share at their ends, up to `ENDING_LETTERS`: a
 * rough, language-agnostic sign that two words take the same grammatical
 * form. It compares the letters as given, so the caller passes both texts in
 * lower case.
 */
export function sharedEnding(one: string, other: string): number {
  const most = Math.min(ENDING_LETTERS, one.length, other.length);
  let shared = 0;
  while (shared < most && one[one.length - 1 - shared] === other[other.length - 1 - shared]) {
    shared += 1;
  }
  return shared;
}

/**
 * Whether two texts are a few letters apart at most, swapped, added or left
 * out: one letter in every four of the longer text, at least one
 * («невдача», «невдаха»; «невдачею», «невдахою»). Two options that close read
 * as one, so a Round offers them together only when nothing else is left. It
 * compares the letters as given, so the caller passes both as Comparison Keys.
 */
export function nearlyAlike(one: string, other: string): boolean {
  const most = Math.max(1, Math.floor(Math.max(one.length, other.length) / 4));
  if (Math.abs(one.length - other.length) > most) return false;
  let previous = Array.from({ length: other.length + 1 }, (_, index) => index);
  for (let row = 1; row <= one.length; row += 1) {
    const current = [row];
    for (let column = 1; column <= other.length; column += 1)
      current.push(
        Math.min(
          (previous[column] ?? 0) + 1,
          (current[column - 1] ?? 0) + 1,
          (previous[column - 1] ?? 0) + (one[row - 1] === other[column - 1] ? 0 : 1),
        ),
      );
    previous = current;
  }
  return (previous[other.length] ?? 0) <= most;
}
