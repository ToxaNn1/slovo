import { describe, expect, it } from 'vitest';

import { shuffled } from './hero-word';
import { heroWords, parseHeroWords } from './hero-words';

const word = (id: string, lemma: string, stress: number[], rarity: 1 | 2 | 3 | 4 | 5 = 4) => ({
  id,
  lemma,
  stress,
  rarity,
  primaryDefinition: `Що таке ${lemma}.`,
  shortDefinition: undefined,
});

describe('the hero Words', () => {
  /** Always takes the first of what is left, so the order stays. */
  const first = () => 0;

  it('comes capitalised, the Stress marked, with what it means', () => {
    expect(heroWords([word('w_1', 'гризота', [4])], first)).toEqual([
      { letters: 'ГРИЗОТА', stressed: 'ГРИЗО́ТА', meaning: 'Що таке гризота.' },
    ]);
  });

  it('takes Words of every Rarity', () => {
    const words = [
      word('w_1', 'кіт', [1], 1),
      word('w_2', 'мрія', [1], 2),
      word('w_3', 'гризота', [4], 3),
      word('w_4', 'кракелюр', [6], 4),
      word('w_5', 'вирій', [1], 5),
    ];
    expect(heroWords(words, first).map((hero) => hero.letters)).toEqual([
      'КІТ',
      'МРІЯ',
      'ГРИЗОТА',
      'КРАКЕЛЮР',
      'ВИРІЙ',
    ]);
  });

  it('leaves out long Lemmas, phrases and meanings too long for the card', () => {
    const words = [
      word('w_1', 'жовтогарячий', [5]),
      word('w_2', 'на гаках', [5]),
      { ...word('w_3', 'гризота', [4]), primaryDefinition: 'а'.repeat(91) },
      word('w_4', 'вирій', [1]),
    ];
    expect(heroWords(words, first).map((hero) => hero.letters)).toEqual(['ВИРІЙ']);
  });

  it('picks by chance, not by the order of the ids, and no Word twice', () => {
    const words = Array.from({ length: 300 }, (_, i) =>
      word(
        `w_${String(i)}`,
        `ко${String.fromCodePoint(0x430 + (i % 32))}${'а'.repeat(i % 5)}`,
        [1],
      ),
    ).map((source, i) => ({ ...source, primaryDefinition: String(i) }));
    const last = heroWords(words, () => 0.999).map((hero) => hero.meaning);
    expect(last).toHaveLength(100);
    expect(new Set(last).size).toBe(100);
    expect(last[0]).toBe('299');
  });

  it('says what the Word means in its Short Definition when it has one', () => {
    const short = { ...word('w_1', 'гризота', [4]), shortDefinition: 'Турбота.' };
    expect(heroWords([short])[0]?.meaning).toBe('Турбота.');
  });
});

describe('the hero Words the page carries', () => {
  it('reads back what the page wrote', () => {
    const words = heroWords([word('w_1', 'гризота', [4])]);
    expect(parseHeroWords(JSON.stringify(words))).toEqual(words);
  });

  it('leaves out what is not a hero Word', () => {
    const good = { letters: 'ВИРІЙ', stressed: 'ВИ́РІЙ', meaning: 'Теплі краї.' };
    const json = JSON.stringify([good, { letters: 'КІТ' }, 'вирій', null, { ...good, meaning: 3 }]);
    expect(parseHeroWords(json)).toEqual([good]);
  });

  it('comes empty from broken JSON or a JSON that is no list', () => {
    expect(parseHeroWords('[{')).toEqual([]);
    expect(parseHeroWords('{"letters":"ВИРІЙ"}')).toEqual([]);
  });
});

describe('the order of a visit', () => {
  it('follows the chance and keeps every item once', () => {
    const rolls = [0.5, 0, 0.9, 0];
    expect(shuffled(['а', 'б', 'в', 'г'], () => rolls.shift() ?? 0)).toEqual(['в', 'а', 'г', 'б']);
  });

  it('leaves the given list alone', () => {
    const items = [1, 2, 3];
    shuffled(items, () => 0.999);
    expect(items).toEqual([1, 2, 3]);
  });
});
