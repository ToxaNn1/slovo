import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';
import { z } from 'zod';

import { GENDER, PART_OF_SPEECH, themeStems } from './post-words';

const named = z.record(z.string(), z.object({ full: z.string() }));
const UkStringsSchema = z.object({
  wordCard: z.object({ partsOfSpeech: named, genders: named }),
});

describe('the names a Word slide uses', () => {
  it('are the UA Edition’s own', () => {
    const strings = UkStringsSchema.parse(
      JSON.parse(
        readFileSync(new URL('../../../../../editions/uk/strings.json', import.meta.url), 'utf8'),
      ),
    );
    const full = (names: z.infer<typeof named>) =>
      Object.fromEntries(Object.entries(names).map(([key, { full: name }]) => [key, name]));

    expect(PART_OF_SPEECH).toEqual(full(strings.wordCard.partsOfSpeech));
    expect(GENDER).toEqual(full(strings.wordCard.genders));
  });
});

describe('a theme', () => {
  it('is matched by the stems of its longer words', () => {
    expect(themeStems('Тварини і птахи, ой!')).toEqual(['твари', 'пта']);
    expect(themeStems('ліс')).toEqual(['ліс']);
  });
});
