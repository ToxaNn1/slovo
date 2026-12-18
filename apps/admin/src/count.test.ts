import { expect, test } from 'vitest';

import { countText, countWord } from './count';

const WORDS = { one: 'слово', few: 'слова', many: 'слів' };

test('a count reads with its Ukrainian form: «1 слово», «3 слова», «5 слів»', () => {
  expect([0, 1, 2, 4, 5, 11, 12, 21, 22, 25, 101, 111].map((n) => countText(n, WORDS))).toEqual([
    '0 слів',
    '1 слово',
    '2 слова',
    '4 слова',
    '5 слів',
    '11 слів',
    '12 слів',
    '21 слово',
    '22 слова',
    '25 слів',
    '101 слово',
    '111 слів',
  ]);
});

test('a fraction takes its own form, or the form of many when the word has none', () => {
  expect(countWord(5.8, { ...WORDS, other: 'слова' })).toBe('слова');
  expect(countWord(5.8, WORDS)).toBe('слів');
});
