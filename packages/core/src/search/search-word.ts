import { SEARCH_NOT_FOUND_MAX_LENGTH } from '@slovo/contracts';

import type { Edition } from '../edition/edition';

/**
 * The word a query Search found nothing for counts as, read by the
 * Edition's Language Traits the way the backend reads it: trimmed,
 * lower-cased with the Edition's locale and each apostrophe written as the
 * Edition's first. None unless it is one word of the Edition's letters, with
 * a Lemma's punctuation or an apostrophe only between two letters, of 1 to
 * `SEARCH_NOT_FOUND_MAX_LENGTH` characters: no space, digit, Stress mark or
 * other sign.
 */
export function searchWordOf(
  edition: Pick<Edition, 'locale' | 'languageTraits'>,
  query: string,
): string | undefined {
  const { alphabet, lemmaPunctuation = [], apostrophes = [] } = edition.languageTraits;
  const apostrophe = apostrophes[0];
  let word = query.trim().toLocaleLowerCase(edition.locale);
  if (apostrophe !== undefined)
    for (const other of apostrophes) word = word.replaceAll(other, apostrophe);
  const length = [...new Intl.Segmenter(edition.locale).segment(word)].length;
  if (length < 1 || length > SEARCH_NOT_FOUND_MAX_LENGTH) return undefined;

  // A letter may span several characters, so the longest is tried first.
  const letters = [...alphabet].sort((a, b) => b.length - a.length);
  const marks = [
    ...new Set(
      [...lemmaPunctuation, ...apostrophes].map((mark) =>
        apostrophes.includes(mark) && apostrophe !== undefined ? apostrophe : mark,
      ),
    ),
  ];
  let at = 0;
  let afterLetter = false;
  while (at < word.length) {
    const letter = letters.find((candidate) => word.startsWith(candidate, at));
    if (letter !== undefined) {
      at += letter.length;
      afterLetter = true;
      continue;
    }
    const mark = marks.find((candidate) => word.startsWith(candidate, at));
    // A mark stands only between two letters.
    if (mark === undefined || !afterLetter) return undefined;
    at += mark.length;
    afterLetter = false;
  }
  return afterLetter ? word : undefined;
}
