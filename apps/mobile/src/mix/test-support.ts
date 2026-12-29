import type { Correction, Word } from '@slovo/contracts';

// The live Entries a test's Categories need: the Mix offers only a Category or
// a Subcategory that has one.

/** A live Word of the Category, sorted into its Subcategory when one is given. */
export function wordIn(categoryId: string, subcategoryId?: string): Word {
  const id = ['w', categoryId, subcategoryId].filter(Boolean).join('_');
  return {
    kind: 'word',
    id,
    lemma: id,
    stress: [],
    partOfSpeech: 'adverb',
    primaryDefinition: 'A meaning.',
    extraDefinitions: [],
    examples: [],
    synonyms: [],
    antonyms: [],
    registers: [],
    categoryId,
    ...(subcategoryId !== undefined && { subcategoryId }),
    rarity: 3,
    sources: [{ title: 'Test source' }],
    correctionIds: [],
    outOfGame: false,
    retired: false,
  };
}

/** A live Correction of the Category of Corrections. */
export function correctionIn(categoryId: string): Correction {
  return {
    kind: 'correction',
    id: `c_${categoryId}`,
    nonStandardForm: 'так кажуть',
    correctionType: 'calque',
    standardEquivalents: ['краще так'],
    explanation: 'An explanation.',
    examplePair: { nonStandard: 'Так кажуть.', standard: 'Краще так.' },
    categoryId,
    sources: [{ title: 'Test source' }],
    literaryUses: [],
    retired: false,
  };
}
