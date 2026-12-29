import type { SynonymRow, Word } from '@slovo/contracts';

import type { TextComparison } from '../text/text-comparison';
import type { OwnWord } from './own-words';

/**
 * Whether a Word may be the Own Word's synonym, by the data there is: it, a
 * synonym of it or a neighbour of a Synonym Row is the Own Word itself or a
 * word of its meaning.
 */
export function nearOwnWord(
  own: Pick<OwnWord, 'text' | 'meaning'>,
  synonymRows: readonly SynonymRow[],
  comparison: Pick<TextComparison, 'key'>,
): (word: Word) => boolean {
  const keyOf = (text: string) => comparison.key(text, 'definition');
  const near = new Set([own.text, ...own.meaning.split(/[^\p{L}\p{M}\p{N}'’ʼ-]+/u)].map(keyOf));
  near.delete('');
  for (const { dominant, members } of synonymRows) {
    const row = [dominant, ...members].map(({ text }) => keyOf(text));
    if (row.includes(keyOf(own.text))) for (const key of row) near.add(key);
  }
  return (word) => [word.lemma, ...word.synonyms].some((text) => near.has(keyOf(text)));
}
