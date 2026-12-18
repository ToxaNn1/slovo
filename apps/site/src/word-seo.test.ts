import { describe, expect, it } from 'vitest';

import { wordStructuredData, wordTitles } from './word-seo';

const word = (id: string, lemma: string, categoryId = 'nature', partOfSpeech = 'noun') => ({
  id,
  lemma,
  categoryId,
  partOfSpeech,
});
const qualifiers = (w: { categoryId: string; partOfSpeech: string }) => [
  w.categoryId,
  w.partOfSpeech,
];

describe("a Word page's title", () => {
  it('names the Lemma and what the page answers', () => {
    const titles = wordTitles([word('1', 'абак')], qualifiers);
    expect(titles.get('1')).toBe('абак — що означає слово');
  });

  it('tells two Words with one Lemma apart by the first qualifier that differs', () => {
    const words = [
      word('1', 'купина', 'nature'),
      word('2', 'купи́на', 'folk'),
      word('3', 'бал', 'arts', 'noun'),
      word('4', 'Бал', 'arts', 'verb'),
    ];
    const titles = wordTitles(words, qualifiers);
    expect(titles.get('1')).toBe('купина (nature) — що означає слово');
    expect(titles.get('2')).toBe('купи́на (folk) — що означає слово');
    expect(titles.get('3')).toBe('бал (noun) — що означає слово');
    expect(titles.get('4')).toBe('Бал (verb) — що означає слово');
  });

  it('numbers Words with one Lemma in id order when no qualifier tells them apart', () => {
    const words = [word('b', 'жар'), word('a', 'жар')];
    const titles = wordTitles(words, qualifiers);
    expect(titles.get('a')).toBe('жар (1) — що означає слово');
    expect(titles.get('b')).toBe('жар (2) — що означає слово');
  });

  it('gives every Word its own title', () => {
    const words = [word('1', 'жар'), word('2', 'жар'), word('3', 'жар', 'folk'), word('4', 'вир')];
    expect(new Set(wordTitles(words, qualifiers).values()).size).toBe(words.length);
  });
});

describe("a Word page's structured data", () => {
  const site = new URL('https://slovoapp.org');
  const data = wordStructuredData({
    word: { lemma: 'абак', stress: [2], primaryDefinition: 'Прилад для рахування.' },
    slug: 'abak',
    category: { id: 'science', displayName: 'Наука' },
    site,
  });
  const graph = data['@graph'];

  it('describes the Word as a term of the dictionary at /slovo, with its stress', () => {
    expect(graph[0]).toEqual({
      '@type': 'DefinedTerm',
      '@id': 'https://slovoapp.org/slovo/abak#term',
      name: 'абак',
      alternateName: 'аба́к',
      description: 'Прилад для рахування.',
      url: 'https://slovoapp.org/slovo/abak',
      inLanguage: 'uk',
      inDefinedTermSet: {
        '@type': 'DefinedTermSet',
        '@id': 'https://slovoapp.org/slovo#dictionary',
        name: 'SLOVO: словник рідкісних українських слів',
        url: 'https://slovoapp.org/slovo',
        inLanguage: 'uk',
      },
    });
  });

  it('gives no alternate name to a Lemma with no stress mark', () => {
    const plain = wordStructuredData({
      word: { lemma: 'і', stress: [], primaryDefinition: 'Сполучник.' },
      slug: 'i',
      category: undefined,
      site,
    });
    expect(plain['@graph'][0]).not.toHaveProperty('alternateName');
  });

  it('places the page under the dictionary and its theme', () => {
    expect(graph[1]).toEqual({
      '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'SLOVO', item: 'https://slovoapp.org/' },
        { '@type': 'ListItem', position: 2, name: 'Слова', item: 'https://slovoapp.org/slovo' },
        {
          '@type': 'ListItem',
          position: 3,
          name: 'Наука',
          item: 'https://slovoapp.org/slovo/tema/science',
        },
        { '@type': 'ListItem', position: 4, name: 'абак', item: 'https://slovoapp.org/slovo/abak' },
      ],
    });
  });

  it('leaves the theme out of the trail of a Word with no Category', () => {
    const lone = wordStructuredData({
      word: { lemma: 'абак', stress: [2], primaryDefinition: 'Прилад.' },
      slug: 'abak',
      category: undefined,
      site,
    });
    expect(lone['@graph'][1].itemListElement.map((item) => item.position)).toEqual([1, 2, 3]);
    expect(lone['@graph'][1].itemListElement.at(-1)?.name).toBe('абак');
  });
});
