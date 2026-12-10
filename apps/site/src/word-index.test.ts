import { describe, expect, it } from 'vitest';

import {
  ALPHABET,
  alphabetNeighbours,
  alphabetical,
  countOf,
  letterOf,
  wordsByLetter,
} from './word-index';

const word = (id: string, lemma: string) => ({ id, lemma });

describe('the alphabet index', () => {
  it('gives every letter its own slug', () => {
    expect(new Set(ALPHABET.map(({ slug }) => slug)).size).toBe(ALPHABET.length);
  });

  it('sorts by the Ukrainian alphabet, ґ after г and ї after і, ignoring Stress marks', () => {
    const words = [word('1', 'ї́жак'), word('2', 'ґа́нок'), word('3', 'і́скра'), word('4', 'гай')];
    expect(alphabetical(words).map(({ lemma }) => lemma)).toEqual([
      'гай',
      'ґа́нок',
      'і́скра',
      'ї́жак',
    ]);
  });

  it('files a Lemma under its first letter, whatever its case or Stress mark', () => {
    expect(letterOf('Ґа́нок')?.letter).toBe('ґ');
    expect(letterOf('й́ти')?.slug).toBe('j');
    expect(letterOf('5-та')).toBeUndefined();
  });

  it('groups Words by letter and leaves out empty letters', () => {
    const groups = wordsByLetter([word('1', 'бік'), word('2', 'айва'), word('3', 'бал')]);
    expect(groups.map(({ letter, words }) => [letter.letter, words.map((w) => w.lemma)])).toEqual([
      ['а', ['айва']],
      ['б', ['бал', 'бік']],
    ]);
  });

  it('names the neighbours of a Word, none past either end', () => {
    const sorted = alphabetical([word('1', 'а'), word('2', 'б'), word('3', 'в')]);
    expect(alphabetNeighbours({ id: '2' }, sorted)).toEqual({
      previous: sorted[0],
      next: sorted[2],
    });
    expect(alphabetNeighbours({ id: '1' }, sorted).previous).toBeUndefined();
    expect(alphabetNeighbours({ id: '3' }, sorted).next).toBeUndefined();
  });
});

describe('a count of words', () => {
  const forms = ['слово', 'слова', 'слів'] as const;

  it('takes the Ukrainian form for the number', () => {
    expect(
      [1, 2, 4, 5, 11, 12, 14, 21, 22, 25, 101, 111, 1000].map((n) => countOf(n, forms)),
    ).toEqual([
      '1 слово',
      '2 слова',
      '4 слова',
      '5 слів',
      '11 слів',
      '12 слів',
      '14 слів',
      '21 слово',
      '22 слова',
      '25 слів',
      '101 слово',
      '111 слів',
      `${(1000).toLocaleString('uk')} слів`,
    ]);
  });
});
