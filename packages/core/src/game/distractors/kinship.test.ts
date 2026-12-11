import { describe, expect, it } from 'vitest';

import { testComparison } from '../../test-support';
import { holdsRootOf, lengthsFit, looksAlike, nearlySame, sharesRoot } from './kinship';

describe('two words that share a root', () => {
  it.each([
    ['ойконім', 'епонім'],
    ['гідронім', 'ойконім'],
    ['кобза', 'кобзар'],
    ['Ойконім', 'епонім'],
  ])('«%s» and «%s» share one', (one, other) => {
    expect(sharesRoot(testComparison, one, other)).toBe(true);
  });

  it.each([
    ['кобза', 'оброк'],
    ['вирій', 'ослін'],
    ['кит', 'китиця'],
    ['байдикувати', 'мандрівка'],
  ])('«%s» and «%s» share none', (one, other) => {
    expect(sharesRoot(testComparison, one, other)).toBe(false);
  });
});

describe('two words that look alike (QA 10.12)', () => {
  it.each([
    ['відсіля', 'відтіля'],
    ['Відсіля', 'відтіля'],
    ['невдача', 'невдаха'],
    ['кобза', 'кобзи'],
  ])('«%s» and «%s» look alike', (one, other) => {
    expect(looksAlike(testComparison, one, other)).toBe(true);
  });

  it.each([
    ['відсіля', 'вирій'],
    ['кобза', 'оброк'],
    ['мов', 'мох'],
    ['відтіля', 'звідусіль'],
  ])('«%s» and «%s» do not', (one, other) => {
    expect(looksAlike(testComparison, one, other)).toBe(false);
  });
});

describe('a text that holds the root of a word', () => {
  it('holds it in another form of the word', () => {
    expect(holdsRootOf(testComparison, 'Грав на кобзі весь вечір.', 'кобзар')).toBe(true);
  });

  it('holds none in words of other roots', () => {
    expect(holdsRootOf(testComparison, 'Грав на сопілці весь вечір.', 'кобзар')).toBe(false);
  });
});

describe('two Definitions that read as one', () => {
  it.each([
    ['Дуже швидко.', 'Дуже швидко бігти.'],
    ['Назва населеного пункту.', 'Назва населених пунктів.'],
    ['Бути дуже хитрим і спритним.', 'Бути дуже хитрим, спритним.'],
  ])('«%s» and «%s» do', (one, other) => {
    expect(nearlySame(testComparison, one, other)).toBe(true);
  });

  it.each([
    ['Назва річки.', 'Назва гори чи пагорба.'],
    ['Бути дуже уважним.', 'Бути дуже обережним.'],
  ])('«%s» and «%s» do not', (one, other) => {
    expect(nearlySame(testComparison, one, other)).toBe(false);
  });
});

describe('the lengths of two options', () => {
  it('fit when neither stands out', () => {
    expect(lengthsFit('a'.repeat(60), 'b'.repeat(45))).toBe(true);
    expect(lengthsFit('a'.repeat(8), 'b'.repeat(18))).toBe(true);
  });

  it('do not when one is about twice the other', () => {
    expect(lengthsFit('a'.repeat(77), 'b'.repeat(39))).toBe(false);
    expect(lengthsFit('a'.repeat(20), 'b'.repeat(60))).toBe(false);
  });
});
