import { stressLabel } from '../index';
import { describe, expect, it } from 'vitest';

const strings = {
  stress: 'stress on {vowels}',
  stressOr: 'or',
  stressOrdinals: ['first', 'second', 'third'],
};

describe('stressLabel', () => {
  it('reads the text alone when it has no stressed vowel', () => {
    expect(stressLabel(strings, 'lemma', [])).toBe('lemma');
  });

  it('names the stressed vowel after the text', () => {
    expect(stressLabel(strings, 'lemma', ['e'])).toBe('lemma, stress on e');
  });

  it('reads the text without its Stress mark', () => {
    expect(stressLabel(strings, 'lemmá', ['a'])).toBe('lemma, stress on a');
  });

  it('joins several valid stresses with the Edition’s "or"', () => {
    expect(stressLabel(strings, 'lemma', ['e', 'a'])).toBe('lemma, stress on e or a');
  });

  it('tells two stressed letters that are the same apart by their place in the word', () => {
    expect(stressLabel(strings, 'kuntush', ['u', 'u'])).toBe(
      'kuntush, stress on first or second u',
    );
  });

  it('counts the place among all the letter’s occurrences when the text marks its Stress', () => {
    expect(stressLabel(strings, 'búbúbu', ['u', 'u'])).toBe('bububu, stress on first or second u');
    expect(stressLabel(strings, 'bubúbú', ['u', 'u'])).toBe('bububu, stress on second or third u');
  });

  it('keeps the plain letters when the place of a repeated letter cannot be known', () => {
    expect(stressLabel(strings, 'bububu', ['u', 'u'])).toBe('bububu, stress on u or u');
  });
});
