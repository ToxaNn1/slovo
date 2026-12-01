import { describe, expect, it } from 'vitest';

import type { FormSuggestion } from '@slovo/sourcing';

import { formReport } from './forms';

const DICTIONARY: Readonly<Record<string, FormSuggestion>> = {
  сказати: { aspect: 'perfective' },
  казати: { aspect: 'imperfective' },
  ножиці: { pluralOnly: true },
  рука: { pluralOnly: false },
  окуляри: { doubt: 'The dictionary reads it as plural-only and as having a singular' },
};
const suggest = ({ lemma }: { lemma: string }) =>
  DICTIONARY[lemma] ?? { doubt: 'Not in the dictionary' };

const draft = (file: string, draft: Record<string, unknown>) => ({ file, draft });

describe('the forms report of drafts', () => {
  it('says what to set, what differs and what to check by hand, and keeps quiet on a Word that fits', () => {
    expect(
      formReport(
        [
          draft('a.json', { lemma: 'сказати', partOfSpeech: 'verb' }),
          draft('b.json', { lemma: 'казати', partOfSpeech: 'verb', aspect: 'perfective' }),
          draft('c.json', { lemma: 'ножиці', partOfSpeech: 'noun', gender: 'feminine' }),
          draft('d.json', { lemma: 'рука', partOfSpeech: 'noun', gender: 'plural-only' }),
          draft('e.json', { lemma: 'окуляри', partOfSpeech: 'noun', gender: 'plural-only' }),
          draft('f.json', { lemma: 'кохати', partOfSpeech: 'verb' }),
          draft('g.json', { lemma: 'сказати', partOfSpeech: 'verb', aspect: 'perfective' }),
          draft('h.json', { lemma: 'рука', partOfSpeech: 'noun', gender: 'feminine' }),
          draft('i.json', { lemma: 'тихо', partOfSpeech: 'adverb' }),
        ],
        suggest,
      ),
    ).toEqual([
      'a.json: сказати: set aspect "perfective"',
      'b.json: казати: aspect "perfective", the dictionary says "imperfective": confirm one',
      'c.json: ножиці: set gender "plural-only"',
      'd.json: рука: gender "plural-only", the dictionary gives it a singular: confirm one',
      'e.json: окуляри: check by hand on goroh.pp.ua: The dictionary reads it as plural-only and as having a singular',
      'f.json: кохати: check by hand on goroh.pp.ua: Not in the dictionary',
      '9 drafts: 2 to set, 2 to confirm, 2 to check by hand.',
    ]);
  });
});
