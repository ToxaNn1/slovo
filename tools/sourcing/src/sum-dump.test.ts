import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import {
  parseSumDumpArticles,
  SUM_11_SOURCE,
  sumArticleIndex,
  sumCrossReference,
} from './sum-dump';

/** Lines copied from the pinned СУМ-11 tab file. */
const article = sumArticleIndex(
  fileURLToPath(new URL('../fixtures/sum-dump/sum-11-lines.txt', import.meta.url)),
);
const read = (lemma: string) => parseSumDumpArticles(article(lemma) ?? '', lemma);

describe('sumArticleIndex', () => {
  it('finds a line by any key of it, stress, ґ and case aside, and no meta line', () => {
    expect(article('гарба')).toMatch(/^<div/);
    expect(article('Ґарба́')).toBe(article('гарба'));
    expect(article('вгадати')).toContain('ВГАВ, ВГАВА́ТИ');
    expect(article('##name')).toBeUndefined();
    expect(article('мжичка')).toBeUndefined();
  });
});

describe('parseSumDumpArticles', () => {
  it('reads a plain article: stressed headword, gender printed upright, Definition, Examples', () => {
    expect(read('гарба')).toEqual([
      {
        headword: 'гарба́',
        labels: ['жіночий рід'],
        definitions: [{ text: 'Високий віз на двох або чотирьох колесах.', labels: [] }],
        examples: [
          {
            text: 'Щоранку вони [цигани] запрягали в свою двоколесу гарбу маленьку, худу й облізлу шкапину',
            citation: 'Коцюб., I, 1955, 371',
          },
          {
            text: 'Не скрипіли з поля важкі гарби з золотими снопами',
            citation: 'Гончар, Новели, 1954, 23',
          },
        ],
        unmarkedExamples: false,
        source: SUM_11_SOURCE,
      },
    ]);
  });

  it('reads several senses with their own labels, and drops the «*У порівн.» marker', () => {
    const [zhupan] = read('жупан');
    expect(zhupan?.labels).toEqual(['чоловічий рід']);
    expect(zhupan?.definitions.map(({ labels }) => labels)).toEqual([
      [],
      ['застаріле'],
      ['застаріле'],
    ]);
    expect(zhupan?.definitions[1]?.text).toBe('Теплий верхній чоловічий суконний одяг.');
    expect(zhupan?.examples.map(({ text }) => text)).toContain(
      'Френч на ньому з нового сукна, ..довгий, мов жупан',
    );
  });

  it('reads a cross-reference as goroh does: «Те саме, що…», «Жін. до…» and an italic «див.»', () => {
    expect(read('бевзь')[0]?.definitions).toEqual([{ text: 'Те саме, що бе́взень.', labels: [] }]);
    expect(read('бевзь')[0]?.labels).toEqual(['чоловічий рід', 'лайливе']);
    expect(read('бідарка')[0]?.definitions).toEqual([{ text: 'Жін. до біда́р.', labels: [] }]);
    expect(read('вгавати')).toMatchObject([
      { headword: 'вгава́ти', labels: [], definitions: [{ text: 'див. уга́в, угава́ти і т. д.' }] },
    ]);
  });

  it('reads labels by their full names, an aspect pair and a headword in bold around the maroon one', () => {
    expect(read('бамбула')[0]?.labels).toEqual(['чоловічий рід', 'зневажливе']);
    expect(read('гаркавити')[0]?.labels).toEqual(['множина', 'недоконаний вид', 'доконаний вид']);
    expect(read('агуш')[0]).toMatchObject({ headword: 'агу́ш', labels: ['вигук'] });
  });

  it('reads homonyms apart, numbered, and skips set phrases with their Examples', () => {
    const kosa = read('коса');
    expect(kosa.map(({ homonymNumber }) => homonymNumber)).toEqual([1, 2, 3, 4]);
    expect(kosa[0]?.definitions.map(({ text }) => text)).toEqual([
      'Заплетене волосся.',
      'Довге волосся.',
    ]);
    const quoted = kosa.flatMap(({ examples }) => examples.map(({ text }) => text)).join(' ');
    expect(quoted).not.toMatch(/сивої коси|камінь/);
    expect(kosa[1]?.definitions[1]).toEqual({ text: 'Ніж косарки.', labels: [] });
    expect(kosa[3]?.labels).toEqual(['жіночий рід', 'діалектне']);
  });

  it('reads the Definitions goroh reads from the same СУМ-11 article', () => {
    expect(read('товмач')[0]?.definitions).toEqual([
      {
        text: 'Той, хто усно перекладає з однієї мови на іншу під час бесіди, офіційних переговорів і т. ін.; перекладач.',
        labels: ['застаріле'],
      },
      { text: 'Той, хто тлумачить, роз’яснює що-небудь.', labels: [] },
    ]);
  });

  it('reads no article whose headword is not the Lemma', () => {
    expect(parseSumDumpArticles(article('коса') ?? '', 'косар')).toEqual([]);
  });
});

describe('sumCrossReference', () => {
  it('gives the reference of a Lemma whose every article only points at another', () => {
    expect(sumCrossReference(article, 'бевзь')).toBe('Те саме, що бе́взень.');
    expect(sumCrossReference(article, 'віконце')).toBe('Зменш.-пестл. до вікно́ 1, 2.');
    expect(sumCrossReference(article, 'бідарка')).toBe('Жін. до біда́р.');
  });

  it('gives nothing for a Lemma that explains itself or that the dump lacks', () => {
    expect(sumCrossReference(article, 'гарба')).toBeUndefined();
    expect(sumCrossReference(article, 'мжичка')).toBeUndefined();
  });
});
