import { describe, expect, it } from 'vitest';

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
  it('comes with the picked Words first, capitalised, the Stress marked', () => {
    const words = [
      word('w_1', 'кракелюр', [6]),
      word('w_2', 'залюбки', [3]),
      word('w_3', 'гризота', [4]),
      word('w_4', 'сизигія', [5]),
    ];
    expect(heroWords(words)).toEqual([
      { letters: 'ГРИЗОТА', stressed: 'ГРИЗО́ТА', meaning: 'Що таке гризота.' },
      { letters: 'СИЗИГІЯ', stressed: 'СИЗИГІ́Я', meaning: 'Що таке сизигія.' },
      { letters: 'ЗАЛЮБКИ', stressed: 'ЗАЛЮ́БКИ', meaning: 'Що таке залюбки.' },
    ]);
  });

  it('fills up with rare one-word Lemmas short enough to spell in stars', () => {
    const words = [
      word('w_1', 'кіт', [1], 1),
      word('w_2', 'жовтогарячий', [5]),
      word('w_3', 'на гаках', [5]),
      word('w_4', 'гризота', [4]),
      word('w_5', 'кракелюр', [6]),
      word('w_6', 'вирій', [1], 5),
    ];
    expect(heroWords(words).map((hero) => hero.letters)).toEqual(['ГРИЗОТА', 'КРАКЕЛЮР', 'ВИРІЙ']);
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
