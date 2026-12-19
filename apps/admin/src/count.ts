/**
 * The forms of a Ukrainian word after a count: `one` «1 слово», `few`
 * «3 слова», `many` «5 слів», and `other` after a fraction, «5,8 слова»,
 * which falls back to `many`.
 */
export interface CountForms {
  readonly one: string;
  readonly few: string;
  readonly many: string;
  readonly other?: string;
}

const PLURAL = new Intl.PluralRules('uk-UA');

/** The form of a word that follows `count` in Ukrainian. */
export function countWord(count: number, forms: CountForms): string {
  switch (PLURAL.select(count)) {
    case 'one':
      return forms.one;
    case 'few':
      return forms.few;
    case 'other':
      return forms.other ?? forms.many;
    default:
      return forms.many;
  }
}

/** A count with its word, the Ukrainian way: «1 слово», «3 слова», «5 слів». */
export const countText = (count: number, forms: CountForms): string =>
  `${String(count)} ${countWord(count, forms)}`;
