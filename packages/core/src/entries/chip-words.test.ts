import type { Gender, PartOfSpeech, Register } from '@slovo/contracts';
import { describe, expect, it } from 'vitest';

import { chipWords } from '../index';

interface Traits {
  partOfSpeech?: PartOfSpeech;
  gender?: Gender;
  registers?: readonly Register[];
  region?: string;
}

/** A masculine noun with no register label, but for the traits given. */
const listed = (id: string, traits: Traits = {}) => ({
  id,
  partOfSpeech: 'noun' as PartOfSpeech,
  gender: 'masculine' as Gender | undefined,
  region: undefined as string | undefined,
  ...traits,
  registers: [...(traits.registers ?? [])],
});

/** The same Word as its card gives it. */
const onCard = ({ id, ...traits }: ReturnType<typeof listed>) => ({ wordId: id, ...traits });

const idsOf = (words: readonly { id: string }[]) => words.map(({ id }) => id);

describe('chipWords', () => {
  const words = ['w_1', 'w_2', 'w_3', 'w_4', 'w_5'].map((id) => listed(id));
  const [first, second, , fourth, fifth] = words.map(onCard) as [
    ReturnType<typeof onCard>,
    ReturnType<typeof onCard>,
    ReturnType<typeof onCard>,
    ReturnType<typeof onCard>,
    ReturnType<typeof onCard>,
  ];

  it('gives the three Words after this one', () => {
    expect(idsOf(chipWords(words, first, 'category'))).toEqual(['w_2', 'w_3', 'w_4']);
    expect(idsOf(chipWords(words, second, 'category'))).toEqual(['w_3', 'w_4', 'w_5']);
  });

  it('goes round again after the last', () => {
    expect(idsOf(chipWords(words, fourth, 'category'))).toEqual(['w_5', 'w_1', 'w_2']);
    expect(idsOf(chipWords(words, fifth, 'category'))).toEqual(['w_1', 'w_2', 'w_3']);
  });

  it('never gives the Word itself, nor a Word twice', () => {
    expect(idsOf(chipWords(words.slice(0, 2), first, 'category'))).toEqual(['w_2']);
    expect(chipWords(words.slice(0, 1), first, 'category')).toEqual([]);
  });

  it('starts from the first for a Word the Category no longer lists', () => {
    expect(idsOf(chipWords(words, onCard(listed('w_9')), 'category'))).toEqual([
      'w_1',
      'w_2',
      'w_3',
    ]);
  });

  it('gives those of the same part of speech and gender', () => {
    const mixed = [
      listed('w_1'),
      listed('w_2', { gender: 'feminine' }),
      { ...listed('w_3', { partOfSpeech: 'verb' }), gender: undefined },
      listed('w_4'),
      { ...listed('w_5', { partOfSpeech: 'verb' }), gender: undefined },
    ] as const;

    expect(idsOf(chipWords(mixed, onCard(mixed[0]), 'partOfSpeech'))).toEqual(['w_4']);
    expect(idsOf(chipWords(mixed, onCard(mixed[2]), 'partOfSpeech'))).toEqual(['w_5']);
  });

  it('gives those with the same register label, or of the same region', () => {
    const dialect = [
      listed('w_1', { registers: ['dialectal', 'archaic'], region: 'Гуцульщина' }),
      listed('w_2', { registers: ['dialectal'], region: 'Полісся' }),
      listed('w_3', { registers: ['archaic'] }),
      listed('w_4', { registers: ['dialectal'], region: 'Гуцульщина' }),
      listed('w_5', { registers: ['dialectal'] }),
    ] as const;

    expect(idsOf(chipWords(dialect, onCard(dialect[0]), 'dialectal'))).toEqual([
      'w_2',
      'w_4',
      'w_5',
    ]);
    expect(idsOf(chipWords(dialect, onCard(dialect[0]), 'archaic'))).toEqual(['w_3']);
    expect(idsOf(chipWords(dialect, onCard(dialect[0]), 'region'))).toEqual(['w_4']);
  });

  it('finds no Words of a region the Word does not name', () => {
    expect(chipWords(words, first, 'region')).toEqual([]);
  });
});
