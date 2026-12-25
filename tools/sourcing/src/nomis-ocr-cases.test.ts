import { describe, expect, it } from 'vitest';

import type { NomisSaying } from './nomis';
import {
  nomisCandidates,
  nomisTables,
  parseReview,
  type Lexicon,
  type ReviewDecision,
} from './nomis-ocr';

const lexicon: Lexicon = new Set(
  (
    'хто за віру умирає той собі царство заробляє прийде час на нас тепло буде як бог поможе ' +
    "то гоже хвалиться обіцяє п'ять дасть"
  ).split(' '),
);

const saying = (id: string, text: string): NomisSaying => ({
  id,
  number: Number(id),
  printed: true,
  section: 'Бог',
  text,
});

function run(
  texts: readonly string[],
  review: ReadonlyMap<string, ReviewDecision> = new Map(),
  forms: Lexicon = lexicon,
) {
  return nomisCandidates({
    sayings: texts.map((text, index) => saying(String(index + 1), text)),
    lexicon: forms,
    existing: [],
    review,
  });
}

const fix = (text: string, kept: readonly string[] = []) =>
  new Map<string, ReviewDecision>([['1', { kind: 'fix', text, kept }]]);

describe('nomisCandidates: the editor fix', () => {
  it('names the OCR text it repairs, and no fix when it is the OCR text itself', () => {
    expect(run(['Прийде час'], fix('Прийде час')).candidates).toEqual([
      { id: '1', section: 'Бог', text: 'Прийде час', ocr: 'Прийде час', fixed: [] },
    ]);
    expect(run(['Прийде чсс'], fix('Прийде час')).candidates[0]?.fixed).toEqual([
      ['Прийде чсс', 'Прийде час'],
    ]);
  });

  it('takes a fix as far from the OCR text as a fifth of it, at least three letters, and no further', () => {
    expect(run(['Прийде час'], fix('Прийде час на')).candidates).toHaveLength(1);
    expect(run(['Прийде час'], fix('Прийде час на нас')).dropped).toEqual([
      {
        id: '1',
        text: 'Прийде час на нас',
        reason: 'not an OCR repair: the fix rewrites the saying',
      },
    ]);
    expect(
      run(['Хто за віру умирає, той'], fix('Хто за віру умирає, той собі')).candidates,
    ).toHaveLength(1);
  });

  it('names every kept word the OCR text lacks, and every unknown word and stray mark of the fix', () => {
    expect(run(['Прийде час'], fix('Прийде час', ['вуй', 'кінь'])).dropped[0]?.reason).toBe(
      'kept words the OCR text does not have: вуй, кінь',
    );
    expect(
      run(['Прийде вуй час кінь 9'], fix('Прийде вуй час кінь 7', ['вуй'])).dropped[0]?.reason,
    ).toBe('unknown words in the fix: кінь, 7');
  });
});

describe('parseReview on the edges of the file', () => {
  const ERROR = 'expected "<id>\\tfix\\t<text>[\\t<kept words>]" or "<id>\\tdrop\\t<reason>"';

  it('skips blank lines and indented comments, and trims every cell', () => {
    expect(parseReview('   \n  # a note\n 21 \t fix \t Прийде час \t час \n')).toEqual({
      ok: true,
      decisions: new Map([['21', { kind: 'fix', text: 'Прийде час', kept: ['час'] }]]),
    });
  });

  it('refuses a line with no id, too many cells, kept words on a drop, or another kind', () => {
    expect(
      parseReview(
        '\tfix\tПрийде час\n21\tfix\tа\tб\tв\n22\tdrop\tobvious\tчас\n23\tkeep\tПрийде час\n',
      ),
    ).toEqual({
      ok: false,
      errors: [1, 2, 3, 4].map((line) => `Line ${String(line)}: ${ERROR}`),
    });
  });
});

describe('nomisCandidates: the OCR repair', () => {
  it('reads every apostrophe as one and the old «-цця» in capitals too', () => {
    expect(
      run(['Обіцяє п’ять', 'ХВАЛИЦЦЯ!', 'ХВАЛИЦЬЦЯ']).candidates.map(({ text }) => text),
    ).toEqual(["Обіцяє п'ять", 'ХВАЛИТЬСЯ!']);
    expect(run(['ХВАЛИЦЬЦЯ', 'ХВАЛИЦЦЯ!']).dropped).toEqual([
      { id: '2', text: 'ХВАЛИТЬСЯ!', reason: 'a repeat of 1' },
    ]);
  });

  it('reads the old conjunction «и» before a space, in either case', () => {
    expect(run(['И тепло буде', 'Тепло и час']).candidates.map(({ text }) => text)).toEqual([
      'І тепло буде',
      'Тепло і час',
    ]);
  });

  it('repairs a word two confusions away, in its case, and a misread «п» written «іі»', () => {
    const result = run(['Бог иоможє', 'ИОМОЖЄ', 'Іірийде час']);
    expect(result.candidates.map(({ text, fixed }) => ({ text, fixed }))).toEqual([
      { text: 'Бог поможе', fixed: [['иоможє', 'поможе']] },
      { text: 'ПОМОЖЕ', fixed: [['ИОМОЖЄ', 'ПОМОЖЕ']] },
      { text: 'Прийде час', fixed: [['Іірийде', 'Прийде']] },
    ]);
  });

  it('allows a word of two letters one confusion only', () => {
    expect(run(['Тепло пї']).flagged).toEqual([
      { id: '1', section: 'Бог', text: 'Тепло пї', unknown: ['пї'] },
    ]);
  });

  it('takes the nearest repair and none when two are as near', () => {
    expect(
      run(['Бог иоможе'], new Map(), new Set([...lexicon, 'номожє'])).candidates[0]?.text,
    ).toBe('Бог поможе');
    expect(
      run(['Бог иоможе'], new Map(), new Set([...lexicon, 'номоже'])).flagged[0]?.unknown,
    ).toEqual(['иоможе']);
  });
});

describe('nomisTables: the OCR fixes', () => {
  it('lists every fix of a candidate', () => {
    const { candidates } = nomisTables(run(['Иоможе Бог, иоможє']));
    expect(candidates).toBe(
      '# id\tsection\ttext\tOCR fixes\n1\tБог\tПоможе Бог, поможе\tИоможе → Поможе; иоможє → поможе\n',
    );
  });
});
