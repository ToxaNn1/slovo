import { describe, expect, it } from 'vitest';

import { searchKey, suggest, type SearchIndex } from './word-search';

const rules = {
  apostrophes: ['ʼ', "'", '’'],
  searchLetters: { ґ: 'г' },
  latinKeys: { k: 'л', f: 'а', l: 'д' },
};

const index: SearchIndex = {
  rules,
  words: [
    ['ла́да', 'lada', 'Мир і згода між людьми.'],
    ['лад', 'lad', 'Порядок, злагода.'],
    ['ґа́нок', 'hanok', 'Прибудова перед входом у дім.'],
    ['пʼя́длиця', 'piadlytsia', 'Рамка для вишивання.'],
    ['сам-на-са́м', 'sam-na-sam', 'Віч-на-віч, без свідків.'],
    ['ла́дан', 'ladan', 'Пахуча смола для кадіння.'],
  ],
};

const lemmas = (query: string, limit?: number) =>
  suggest(index, query, limit).map(({ lemma, by }) => (by === 'lemma' ? lemma : `~${lemma}`));

describe('the Word search', () => {
  it('reads a query without Stress marks, case or apostrophe kind, ґ as г', () => {
    expect(searchKey(' Пʼя́длиця ', rules)).toBe('пʼядлиця');
    expect(searchKey("п'ядлиця", rules)).toBe('пʼядлиця');
    expect(searchKey('Ґанок', rules)).toBe('ганок');
  });

  it('puts the exact Lemma first, then the others that start with the query, by the alphabet', () => {
    expect(lemmas('лад')).toEqual(['лад', 'ла́да', 'ла́дан']);
  });

  it('finds a Lemma by a later word of it and by any apostrophe', () => {
    expect(lemmas('сам')).toEqual(['сам-на-са́м']);
    expect(lemmas("п'яд")).toEqual(['пʼя́длиця']);
    expect(lemmas('ганок')).toEqual(['ґа́нок']);
  });

  it('finds a Word by its Definition from three letters on, after the Lemmas', () => {
    expect(lemmas('зго')).toEqual(['~ла́да']);
    expect(lemmas('зг')).toEqual([]);
    expect(lemmas('віч')).toEqual(['~сам-на-са́м']);
  });

  it('reads a query typed on the Latin layout as the Edition keys', () => {
    expect(lemmas('kfl')).toEqual(['лад', 'ла́да', 'ла́дан']);
  });

  it('gives at most the limit and nothing for an empty query', () => {
    expect(lemmas('ла', 2)).toEqual(['лад', 'ла́да']);
    expect(lemmas('   ')).toEqual([]);
  });
});
