import { describe, expect, it } from 'vitest';

import { inSumHeadwords, sumHeadwordKeys } from './sum-registry';

/** A few lines of the СУМ-11 tab file: meta lines, then `<key>\t<article html>`. */
const TABFILE = [
  '##name\tСУМ-11 (Uk-Uk)',
  '##sourceLang\tUkrainian',
  'абажур\t<div><b>АБАЖУ́Р</b>, а, <i>ч.</i> Дашок …</div>',
  'бренькотати|бренькотіти\t<div><b>БРЕНЬКОТА́ТИ</b> …</div>',
  'авіа…\t<div><b>АВІА…</b> Перша частина складних слів …</div>',
  'п’ятак\t<div><b>П’ЯТА́К</b> …</div>',
  'Ри́мар\t<div><b>РИ́МАР</b> …</div>',
  '',
].join('\n');

describe('sumHeadwordKeys', () => {
  it('reads the headwords of each article, every alternative of a key, and no meta line or prefix', () => {
    expect([...sumHeadwordKeys(TABFILE)].sort()).toEqual(
      ['абажур', 'бренькотати', 'бренькотіти', "п'ятак", 'римар'].sort(),
    );
  });

  it('keeps no article text', () => {
    expect([...sumHeadwordKeys(TABFILE)].join(' ')).not.toMatch(/Дашок|<|ч\./);
  });
});

describe('inSumHeadwords', () => {
  const keys = sumHeadwordKeys(TABFILE);

  it.each([
    ['абажур', true],
    ['абажу́р', true],
    ['Абажур', true],
    ['пʼятак', true],
    ["п'ятак", true],
    ['бренькотіти', true],
    ['абажурчик', false],
    ['авіа', false],
  ])('matches %s: %s', (lemma, listed) => {
    expect(inSumHeadwords(keys, lemma)).toBe(listed);
  });

  it('reads ґ as г, since СУМ-11 has no ґ', () => {
    expect(inSumHeadwords(sumHeadwordKeys('гречний\t<b>ГРЕ́ЧНИЙ</b>'), 'ґречний')).toBe(true);
  });
});
