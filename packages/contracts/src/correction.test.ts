import { describe, expect, it } from 'vitest';

import {
  CorrectionSchema,
  ExamplePairSchema,
  parseNonStandardExample,
  parseStandardExample,
} from './correction';

const pair = (standard: string) => ({ nonStandard: 'Ми приймаємо участь у конкурсі.', standard });

describe("a Correction's example pair", () => {
  it('accepts a standard sentence whose standard form is marked', () => {
    expect(ExamplePairSchema.safeParse(pair('Ми **беремо участь** у конкурсі.')).success).toBe(
      true,
    );
  });

  it.each([
    ['no marked standard form', 'Ми беремо участь у конкурсі.'],
    ['an unclosed mark', 'Ми **беремо участь у конкурсі.'],
    ['an empty mark', 'Ми **** беремо участь.'],
    ['a stray asterisk', 'Ми **беремо участь** у конкурсі*.'],
    ['a space inside a mark', 'Ми ** беремо участь** у конкурсі.'],
    ['a space at the end of a mark', 'Ми **беремо участь ** у конкурсі.'],
    ['two marks with nothing between', 'Ми **беремо****участь** у конкурсі.'],
  ])('refuses a standard sentence with %s, naming the field', (_, standard) => {
    const result = ExamplePairSchema.safeParse(pair(standard));

    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.path).toEqual(['standard']);
    expect(result.error?.issues[0]?.message).toMatch(/\*\*/);
  });
});

describe('parsing a standard example sentence', () => {
  it('splits it into its text and its standard form, in order', () => {
    expect(parseStandardExample('Ми **беремо участь** у конкурсі.')).toEqual({
      kind: 'marked',
      segments: [
        { kind: 'text', text: 'Ми ' },
        { kind: 'standardForm', text: 'беремо участь' },
        { kind: 'text', text: ' у конкурсі.' },
      ],
    });
  });

  it('keeps a standard form split by other words as two marked parts', () => {
    expect(parseStandardExample('**Взяти** це **до уваги**.')).toEqual({
      kind: 'marked',
      segments: [
        { kind: 'standardForm', text: 'Взяти' },
        { kind: 'text', text: ' це ' },
        { kind: 'standardForm', text: 'до уваги' },
        { kind: 'text', text: '.' },
      ],
    });
  });

  it('keeps the Stress marks of a stress trap inside the standard form', () => {
    expect(parseStandardExample('Переглянь **катало́г**.')).toEqual({
      kind: 'marked',
      segments: [
        { kind: 'text', text: 'Переглянь ' },
        { kind: 'standardForm', text: 'катало́г' },
        { kind: 'text', text: '.' },
      ],
    });
  });

  it('calls a sentence with no marked standard form broken', () => {
    const parsed = parseStandardExample('Ми беремо участь.');

    expect(parsed.kind).toBe('broken');
    expect(parsed.kind === 'broken' && parsed.problem).toMatch(/\*\*/);
  });

  it('reads a sentence that opens or ends with its standard form', () => {
    expect(parseStandardExample('**Беремо участь**')).toEqual({
      kind: 'marked',
      segments: [{ kind: 'standardForm', text: 'Беремо участь' }],
    });
  });

  it('names the problem of a broken sentence', () => {
    const problemOf = (text: string) => {
      const parsed = parseStandardExample(text);
      return parsed.kind === 'broken' ? parsed.problem : undefined;
    };

    expect(problemOf('Ми **  ** беремо участь.')).toBe(
      'Put the standard form between the ** marks',
    );
    expect(problemOf('Ми ** беремо** участь.')).toBe('Put no space just inside a ** mark');
    expect(problemOf('Ми **беремо****участь**.')).toBe(
      'Join two ** marks with nothing between them into one',
    );
  });
});

describe("a Correction's non-standard example sentence", () => {
  const withNonStandard = (nonStandard: string) => ({
    nonStandard,
    standard: 'Ми **беремо участь** у конкурсі.',
  });

  it('accepts one whose non-standard form is marked', () => {
    expect(
      ExamplePairSchema.safeParse(withNonStandard('Ми **приймаємо участь** у конкурсі.')).success,
    ).toBe(true);
  });

  it('accepts one with no mark yet, for content written before the marks', () => {
    expect(ExamplePairSchema.safeParse(withNonStandard('Ми приймаємо участь.')).success).toBe(true);
  });

  it.each([
    ['an unclosed mark', 'Ми **приймаємо участь у конкурсі.'],
    ['a stray asterisk', 'Ми **приймаємо** участь*.'],
    ['a space inside a mark', 'Ми ** приймаємо** участь.'],
  ])('refuses one with %s, naming the field', (_, nonStandard) => {
    const result = ExamplePairSchema.safeParse(withNonStandard(nonStandard));

    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.path).toEqual(['nonStandard']);
    expect(result.error?.issues[0]?.message).toMatch(/\*\*/);
  });

  it('reads the marked non-standard form in parts', () => {
    expect(parseNonStandardExample('**Прийняти** це **до уваги**.')).toEqual({
      kind: 'marked',
      segments: [
        { kind: 'nonStandardForm', text: 'Прийняти' },
        { kind: 'text', text: ' це ' },
        { kind: 'nonStandardForm', text: 'до уваги' },
        { kind: 'text', text: '.' },
      ],
    });
  });

  it('tells a sentence with no mark apart from a broken one', () => {
    expect(parseNonStandardExample('Ми приймаємо участь.')).toEqual({ kind: 'unmarked' });
    expect(parseNonStandardExample('Ми **приймаємо участь.').kind).toBe('broken');
  });
});

describe("a Correction's own Distractors", () => {
  const coffee = {
    id: 'c_coffee',
    nonStandardForm: 'кофе',
    correctionType: 'surzhyk',
    standardEquivalents: ['кава'],
    explanation: 'Українською — кава.',
    examplePair: { nonStandard: 'Я п’ю **кофе**.', standard: 'Я п’ю **каву**.' },
    categoryId: 'everyday',
    sources: [{ title: 'Власна лексикографічна редакція' }],
  };

  it('may be left out', () => {
    const result = CorrectionSchema.safeParse(coffee);

    expect(result.success).toBe(true);
    expect(result.data?.distractors).toBeUndefined();
  });

  it('takes exactly three distinct texts, in order', () => {
    expect(
      CorrectionSchema.parse({ ...coffee, distractors: ['чай', 'какао', 'компот'] }).distractors,
    ).toEqual(['чай', 'какао', 'компот']);
  });

  it.each([
    ['two', ['чай', 'какао']],
    ['four', ['чай', 'какао', 'компот', 'сік']],
    ['a repeat', ['чай', 'чай', 'компот']],
    ['an empty one', ['чай', '', 'компот']],
  ])('refuses %s, naming the field', (_, distractors) => {
    const result = CorrectionSchema.safeParse({ ...coffee, distractors });

    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.path[0]).toBe('distractors');
  });

  it('takes the day they were checked and refuses a day that is not one', () => {
    expect(CorrectionSchema.parse(coffee).distractorsCheckedOn).toBeUndefined();
    expect(
      CorrectionSchema.parse({ ...coffee, distractorsCheckedOn: '2026-12-11' })
        .distractorsCheckedOn,
    ).toBe('2026-12-11');
    const result = CorrectionSchema.safeParse({ ...coffee, distractorsCheckedOn: '2026-13-40' });

    expect(result.error?.issues[0]?.path[0]).toBe('distractorsCheckedOn');
  });
});
