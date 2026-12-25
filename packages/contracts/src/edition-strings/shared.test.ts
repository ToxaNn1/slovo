import { describe, expect, it } from 'vitest';

import {
  fill,
  inMixPlace,
  MaybeByMixPlaceSchema,
  PluralLabelSchema,
  pluralCount,
  pluralForm,
  pluralOf,
  templateOf,
} from './shared';

const forms = {
  one: '{count} слово',
  few: '{count} слова',
  many: '{count} слів',
  other: '{count} слова',
};

describe('a template of the Edition strings', () => {
  it('takes a text with every placeholder it names', () => {
    const template = templateOf('word', 'count');

    expect(template.safeParse('{count} разів: {word}').success).toBe(true);
    expect(template.safeParse('{word}').error?.issues.map(({ message }) => message)).toEqual([
      'Expected the placeholders {word}, {count}',
    ]);
    expect(templateOf().safeParse('Будь-що').success).toBe(true);
  });

  it('fills the placeholders it has values for and keeps the others', () => {
    expect(fill('{word} — {count} {unknown}', { word: 'ґречність', count: '3' })).toBe(
      'ґречність — 3 {unknown}',
    );
    expect(fill('без місць', { word: 'x' })).toBe('без місць');
  });
});

describe('a text by the place of the Mix', () => {
  it('reads one text for both places, or one for each', () => {
    expect(MaybeByMixPlaceSchema.safeParse('Мікс').success).toBe(true);
    expect(MaybeByMixPlaceSchema.safeParse({ tab: 'Мікс', settings: 'Мікс стрічки' }).success).toBe(
      true,
    );
    expect(MaybeByMixPlaceSchema.safeParse({ tab: 'Мікс' }).success).toBe(false);
    expect(inMixPlace('Мікс', 'settings')).toBe('Мікс');
    expect(inMixPlace({ tab: 'Мікс', settings: 'Мікс стрічки' }, 'settings')).toBe('Мікс стрічки');
    expect(inMixPlace({ tab: 'Мікс', settings: 'Мікс стрічки' }, 'tab')).toBe('Мікс');
  });
});

describe('the plural forms', () => {
  it('picks the form of the count by the rules of the locale', () => {
    const form = pluralForm('uk');

    expect([1, 3, 5, 21].map((count) => form(forms, count))).toEqual([
      '{count} слово',
      '{count} слова',
      '{count} слів',
      '{count} слово',
    ]);
    expect(form({ other: '{count} words' }, 1)).toBe('{count} words');
  });

  it('writes the count into its form', () => {
    expect(pluralCount('uk')(forms, 5)).toBe('5 слів');
  });

  it('takes forms with the count and the names, and the other form always', () => {
    const schema = pluralOf('word');

    expect(schema.safeParse({ one: '{count} {word}', other: '{count} {word}' }).success).toBe(true);
    expect(schema.safeParse({ one: '{count}', other: '{count} {word}' }).success).toBe(false);
    expect(schema.safeParse({ one: '{count} {word}' }).success).toBe(false);
  });

  it('takes a label beside a number only without the count', () => {
    expect(PluralLabelSchema.safeParse({ one: 'слово', other: 'слова' }).success).toBe(true);
    expect(PluralLabelSchema.safeParse({ other: '{count} слова' }).error?.issues[0]?.message).toBe(
      'Expected no {count}: the number is drawn apart',
    );
  });
});
