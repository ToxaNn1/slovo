import { describe, expect, it, vi } from 'vitest';

import { createTextComparison } from './text-comparison';

/** The UA Edition's Language Traits and Search letters. */
const ua = createTextComparison({
  languageTraits: { apostrophes: ['ʼ', "'", '’'], sortLocale: 'uk' },
  searchLetters: { ґ: 'г', ё: 'е' },
});

describe('a typed answer', () => {
  const matches = (typed: string, right: string) => ua.same(typed, right, 'typedAnswer');

  it('matches the right answer typed exactly', () => {
    expect(matches('ганок', 'ганок')).toBe(true);
    expect(matches('ганок', 'ганка')).toBe(false);
  });

  it('ignores case', () => {
    expect(matches('ҐАНОК', 'ґанок')).toBe(true);
    expect(matches('Ганка', 'ганок')).toBe(false);
  });

  it('ignores Stress marks on either side', () => {
    expect(matches('ґанок', 'ґа́нок')).toBe(true);
    expect(matches('ґа́нок', 'ґанок')).toBe(true);
    expect(matches('ґа́нка', 'ґа́нок')).toBe(false);
  });

  it('ignores the kind of apostrophe', () => {
    expect(matches("м'ята", 'мʼята')).toBe(true);
    expect(matches('м’ята', 'мʼята')).toBe(true);
    expect(matches("м'ята", "м'яти")).toBe(false);
    expect(matches('мята', 'мʼята')).toBe(false);
  });

  it('ignores spaces at the ends, never inside', () => {
    expect(matches('  ґанок \n', 'ґанок')).toBe(true);
    expect(matches('вити гніздо', 'вити  гніздо')).toBe(false);
    expect(matches('витигніздо', 'вити гніздо')).toBe(false);
  });

  it('tells г from ґ', () => {
    expect(matches('ганок', 'ґанок')).toBe(false);
    expect(matches('ГАНОК', 'ґанок')).toBe(false);
  });

  it('tells е from ё, even when a Stress mark is ignored', () => {
    expect(matches('ёлка', 'ёлка')).toBe(true);
    expect(matches('елка', 'ёлка')).toBe(false);
    expect(matches('е́лка', 'ёлка')).toBe(false);
  });

  it('takes out a Stress mark typed over a precomposed letter', () => {
    expect(matches('ї́жак', 'їжак')).toBe(true);
  });
});

describe('a Search query', () => {
  const queryKey = (text: string) => ua.key(text, 'searchQuery');

  it('is one for a text with or without capitals, Stress and ґ', () => {
    expect(queryKey('Ґанок')).toBe(queryKey('ганок'));
    expect(queryKey('га́нок')).toBe(queryKey('ганок'));
    expect(queryKey('ГА́НОК')).toBe(queryKey('ґанок'));
  });

  it('treats е and ё alike, with or without Stress', () => {
    expect(queryKey('Ёлка')).toBe(queryKey('елка'));
    expect(queryKey('ё́лка')).toBe(queryKey('елка'));
  });

  it('treats every kind of apostrophe alike', () => {
    expect(queryKey('мʼята')).toBe(queryKey("м'ята"));
    expect(queryKey('м’ята')).toBe(queryKey("м'ята"));
  });

  it('drops the spaces at the ends, never inside', () => {
    expect(queryKey('  на сумирному \n')).toBe(queryKey('на сумирному'));
    expect(queryKey('на сумирному')).not.toBe(queryKey('насумирному'));
  });

  it('reads no letters alike in an Edition without Search letters', () => {
    const plain = createTextComparison({
      languageTraits: { apostrophes: ['ʼ', "'", '’'], sortLocale: 'uk' },
      searchLetters: {},
    });
    expect(plain.same('Ґа́нок', 'ґанок', 'searchQuery')).toBe(true);
    expect(plain.same('ґанок', 'ганок', 'searchQuery')).toBe(false);
  });

  it('keeps every other letter apart', () => {
    expect(queryKey('ганок')).not.toBe(queryKey('ганка'));
    expect(queryKey('є')).not.toBe(queryKey('е'));
    expect(queryKey('ї')).not.toBe(queryKey('і'));
    expect(queryKey('й')).not.toBe(queryKey('и'));
    expect(queryKey('мята')).not.toBe(queryKey('мʼята'));
  });

  it('leaves a typed answer strict on г/ґ and е/ё', () => {
    expect(ua.same('ганок', 'ґанок', 'typedAnswer')).toBe(false);
    expect(ua.same('елка', 'ёлка', 'typedAnswer')).toBe(false);
    expect(ua.same("м'ята", 'мʼята', 'typedAnswer')).toBe(true);
  });
});

describe('a Definition or option', () => {
  const key = (text: string) => ua.key(text, 'definition');

  it('reads spaces between words as one, on top of a typed answer', () => {
    expect(key(' Невеликий  \n ГА́НОК ')).toBe('невеликий ганок');
    expect(key("прислів'я")).toBe('прислівʼя');
  });

  it('keeps г and ґ apart', () => {
    expect(key('ґанок')).not.toBe(key('ганок'));
  });
});

describe('an Edition’s own traits', () => {
  it('folds case with the Edition’s locale', () => {
    const tr = createTextComparison({
      languageTraits: { sortLocale: 'tr' },
      searchLetters: {},
    });
    expect(tr.key('KIZ', 'typedAnswer')).toBe('kız');
    expect(tr.same('KIZ', 'kiz', 'typedAnswer')).toBe(false);
  });

  it('compares no apostrophes alike in a language that lists none', () => {
    const en = createTextComparison({ languageTraits: { sortLocale: 'en' }, searchLetters: {} });
    expect(en.same("don't", 'don’t', 'typedAnswer')).toBe(false);
    expect(en.apostrophe).toBeUndefined();
  });

  it('tells the characters the Edition reads as an apostrophe', () => {
    expect(['ʼ', "'", '’'].every((character) => ua.isApostrophe(character))).toBe(true);
    expect(ua.isApostrophe('-')).toBe(false);
    const en = createTextComparison({ languageTraits: { sortLocale: 'en' }, searchLetters: {} });
    expect(en.isApostrophe("'")).toBe(false);
  });

  it('writes a text in lower case with the Edition’s locale', () => {
    const tr = createTextComparison({ languageTraits: { sortLocale: 'tr' }, searchLetters: {} });
    expect(tr.lowerCase('I')).toBe('ı');
    expect(ua.lowerCase('Ґ')).toBe('ґ');
  });

  it('writes every apostrophe as the first the Edition lists', () => {
    expect(ua.apostrophe).toBe('ʼ');
    expect(ua.key('м’ята', 'typedAnswer')).toBe('мʼята');
  });
});

describe('a text found in another', () => {
  const found = (text: string, sought: string) => {
    const range = ua.find(text, sought);
    return range && text.slice(range.start, range.end);
  };

  it('finds the first place the text holds it, as written in the text', () => {
    expect(found('Кіт і кіт', 'кіт')).toBe('Кіт');
    expect(ua.find('Кіт і кіт', 'кіт')).toEqual({ start: 0, end: 3 });
  });

  it('finds it over the Stress marks of either, keeping those of the match', () => {
    expect(found('Старий ґа́нок скрипить', 'ґанок')).toBe('ґа́нок');
    expect(found('Старий ганок скрипить', 'га́нок')).toBe('ганок');
    expect(found('Він прийшов з міста́', 'міста')).toBe('міста́');
  });

  it('finds it when both texts are written decomposed, as the key compares them', () => {
    const decomposed = (text: string) => text.normalize('NFD');
    expect(ua.find(decomposed('мій край'), decomposed('край'))).toEqual({ start: 5, end: 10 });
    expect(found(decomposed('Їжак, ї́жак'), decomposed('їжак'))).toBe(decomposed('Їжак'));
    expect(found(decomposed('мій край'), decomposed('ий'))).toBeUndefined();
  });

  it('finds it whatever the kind of apostrophe', () => {
    expect(found('Їх було п’ятеро', "п'ятеро")).toBe('п’ятеро');
  });

  it('keeps г and ґ, е and ё apart', () => {
    expect(ua.find('старий ганок', 'ґанок')).toBeUndefined();
    expect(ua.find('ёлка', 'елка')).toBeUndefined();
  });

  it('finds it as a whole word only when asked, an apostrophe or hyphen being part of a word', () => {
    expect(found('Підкова і кова', 'кова')).toBe('кова');
    expect(ua.find('Підкова і кова', 'кова', { wholeWord: true })).toEqual({ start: 10, end: 14 });
    expect(ua.find('м’ясо', 'ясо', { wholeWord: true })).toBeUndefined();
    expect(ua.find('ось-ось', 'ось', { wholeWord: true })).toBeUndefined();
    expect(found('Ма́ти, ти тут?', 'ти')).toBe('ти');
    expect(ua.find('Ма́ти, ти тут?', 'ти', { wholeWord: true })).toEqual({ start: 7, end: 9 });
  });

  it('grows to the edges of the words it falls in when asked, an ending and a Stress mark included', () => {
    const grown = (text: string, sought: string) => {
      const range = ua.find(text, sought, { toWordEdges: true });
      return range === undefined ? undefined : text.slice(range.start, range.end);
    };
    expect(grown('Гружчики пішли.', 'гружчик')).toBe('Гружчики');
    expect(grown('Вони приймали міри вчасно.', 'приймал')).toBe('приймали');
    expect(grown('Дзво́нарі прийшли.', 'дзвонар')).toBe('Дзво́нарі');
    expect(grown('Підкова і кова', 'ков')).toBe('Підкова');
    expect(grown('ось-ось прийде', 'ось')).toBe('ось-ось');
    expect(grown('старий ганок', 'двір')).toBeUndefined();
  });

  it('finds nothing in a text that does not hold it', () => {
    expect(ua.find('старий ганок', 'двір')).toBeUndefined();
    expect(ua.find('кіт', '')).toBeUndefined();
  });

  it('finds nothing that begins or ends inside the lower case of one character', () => {
    // «İ» is «i» and a combining dot above in lower case: neither half alone is found.
    expect(ua.find('İx', 'i')).toBeUndefined();
    expect(ua.find('İs', '\u0307s')).toBeUndefined();
  });

  it('folds case with the Edition’s locale, a lower case longer than its capital too', () => {
    const tr = createTextComparison({
      languageTraits: { apostrophes: [], sortLocale: 'tr' },
      searchLetters: {},
    });
    expect(tr.find('KIRMIZI elma', 'kırmızı')).toEqual({ start: 0, end: 7 });
    expect(ua.find('İstanbul', 'i̇stanbul')).toEqual({ start: 0, end: 8 });
  });
});

describe('a reflexive Lemma', () => {
  const uk = createTextComparison({
    languageTraits: { sortLocale: 'uk', reflexiveEndings: ['ся', 'сь'] },
    searchLetters: {},
  });

  it("ends in one of the Edition's reflexive endings, whatever its case and Stress marks", () => {
    expect(uk.isReflexive('сміятися')).toBe(true);
    expect(uk.isReflexive('журитись')).toBe(true);
    expect(uk.isReflexive('БОЯТИСЯ')).toBe(true);
    expect(uk.isReflexive('боя́тися́')).toBe(true);
    expect(uk.isReflexive('сидіти')).toBe(false);
    expect(uk.isReflexive('ся')).toBe(false);
  });

  it('is read without that ending, in lower case', () => {
    expect(uk.withoutReflexiveEnding('Знатися')).toBe('знати');
    expect(uk.withoutReflexiveEnding('сидіти')).toBe('сидіти');
    expect(uk.withoutReflexiveEnding('ся')).toBe('ся');
  });

  it('is never one in an Edition that names no reflexive endings', () => {
    expect(ua.isReflexive('сміятися')).toBe(false);
  });
});

describe('case folding', () => {
  it('follows the Edition locale where it folds case its own way', () => {
    const tr = createTextComparison({ languageTraits: { sortLocale: 'tr' }, searchLetters: {} });

    expect(tr.key('IŞIK', 'typedAnswer')).toBe('ışık');
    expect(ua.key('IŞIK', 'typedAnswer')).toBe('işik');
    expect(ua.key('ҐАНОК ЇЖАК', 'typedAnswer')).toBe('ґанок їжак');
  });

  it('reads no locale while keying a text in an Edition whose locale folds case as every other does', () => {
    const folded = vi.spyOn(String.prototype, 'toLocaleLowerCase');
    try {
      for (let at = 0; at < 50; at += 1) ua.key(`ҐАНОК ${String(at)}`, 'searchQuery');
      expect(ua.find('Ґа́нок', 'ҐАНОК')).toEqual({ start: 0, end: 6 });
      expect(folded).not.toHaveBeenCalled();
    } finally {
      folded.mockRestore();
    }
  });

  it('folds each text once in an Edition whose locale folds case its own way, however often it is keyed', () => {
    const tr = createTextComparison({ languageTraits: { sortLocale: 'tr' }, searchLetters: {} });
    const folded = vi.spyOn(String.prototype, 'toLocaleLowerCase');
    try {
      for (let at = 0; at < 50; at += 1) tr.same('IŞIK', 'ışık', 'typedAnswer');
      expect(folded.mock.calls.length).toBeLessThanOrEqual(2);
    } finally {
      folded.mockRestore();
    }
  });
});
