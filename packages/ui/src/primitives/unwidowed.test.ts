import { describe, expect, it } from 'vitest';

import { unwidowed } from './unwidowed';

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
