import { describe, expect, it } from 'vitest';

import { CorrectionOutputSchema, CorrectionSchema } from './correction';
import { IdiomOutputSchema, IdiomSchema } from './idiom';
import { SynonymRowOutputSchema, SynonymRowSchema } from './synonym-row';
import { TipOutputSchema, TipSchema } from './tip';

const source = [{ title: 'Власна лексикографічна редакція' }];

/** One authored Entry of each kind but Words, with no rarity written yet. */
const untagged = {
  correction: {
    schemas: [CorrectionSchema, CorrectionOutputSchema],
    entry: {
      id: 'c_1',
      nonStandardForm: 'на протязі року',
      correctionType: 'calque',
      standardEquivalents: ['протягом року'],
      explanation: 'Протяг — це вітер.',
      examplePair: { nonStandard: 'На протязі року.', standard: '**Протягом року**.' },
      categoryId: 'everyday',
      sources: source,
    },
  },
  idiom: {
    schemas: [IdiomSchema, IdiomOutputSchema],
    entry: {
      id: 'i_1',
      expression: 'бити байдики',
      idiomType: 'idiom',
      primaryDefinition: 'Ледарювати.',
      sources: source,
    },
  },
  synonymRow: {
    schemas: [SynonymRowSchema, SynonymRowOutputSchema],
    entry: {
      id: 'r_1',
      dominant: { text: 'іти', stress: [0] },
      meaning: 'Рухатися пішки.',
      members: ['простувати', 'чимчикувати', 'шкандибати', 'плентатися', 'дибати'].map((text) => ({
        text,
        stress: [0],
      })),
      sources: source,
    },
  },
  tip: {
    schemas: [TipSchema, TipOutputSchema],
    entry: {
      id: 't_1',
      title: 'Котра година?',
      standardForm: 'Котра година?',
      explanation: 'Час питають порядковим числом.',
      sources: source,
      gameQuestion: {
        prompt: 'Як спитати?',
        rightAnswer: 'Котра година?',
        wrongAnswers: ['Скільки час?', 'Скільки годин?', 'Який час?'],
      },
    },
  },
} as const;

describe.each(Object.entries(untagged))(
  'the rarity of a %s (ADR 0216)',
  (_, { schemas, entry }) => {
    it.each(schemas.map((schema) => [schema]))(
      'is optional: an untagged one has none',
      (schema) => {
        const parsed = schema.safeParse(entry);

        expect(parsed.error).toBeUndefined();
        expect(parsed.data !== undefined && 'rarity' in parsed.data).toBe(false);
      },
    );

    it.each(schemas.map((schema) => [schema]))('takes a rarity from 1 to 5', (schema) => {
      expect(schema.safeParse({ ...entry, rarity: 1 }).data).toMatchObject({ rarity: 1 });
      expect(schema.safeParse({ ...entry, rarity: 5 }).data).toMatchObject({ rarity: 5 });
    });

    it.each(schemas.map((schema) => [schema]))('refuses a rarity that is not one', (schema) => {
      for (const rarity of [0, 6, 2.5, '3']) {
        expect(schema.safeParse({ ...entry, rarity }).error?.issues[0]?.path).toEqual(['rarity']);
      }
    });
  },
);
