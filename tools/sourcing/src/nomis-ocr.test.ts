import { describe, expect, it } from 'vitest';

import type { NomisSaying } from './nomis';
import {
  nomisCandidates,
  nomisTables,
  parseReview,
  type Lexicon,
  type ReviewDecision,
} from './nomis-ocr';

/** A word-form list as the morfologik dictionary gives it: lowercase forms, one apostrophe. */
const lexicon: Lexicon = new Set(
  (
    'хто за віру умирає вмирає той собі царство заробляє прийде і час на нас натопи хату ' +
    'тепло буде у бога все мога сміються з людей а самі не знають що робити як бог поможе ' +
    "то гоже під богом ходимо поміг би б не нам хвалиться обіцяє дасть п'ять"
  ).split(' '),
);

function saying(id: string, text: string, section = 'Бог'): NomisSaying {
  const number = Number(id.split('+')[0]);
  return { id, number, printed: !id.includes('+'), section, text };
}

function run(
  sayings: readonly NomisSaying[],
  options: { existing?: readonly string[]; review?: ReadonlyMap<string, ReviewDecision> } = {},
  forms: Lexicon = lexicon,
) {
  return nomisCandidates({
    sayings,
    lexicon: forms,
    existing: options.existing ?? [],
    review: options.review ?? new Map(),
  });
}

describe('nomisCandidates', () => {
  it('passes a saying whose every word the dictionary knows, with its section and number', () => {
    const result = run([saying('21', 'У Бога все мога.')]);
    expect(result.candidates).toEqual([
      { id: '21', section: 'Бог', text: 'У Бога все мога.', ocr: 'У Бога все мога.', fixed: [] },
    ]);
    expect(result.flagged).toEqual([]);
  });

  it('modernises the old spelling where the meaning stays: «-цця» and the conjunction «и»', () => {
    const result = run([saying('7+1', 'Сміюцця з людей, а самі не знають, що робити.')]);
    expect(result.candidates[0]?.text).toBe('Сміються з людей, а самі не знають, що робити.');
    expect(run([saying('7+2', 'Прийде и на нас час.')]).candidates[0]?.text).toBe(
      'Прийде і на нас час.',
    );
  });

  it('fixes an OCR confusion when exactly one known word comes out of it, and says so', () => {
    const result = run([
      saying('5', 'Прпйде і на нас час.'),
      saying('6', 'Натопп хату — тепло буде.'),
    ]);
    expect(result.candidates.map((candidate) => candidate.text)).toEqual([
      'Прийде і на нас час.',
      'Натопи хату — тепло буде.',
    ]);
    expect(result.candidates[0]?.fixed).toEqual([['Прпйде', 'Прийде']]);
  });

  it('modernises «-цьця» as well', () => {
    expect(run([saying('9', 'Сміюцьця з людей.')]).candidates[0]?.text).toBe('Сміються з людей.');
  });

  it('never trades a word the dictionary lacks for another word by г/т, which the OCR rarely confuses', () => {
    const result = run(
      [saying('21', 'У Бога все мога.')],
      {},
      new Set(['у', 'бога', 'все', 'мота']),
    );
    expect(result.flagged.map((flagged) => flagged.unknown)).toEqual([['мога']]);
  });

  it('flags the stray marks of a misread source note, which no word check catches', () => {
    const result = run([saying('640+10', 'Натопи хату — тепло буде.Л\\ Ном.')]);
    expect(result.candidates).toEqual([]);
    expect(result.flagged[0]?.unknown).toContain('\\');
  });

  it('trusts a word of one or two letters only from the common short words, so «па» reads «на»', () => {
    const forms = new Set([...lexicon, 'па', 'ги', 'іі']);
    expect(run([saying('3', 'Прийде і па нас час.')], {}, forms).candidates[0]?.text).toBe(
      'Прийде і на нас час.',
    );
    const result = run([saying('4', 'Прийде ги на нас п час.')], {}, forms);
    expect(result.flagged.map((flagged) => flagged.unknown)).toEqual([['ги', 'п']]);
  });

  it('reads Latin look-alikes as the Cyrillic letters they are', () => {
    expect(run([saying('8', 'Хтo зa вiру умирає.')]).candidates[0]?.text).toBe(
      'Хто за віру умирає.',
    );
  });

  it('flags a saying with a word the dictionary does not know, never guessing it', () => {
    const result = run([saying('19', 'Хто собі що обіцує, тое Бог нідує.')]);
    expect(result.candidates).toEqual([]);
    expect(result.flagged).toEqual([
      {
        id: '19',
        section: 'Бог',
        text: 'Хто собі що обіцує, тое Бог нідує.',
        unknown: ['обіцує', 'тое', 'нідує'],
      },
    ]);
  });

  it('takes the editor fix of a flagged saying when it only repairs the OCR', () => {
    const review = new Map<string, ReviewDecision>([
      ['21+7', { kind: 'fix', text: 'Як би не Бог — хто б нам поміг!', kept: [] }],
    ]);
    const result = run([saying('21+7', 'Як би не Бог — хто б нам помігі')], { review });
    expect(result.candidates).toEqual([
      expect.objectContaining({ id: '21+7', text: 'Як би не Бог — хто б нам поміг!' }),
    ]);
  });

  it('keeps a word the editor read on the scan only when the OCR text has it', () => {
    const kept = new Map<string, ReviewDecision>([
      ['19', { kind: 'fix', text: 'Хто собі що обіцяє, тое Бог дасть.', kept: ['тое'] }],
    ]);
    const original = saying('19', 'Хто собі що обіцяє, тое Бог дасть.');
    expect(run([original], { review: kept }).candidates).toHaveLength(1);
    const invented = new Map<string, ReviewDecision>([
      ['19', { kind: 'fix', text: 'Хто собі що обіцяє, тее Бог дасть.', kept: ['тее'] }],
    ]);
    const [dropped] = run([original], { review: invented }).dropped;
    expect(dropped?.id).toBe('19');
    expect(dropped?.reason).toMatch(/тее/u);
  });

  it('refuses a fix that rewrites the saying instead of repairing it, and drops the saying', () => {
    const review = new Map<string, ReviewDecision>([
      ['21+7', { kind: 'fix', text: 'Як Бог поможе, то все буде гоже.', kept: [] }],
    ]);
    const result = run([saying('21+7', 'Як би не Бог — хто б нам помігі')], { review });
    expect(result.candidates).toEqual([]);
    expect(result.dropped.map((dropped) => dropped.id)).toEqual(['21+7']);
    expect(result.dropped[0]?.reason).toMatch(/not an OCR repair/u);
  });

  it('drops what the editor drops, an obvious saying among them, with the reason', () => {
    const review = new Map<string, ReviewDecision>([['21', { kind: 'drop', reason: 'obvious' }]]);
    expect(run([saying('21', 'У Бога все мога.')], { review }).dropped).toEqual([
      { id: '21', text: 'У Бога все мога.', reason: 'obvious' },
    ]);
  });

  it('drops a saying the collection has and a repeat of an earlier candidate', () => {
    const result = run(
      [
        saying('21', 'У Бога все мога.'),
        saying('22', 'Під Богом ходимо.'),
        saying('23', 'Під богом ходимо!'),
      ],
      { existing: ['У Бога все мога'] },
    );
    expect(result.candidates.map((candidate) => candidate.id)).toEqual(['22']);
    expect(result.dropped.map((dropped) => dropped.reason)).toEqual([
      'the collection has it',
      'a repeat of 22',
    ]);
  });
});

describe('parseReview', () => {
  it('reads fixes, kept words and drops, one saying per line', () => {
    const parsed = parseReview(
      '# id\tfix|drop\ttext or reason\tkept words\n' +
        '21+7\tfix\tЯк би не Бог — хто б нам поміг!\n' +
        '19\tfix\tХто собі що обіцяє, тое Бог дасть.\tтое\n' +
        '21\tdrop\tobvious\n',
    );
    expect(parsed).toEqual({
      ok: true,
      decisions: new Map([
        ['21+7', { kind: 'fix', text: 'Як би не Бог — хто б нам поміг!', kept: [] }],
        ['19', { kind: 'fix', text: 'Хто собі що обіцяє, тое Бог дасть.', kept: ['тое'] }],
        ['21', { kind: 'drop', reason: 'obvious' }],
      ]),
    });
  });

  it('names every line it cannot read', () => {
    expect(parseReview('21\tkeep\n22\tfix\n')).toEqual({
      ok: false,
      errors: [
        'Line 1: expected "<id>\\tfix\\t<text>[\\t<kept words>]" or "<id>\\tdrop\\t<reason>"',
        'Line 2: expected "<id>\\tfix\\t<text>[\\t<kept words>]" or "<id>\\tdrop\\t<reason>"',
      ],
    });
  });
});

describe('nomisTables', () => {
  it('lists candidates with section and number, flagged and dropped sayings, one per line', () => {
    const review = new Map<string, ReviewDecision>([['22', { kind: 'drop', reason: 'obvious' }]]);
    const tables = nomisTables(
      run(
        [
          saying('5', 'Прпйде і на нас час.'),
          saying('19', 'Хто собі що обіцує, тое Бог нідує.'),
          saying('22', 'Під Богом ходимо.'),
        ],
        { review },
      ),
    );
    expect(tables.candidates).toBe(
      '# id\tsection\ttext\tOCR fixes\n5\tБог\tПрийде і на нас час.\tПрпйде → Прийде\n',
    );
    expect(tables.flagged).toBe(
      '# id\tsection\tunknown words\ttext\n19\tБог\tобіцує, тое, нідує\tХто собі що обіцує, тое Бог нідує.\n',
    );
    expect(tables.dropped).toBe('# id\treason\ttext\n22\tobvious\tПід Богом ходимо.\n');
  });
});
