import { describe, expect, it } from 'vitest';

import {
  CorrectionSchema,
  ExamplePairSchema,
  formInSentence,
  formPartsOf,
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

describe("a Correction's marked non-standard sentence", () => {
  const withNonStandard = (nonStandard: string) => ({
    nonStandard,
    standard: 'Просимо **взяти** наші рекомендації **до уваги**.',
  });

  it('accepts a non-standard sentence with no marks, which the Round searches instead', () => {
    expect(ExamplePairSchema.safeParse(withNonStandard('Просимо прийняти це.')).success).toBe(true);
  });

  it('accepts a non-standard sentence whose non-standard form is marked in parts', () => {
    expect(
      ExamplePairSchema.safeParse(
        withNonStandard('Просимо **прийняти** наші рекомендації **до уваги**.'),
      ).success,
    ).toBe(true);
  });

  it.each([
    ['an unclosed mark', 'Просимо **прийняти наші рекомендації.'],
    ['an empty mark', 'Просимо **** прийняти.'],
    ['a stray asterisk', 'Просимо **прийняти** це*.'],
    ['a space inside a mark', 'Просимо ** прийняти** це.'],
    ['two marks with nothing between', 'Просимо **прийняти****до уваги**.'],
  ])('refuses a non-standard sentence with %s, naming the field', (_, nonStandard) => {
    const result = ExamplePairSchema.safeParse(withNonStandard(nonStandard));

    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.path).toEqual(['nonStandard']);
    expect(result.error?.issues[0]?.message).toMatch(/\*/);
  });

  it('reads the marked non-standard form in its parts, in order', () => {
    expect(parseNonStandardExample('Просимо **прийняти** це **до уваги**.')).toEqual({
      kind: 'marked',
      segments: [
        { kind: 'text', text: 'Просимо ' },
        { kind: 'nonStandardForm', text: 'прийняти' },
        { kind: 'text', text: ' це ' },
        { kind: 'nonStandardForm', text: 'до уваги' },
        { kind: 'text', text: '.' },
      ],
    });
  });

  it('calls a sentence with no marks unmarked rather than broken', () => {
    expect(parseNonStandardExample('Просимо прийняти це.')).toEqual({ kind: 'unmarked' });
  });
});

describe('a form in sentence form', () => {
  it('joins the parts of a split form with an ellipsis', () => {
    expect(formInSentence(['взяти', 'до уваги'])).toBe('взяти … до уваги');
  });

  it('keeps a form of one part as it is', () => {
    expect(formInSentence(['взяти до уваги'])).toBe('взяти до уваги');
  });

  it('splits a form in sentence form back into its parts', () => {
    expect(formPartsOf('взяти … до уваги')).toEqual(['взяти', 'до уваги']);
    expect(formPartsOf('взяти до уваги')).toEqual(['взяти до уваги']);
  });
});

describe("a Correction's own Distractors", () => {
  const correction = (overrides: Record<string, unknown>) => ({
    id: 'c_takeintoaccount',
    nonStandardForm: 'прийняти до уваги',
    correctionType: 'calque',
    standardEquivalents: ['взяти до уваги'],
    explanation: 'Пояснення.',
    examplePair: {
      nonStandard: 'Просимо **прийняти** це **до уваги**.',
      standard: 'Просимо **взяти** це **до уваги**.',
    },
    categoryId: 'work',
    sources: [{ title: 'Власна лексикографічна редакція' }],
    ...overrides,
  });

  it('leaves them out when a Correction has none', () => {
    const parsed = CorrectionSchema.parse(correction({}));

    expect(parsed.distractors).toBeUndefined();
  });

  it('keeps three Distractors in sentence form, in their order', () => {
    const distractors = ['взяти … до відома', 'прийняти … до виконання', 'узяти … на увагу'];

    expect(CorrectionSchema.parse(correction({ distractors })).distractors).toEqual(distractors);
  });

  it.each([
    ['two', ['взяти … до відома', 'прийняти … до виконання']],
    ['four', ['а', 'б', 'в', 'г']],
  ])('refuses %s Distractors', (_, distractors) => {
    const result = CorrectionSchema.safeParse(correction({ distractors }));

    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.path).toEqual(['distractors']);
  });

  it('refuses a Distractor written twice', () => {
    const result = CorrectionSchema.safeParse(
      correction({ distractors: ['взяти … до відома', 'взяти … до відома', 'узяти … на увагу'] }),
    );

    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.path).toEqual(['distractors']);
  });
});
