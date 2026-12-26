import { describe, expect, it } from 'vitest';
import { unorphaned } from './unorphaned';

const NBSP = ' ';

describe('unorphaned', () => {
  it('keeps a dash with the word before it, so no line starts with one', () => {
    expect(unorphaned('Tadpole — the young of a frog')).toBe(
      `Tadpole${NBSP}— the young of a${NBSP}frog`,
    );
  });

  it('keeps a dash with the last word too, so the two never stand alone on the last line', () => {
    expect(unorphaned('«Tadpole» — is…')).toBe(`«Tadpole»${NBSP}—${NBSP}is…`);
  });

  it('keeps a one-letter word with the word after it, at the start, in a quote or mid-line', () => {
    expect(unorphaned('A house «a roof» I know')).toBe(`A${NBSP}house «a${NBSP}roof» I${NBSP}know`);
  });

  it('leaves a one-letter word at the end and longer words as they are', () => {
    expect(unorphaned('Who knows what is a')).toBe('Who knows what is a');
  });

  it('swaps one character for one, so a highlight’s range still holds', () => {
    const prompt = 'Word — a thing I say in a wood';
    expect(Array.from(unorphaned(prompt))).toHaveLength(Array.from(prompt).length);
  });
});
