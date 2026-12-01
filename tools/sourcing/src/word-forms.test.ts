import { describe, expect, it } from 'vitest';

import { formSuggester } from './word-forms';

/** A few lines of the headword list, as `loadHeadwords` gives it. */
const headwords = [
  'сказати\tverb:perf:inf',
  'казати\tverb:imperf:inf',
  'телеграфувати\tverb:imperf:inf',
  'телеграфувати\tverb:perf:inf',
  'журитися\tverb:rev:imperf:inf',
  "в'язати\tverb:imperf:inf",
  'ножиці\tnoun:inanim:p:v_naz:ns',
  'ножиці\tnoun:inanim:p:v_zna:ns',
  'окуляри\tnoun:inanim:p:v_naz:ns',
  'окуляри\tnoun:inanim:p:v_naz',
  'рука\tnoun:inanim:f:v_naz',
  'рука\tnoun:inanim:p:v_naz',
  'сказати\tnoun:inanim:f:v_naz',
].join('\n');

const suggest = formSuggester(headwords);

describe('the forms suggested for a Word', () => {
  it("give a verb the aspect the dictionary gives its Lemma, both when it gives two", () => {
    expect(suggest({ lemma: 'сказати', partOfSpeech: 'verb' })).toEqual({ aspect: 'perfective' });
    expect(suggest({ lemma: 'казати', partOfSpeech: 'verb' })).toEqual({ aspect: 'imperfective' });
    expect(suggest({ lemma: 'журитися', partOfSpeech: 'verb' })).toEqual({
      aspect: 'imperfective',
    });
    expect(suggest({ lemma: 'телеграфувати', partOfSpeech: 'verb' })).toEqual({ aspect: 'both' });
  });

  it("reads the Lemma whatever its case, Stress marks and apostrophe", () => {
    expect(suggest({ lemma: 'Ска́зати', partOfSpeech: 'verb' })).toEqual({
      aspect: 'perfective',
    });
    expect(suggest({ lemma: 'вʼязати', partOfSpeech: 'verb' })).toEqual({
      aspect: 'imperfective',
    });
  });

  it('marks a noun plural-only when the dictionary gives it no singular, and not otherwise', () => {
    expect(suggest({ lemma: 'ножиці', partOfSpeech: 'noun' })).toEqual({ pluralOnly: true });
    expect(suggest({ lemma: 'рука', partOfSpeech: 'noun' })).toEqual({ pluralOnly: false });
  });

  it('leaves to the agent, with the reason, a Lemma the dictionary lacks or reads both ways', () => {
    expect(suggest({ lemma: 'кохатися', partOfSpeech: 'verb' })).toEqual({
      doubt: 'Not in the dictionary',
    });
    expect(suggest({ lemma: 'окуляри', partOfSpeech: 'noun' })).toEqual({
      doubt: 'The dictionary reads it as plural-only and as having a singular',
    });
  });

  it('suggests nothing for a Word of another part of speech', () => {
    expect(suggest({ lemma: 'рука', partOfSpeech: 'adjective' })).toEqual({});
  });
});
