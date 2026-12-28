import { describe, expect, it } from 'vitest';

import {
  grammarLine,
  lemmaParts,
  metaDescription,
  rarityBars,
  similarWords,
  synonymLinks,
  widestRun,
} from './word-page';

const labels = {
  partsOfSpeech: {
    noun: { short: 'ім.', full: 'іменник' },
    verb: { short: 'дієсл.', full: 'дієслово' },
    adjective: { short: 'прикм.', full: 'прикметник' },
    adverb: { short: 'присл.', full: 'прислівник' },
    pronoun: { short: 'займ.', full: 'займенник' },
    numeral: { short: 'числ.', full: 'числівник' },
    preposition: { short: 'прийм.', full: 'прийменник' },
    conjunction: { short: 'спол.', full: 'сполучник' },
    particle: { short: 'част.', full: 'частка' },
    interjection: { short: 'виг.', full: 'вигук' },
  },
  genders: {
    masculine: { short: 'ч. р.', full: 'чоловічий рід' },
    feminine: { short: 'ж. р.', full: 'жіночий рід' },
    neuter: { short: 'с. р.', full: 'середній рід' },
    common: { short: 'спільн. р.', full: 'спільний рід' },
    'plural-only': { short: 'мн.', full: 'лише множина' },
  },
  partOfSpeechWithGender: '{partOfSpeech}, {gender}',
};

describe('a Word page', () => {
  it("measures the Lemma's widest unbroken run, which sets the heading's size", () => {
    expect(widestRun('око')).toBe(2.46);
    expect(widestRun('бити байдики')).toBe(widestRun('байдики'));
    expect(widestRun('жовто-блакитний')).toBe(widestRun('блакитний'));
    expect(widestRun('жужмом')).toBeGreaterThan(widestRun('каракал'));
  });

  it('splits the Lemma so each stressed vowel carries its mark on its own', () => {
    expect(lemmaParts({ lemma: 'кракелюр', stress: [6] })).toEqual([
      { text: 'кракел', stressed: false },
      { text: 'ю́', stressed: true },
      { text: 'р', stressed: false },
    ]);
    expect(lemmaParts({ lemma: 'ока', stress: [0, 2] })).toEqual([
      { text: 'о́', stressed: true },
      { text: 'к', stressed: false },
      { text: 'а́', stressed: true },
    ]);
  });

  it('names the part of speech, with the gender of a noun', () => {
    expect(grammarLine({ partOfSpeech: 'noun', gender: 'masculine' }, labels)).toBe(
      'іменник, чоловічий рід',
    );
    expect(grammarLine({ partOfSpeech: 'verb', gender: undefined }, labels)).toBe('дієслово');
  });

  it('lights as many rarity bars as the rarity', () => {
    expect(rarityBars(4)).toEqual([true, true, true, true, false]);
  });

  describe('similar Words', () => {
    type Kin = Parameters<typeof similarWords>[1][number];
    const kin = (id: string, overrides: Partial<Kin> = {}): Kin => ({
      id,
      lemma: id.slice(2),
      categoryId: 'arts',
      partOfSpeech: 'noun',
      synonyms: [],
      antonyms: [],
      ...overrides,
    });
    const row = (...texts: string[]) => ({
      dominant: { text: texts[0] ?? '' },
      members: texts.slice(1).map((text) => ({ text })),
    });
    const ids = (words: readonly Kin[]) => words.map((w) => w.id);

    it('shows the Words of its Category after it in id order, wrapping round', () => {
      const words = ['w_1', 'w_2', 'w_3', 'w_4', 'w_5', 'w_6', 'w_7', 'w_8'].map((id, i) =>
        kin(id, { categoryId: i === 2 ? 'other' : 'arts' }),
      );
      const similar = (id: string) =>
        similarWords(words.find((w) => w.id === id) ?? kin(id), words, [], 4);
      expect(ids(similar('w_5'))).toEqual(['w_6', 'w_7', 'w_8', 'w_1']);
      expect(similar('w_3')).toEqual([]);
    });

    it('puts its Synonyms and Antonyms first, then its Synonym Row, then its part of speech', () => {
      const word = kin('w_main', { lemma: 'га́рний', synonyms: ['вродли́вий'], antonyms: [] });
      const words = [
        word,
        kin('w_a', { partOfSpeech: 'verb' }),
        kin('w_b'),
        kin('w_ugly', { lemma: 'бридки́й', categoryId: 'other', antonyms: ['гарний'] }),
        kin('w_pretty', { lemma: 'вродливий', categoryId: 'other' }),
        kin('w_row', { lemma: 'чепурни́й', categoryId: 'other' }),
        kin('w_far', { categoryId: 'other' }),
      ];
      expect(ids(similarWords(word, words, [row('гарний', 'чепурний')], 5))).toEqual([
        'w_pretty',
        'w_ugly',
        'w_row',
        'w_b',
        'w_a',
      ]);
    });

    it('never shows the Word itself or one Word twice', () => {
      const word = kin('w_1', { lemma: 'лад', synonyms: ['згода', 'лад'] });
      const words = [word, kin('w_2', { lemma: 'зго́да', synonyms: ['лад'] })];
      expect(ids(similarWords(word, words, [row('лад', 'згода')]))).toEqual(['w_2']);
    });
  });

  it('links a Synonym when a live Word has it as its Lemma', () => {
    const words = [
      { id: 'w_2', lemma: 'плошка' },
      { id: 'w_1', lemma: 'каганець' },
    ];
    const slugs = new Map([
      ['w_1', 'kahanets'],
      ['w_2', 'ploshka'],
    ]);
    expect(synonymLinks(['Кагане́ць', 'мигунець', 'пло́шка'], words, slugs)).toEqual([
      { text: 'Кагане́ць', slug: 'kahanets' },
      { text: 'мигунець', slug: undefined },
      { text: 'пло́шка', slug: 'ploshka' },
    ]);
  });

  it('describes the page by its definition, cut at a word when it is long', () => {
    expect(metaDescription({ lemma: 'обруч', primaryDefinition: 'Зігнута кільцем смуга.' })).toBe(
      'обруч — зігнута кільцем смуга.',
    );
    const long = metaDescription({ lemma: 'слово', primaryDefinition: 'дуже довге, '.repeat(30) });
    expect(long.length).toBeLessThanOrEqual(155);
    expect(long).toMatch(/довге…$/);
  });

  it('keeps an abbreviation at the start of the definition in capitals', () => {
    expect(metaDescription({ lemma: 'медіа', primaryDefinition: 'ЗМІ загалом.' })).toBe(
      'медіа — ЗМІ загалом.',
    );
  });
});
