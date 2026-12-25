import { describe, expect, it } from 'vitest';

import {
  changeText,
  estimateText,
  totalText,
  type VocabularySizeStrings,
} from './vocabulary-size-texts';

/** The texts of the UA Edition the Vocabulary Size Test's numbers read. */
const STRINGS = {
  vocabularySize: {
    digitGroup: '\u00a0',
    result: {
      ofThousands: {
        one: 'із {count} тисячі слів SLOVO',
        few: 'із {count} тисяч слів SLOVO',
        many: 'із {count} тисяч слів SLOVO',
        other: 'із {count} тисячі слів SLOVO',
      },
      ofWords: {
        one: 'із {count} слова SLOVO',
        few: 'із {count} слів SLOVO',
        many: 'із {count} слів SLOVO',
        other: 'із {count} слова SLOVO',
      },
      up: '+{change} від минулого разу, {date}',
      same: 'Стільки ж, як минулого разу, {date}',
      down: 'На {change} менше, ніж {date}. Так буває: щоразу інші слова',
    },
  },
  share: { day: '{day} {month}' },
  dates: {
    months: [
      'січня',
      'лютого',
      'березня',
      'квітня',
      'травня',
      'червня',
      'липня',
      'серпня',
      'вересня',
      'жовтня',
      'листопада',
      'грудня',
    ],
  },
} as unknown as VocabularySizeStrings;

const result = (estimate: number, date = '2026-12-25') => ({
  estimate,
  total: 18_420,
  top: 3 as const,
  date,
});

describe('the Vocabulary Size Test texts', () => {
  it('groups the estimate’s digits in threes', () => {
    expect(estimateText(7000, STRINGS)).toBe('7\u00a0000');
    expect(estimateText(18_000, STRINGS)).toBe('18\u00a0000');
    expect(estimateText(300, STRINGS)).toBe('300');
  });

  it('says the total in whole thousands, down, and each Word under 1 000', () => {
    expect(totalText(18_920, STRINGS, 'uk')).toBe('із 18 тисяч слів SLOVO');
    expect(totalText(21_000, STRINGS, 'uk')).toBe('із 21 тисячі слів SLOVO');
    expect(totalText(640, STRINGS, 'uk')).toBe('із 640 слів SLOVO');
  });

  it('says the change from the result before with its day', () => {
    expect(changeText(result(7000), result(6000, '2026-11-25'), STRINGS)).toBe(
      '+1\u00a0000 від минулого разу, 25 листопада',
    );
    expect(changeText(result(7000), result(7000, '2026-11-25'), STRINGS)).toBe(
      'Стільки ж, як минулого разу, 25 листопада',
    );
    expect(changeText(result(6000), result(7000, '2026-11-25'), STRINGS)).toBe(
      'На 1\u00a0000 менше, ніж 25 листопада. Так буває: щоразу інші слова',
    );
  });

  it('says no change for a first result', () => {
    expect(changeText(result(7000), undefined, STRINGS)).toBeUndefined();
  });
});
