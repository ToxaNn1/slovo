import { describe, expect, it } from 'vitest';

import { exampleFlags, isPublicDomain } from './examples';

const OWN = { text: 'Дід поклав ковадло біля горна.' };
const FRANKO = { text: 'Біля кузні лежало ковадло.', author: 'І. Франко' };

describe('the Examples of a Word (ADR 0146)', () => {
  it('passes 2 or 3 clean Examples, one the Edition’s own, the rest by public-domain authors', () => {
    expect(exampleFlags([FRANKO, OWN], 2026)).toEqual([]);
    expect(
      exampleFlags([FRANKO, { text: 'Мов з ковадла.', author: 'Панас Мирний' }, OWN], 2026),
    ).toEqual([]);
  });

  it('flags fewer than 2 or more than 3 Examples', () => {
    expect(exampleFlags([OWN], 2026)).toEqual([
      'examples: 1 Example(s); a Word has 2 or 3, at least one the Edition’s own without an author',
    ]);
    expect(exampleFlags(undefined, 2026)).toEqual([
      'examples: 0 Example(s); a Word has 2 or 3, at least one the Edition’s own without an author',
    ]);
    expect(exampleFlags([FRANKO, FRANKO, FRANKO, OWN], 2026)).toHaveLength(1);
  });

  it('flags Examples that all have an author', () => {
    expect(exampleFlags([FRANKO, FRANKO], 2026)).toEqual([
      'examples: every Example has an author; at least one must be the Edition’s own, without an author',
    ]);
  });

  it('flags editorial brackets and «..» or «…» cuts in any Example', () => {
    expect(
      exampleFlags(
        [
          { text: 'Ковадло [у кузні] дзвеніло.', author: 'І. Франко' },
          { text: 'Ковадло.. дзвеніло.' },
          { text: 'Ковадло дзвеніло…' },
        ],
        2026,
      ),
    ).toEqual([
      'examples: Example 0 has an editorial bracket […]: «Ковадло [у кузні] дзвеніло.»',
      'examples: Example 1 has a «..» or «…» cut: «Ковадло.. дзвеніло.»',
      'examples: Example 2 has a «..» or «…» cut: «Ковадло дзвеніло…»',
    ]);
  });

  it('flags an author still under copyright and one the table does not know', () => {
    expect(exampleFlags([{ text: 'Сад цвів.', author: 'О. Довженко' }, OWN], 2026)).toEqual([
      'examples: Example 0 is by О. Довженко, who died in 1956 and is not in the public domain in 2026: drop the Example (keptExamples) or write the Edition’s own',
    ]);
    expect(exampleFlags([{ text: 'Сад цвів.', author: 'П. Загребельний' }, OWN], 2026)).toEqual([
      'examples: Example 0 is by П. Загребельний, whom the public-domain table does not know: drop the Example (keptExamples) or write the Edition’s own',
    ]);
  });

  it('counts 70 full years after the year of death', () => {
    expect(isPublicDomain('О. Довженко', 2026)).toBe(false);
    expect(isPublicDomain('О. Довженко', 2027)).toBe(true);
    expect(isPublicDomain('Остап Вишня', 2027)).toBe(true);
    expect(isPublicDomain('Іван Франко', 2026)).toBe(true);
    expect(isPublicDomain('Г. Квітка-Основ’яненко', 2026)).toBe(true);
    expect(isPublicDomain('Леся Українка', 2026)).toBe(true);
    expect(isPublicDomain('Ю. Андрухович', 2026)).toBe(false);
  });

  it('knows the public-domain authors of PluG the dry run met, by their whole name', () => {
    for (const author of [
      'Андрій Чайковський',
      'Адріан Кащенко',
      'Антін Крушельницький',
      'Дмитро Яворницький',
      'Дмитро Дорошенко',
      'Архип Тесленко',
      'Федір Заревич',
      'Володимир Винниченко',
      'Сергій Єфремов',
      'Михайло Грушевський',
      'Ольга Кобилянська',
      'Наталя Кобринська',
      'Юліан Опільський',
      'Степан Руданський',
      'Микола Голубець',
      'Юрій Яновський',
      'Всеволод Петрів',
    ]) {
      expect(isPublicDomain(author, 2026)).toBe(true);
    }
    expect(isPublicDomain('Петро Дорошенко', 2026)).toBe(false);
  });
});
