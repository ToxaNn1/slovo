import { dateParts, fill, pluralCount, type EditionStrings } from '@slovo/contracts';

import { parseLocalDate } from '../local-date';
import type { VocabularySizeKept } from './records';

/** The texts the Vocabulary Size Test's numbers take from the Edition. */
export type VocabularySizeStrings = Pick<EditionStrings, 'vocabularySize' | 'share' | 'dates'>;

/** A whole number with its digits in groups of three, e.g. «7 000» with a no-break space. */
export function groupedDigits(count: number, separator: string): string {
  const sign = count < 0 ? '-' : '';
  const digits = String(Math.abs(Math.round(count)));
  const groups: string[] = [];
  for (let end = digits.length; end > 0; end -= 3)
    groups.unshift(digits.slice(Math.max(0, end - 3), end));
  return sign + groups.join(separator);
}

/** The estimate as the result, its card and its Share Card show it, e.g. «7 000». */
export function estimateText(estimate: number, strings: VocabularySizeStrings): string {
  return groupedDigits(estimate, strings.vocabularySize.digitGroup);
}

/**
 * What the estimate is out of, e.g. «із 18 тисяч слів SLOVO»: the live Words
 * of the Language Pack in whole thousands, down, so a reader who knows every
 * Word reads as many; under 1 000, each Word.
 */
export function totalText(total: number, strings: VocabularySizeStrings, locale: string): string {
  const { ofThousands, ofWords } = strings.vocabularySize.result;
  const plural = pluralCount(locale);
  return total >= 1000 ? plural(ofThousands, Math.floor(total / 1000)) : plural(ofWords, total);
}

/**
 * The change from the result before, with its day, e.g. «+1 000 від минулого
 * разу, 25 листопада», in kind words when it is lower; none for a first result.
 */
export function changeText(
  result: VocabularySizeKept,
  previous: VocabularySizeKept | undefined,
  strings: VocabularySizeStrings,
): string | undefined {
  if (previous === undefined) return undefined;
  const { up, same, down } = strings.vocabularySize.result;
  const date = fill(
    strings.share.day,
    dateParts(strings.dates, parseLocalDate(previous.date), 'full'),
  );
  const change = result.estimate - previous.estimate;
  if (change === 0) return fill(same, { date });
  const texts = { change: estimateText(Math.abs(change), strings), date };
  return fill(change > 0 ? up : down, texts);
}
