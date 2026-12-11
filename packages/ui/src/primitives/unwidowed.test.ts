import { describe, expect, it } from 'vitest';

import { shortWordsHeld, unwidowed } from './unwidowed';

const NBSP = ' ';

describe('unwidowed', () => {
  it('holds the last word of a sentence to the word before it, so it never ends alone on a line', () => {
    // QA 10.12: a short last word («менше.», «тем.») stood alone on its line on the iPhone SE.
    expect(unwidowed('Simpler words, more tips, fewer fixes.')).toBe(
      `Simpler words, more tips, fewer${NBSP}fixes.`,
    );
    expect(unwidowed('«Birds» left your topics.')).toBe(`«Birds» left your${NBSP}topics.`);
  });

  it('leaves a text of one or two words free to wrap', () => {
    expect(unwidowed('Done')).toBe('Done');
    expect(unwidowed('Now done')).toBe('Now done');
    expect(unwidowed('Now in topics')).toBe(`Now in${NBSP}topics`);
  });

  it('keeps every character in place but the one space it swaps', () => {
    const text = 'One two three';
    expect(Array.from(unwidowed(text))).toHaveLength(Array.from(text).length);
  });
});

describe('shortWordsHeld', () => {
  it('holds a one-letter word to the word after it, so it never ends a line (QA 10.12)', () => {
    // QA 10.12: «Людина і / тіло», «Ремесла у / прізвищах», «ПЕРЕМОГА У» ended a line on a one-letter word.
    expect(shortWordsHeld('Body a mind')).toBe(`Body a${NBSP}mind`);
    expect(shortWordsHeld('First win a fix')).toBe(`First win a${NBSP}fix`);
  });

  it('holds a one-letter word at the start, after an opening quote and one after another', () => {
    expect(shortWordsHeld('A road')).toBe(`A${NBSP}road`);
    expect(shortWordsHeld('«a sky» a b sea')).toBe(`«a${NBSP}sky» a${NBSP}b${NBSP}sea`);
  });

  it('leaves longer words and a one-letter word at the end as they are', () => {
    expect(shortWordsHeld('Winter words')).toBe('Winter words');
    expect(shortWordsHeld('Point A')).toBe('Point A');
  });

  it('holds a stressed one-letter word and a number, never splitting a word (QA 10.12)', () => {
    // QA 10.12: «ціль: 1 з / 10 слів» ended a line on «з»; a stress mark is a combining acute.
    expect(shortWordsHeld('goal: 1 z 10 words')).toBe(`goal: 1${NBSP}z${NBSP}10${NBSP}words`);
    expect(shortWordsHeld('i\u0301 sea')).toBe(`i\u0301${NBSP}sea`);
    expect(shortWordsHeld('«magnani\u0301mity» hidden')).toBe('«magnani\u0301mity» hidden');
    expect(shortWordsHeld('gre\u0301at a sea')).toBe(`gre\u0301at a${NBSP}sea`);
  });

  it('keeps every character in place', () => {
    const text = 'Body a mind a world';
    expect(Array.from(shortWordsHeld(text))).toHaveLength(Array.from(text).length);
  });
});
