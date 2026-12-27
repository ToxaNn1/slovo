import { describe, expect, it } from 'vitest';

import type { Correction, SynonymRow, Word } from '@slovo/contracts';

import { buildWordCard } from './word-card';
import { createEntries, EVERYTHING_IN } from './entries';
import { createMemoryContentPort } from '../testing';
import { createTextComparison } from '../text/text-comparison';

/** A Word with only what every Word has; each test adds what it needs. */
function word(overrides: Partial<Word> = {}): Word {
  return {
    kind: 'word',
    id: 'w_veremija',
    lemma: 'веремія',
    stress: [5],
    partOfSpeech: 'noun',
    gender: 'feminine',
    primaryDefinition: 'Метушня, безлад.',
    extraDefinitions: [],
    examples: [],
    synonyms: [],
    antonyms: [],
    registers: [],
    categoryId: 'household-crafts',
    rarity: 3,
    sources: [{ title: 'Test source' }],
    correctionIds: [],
    outOfGame: false,
    retired: false,
    ...overrides,
  };
}

function correction(id: string, nonStandardForm: string, retired = false): Correction {
  return {
    kind: 'correction',
    id,
    nonStandardForm,
    correctionType: 'russianism',
    standardEquivalents: ['протягом'],
    explanation: 'An explanation.',
    examplePair: { nonStandard: 'People say this.', standard: '**Better say this**.' },
    categoryId: 'everyday',
    sources: [{ title: 'Test source' }],
    literaryUses: [],
    retired,
  };
}

/** A Synonym Row of five plain members, with `members` put first; each test adds what it needs. */
function synonymRow(
  id: string,
  members: readonly { text: string; wordId?: string }[],
  overrides: Partial<SynonymRow> = {},
): SynonymRow {
  return {
    kind: 'synonymRow',
    id,
    dominant: { text: 'безлад', stress: [4] },
    meaning: 'Відсутність порядку.',
    members: [...members, 'гармидер', 'кавардак', 'розгардіяш', 'шарварок']
      .slice(0, 5)
      .map((member) =>
        typeof member === 'string' ? { text: member, stress: [0] } : { stress: [0], ...member },
      ),
    sources: [{ title: 'Test source' }],
    retired: false,
    ...overrides,
  };
}

const build = (
  from: Word,
  corrections: readonly Correction[] = [],
  {
    words = [],
    synonymRows = [],
    synonymRowsOn = true,
  }: {
    words?: readonly Word[];
    synonymRows?: readonly SynonymRow[];
    synonymRowsOn?: boolean;
  } = {},
) =>
  buildWordCard({
    word: from,
    entries: createEntries({
      content: createMemoryContentPort({
        categories: [
          {
            id: 'household-crafts',
            displayName: 'Побут і ремесла',
            description: 'Побут і ремесла.',
            tone: 'loud',
          },
        ],
        words: [from, ...words],
        corrections,
        synonymRows,
      }),
      edition: {
        isFeatureEnabled: (feature) => feature !== 'synonymRows' || synonymRowsOn,
      },
      comparison: createTextComparison({
        languageTraits: { apostrophes: ['ʼ', "'"], sortLocale: 'uk' },
        // Search reads these as one letter; a link between Words must not.
        searchLetters: { ґ: 'г', ё: 'е' },
      }),
      choices: EVERYTHING_IN,
    }),
  });

describe('the Word card', () => {
  it('shows the Lemma with Stress, the part of speech, gender, primary Definition and Category, named by the Language Pack, of a bare Word, and no other section', async () => {
    expect(await build(word())).toEqual({
      kind: 'word',
      wordId: 'w_veremija',
      lemma: 'веремі́я',
      stressedVowels: ['і'],
      partOfSpeech: 'noun',
      gender: 'feminine',
      primaryDefinition: 'Метушня, безлад.',
      example: undefined,
      synonyms: [],
      antonyms: [],
      registers: [],
      region: undefined,
      history: undefined,
      categoryId: 'household-crafts',
      categoryName: 'Побут і ремесла',
      details: undefined,
      linkedCorrections: [],
      synonymRow: undefined,
      sourceNames: ['Test source'],
    });
  });

  it('names each source by its short name, or its title without one, in their order', async () => {
    const card = await build(
      word({
        sources: [
          { title: 'Словник української мови', shortName: 'СУМ-11' },
          { title: 'Грінченко' },
        ],
      }),
    );
    expect(card.sourceNames).toEqual(['СУМ-11', 'Грінченко']);
  });

  it('names no Category the Language Pack does not have', async () => {
    expect((await build(word({ categoryId: 'gone' }))).categoryName).toBeUndefined();
  });

  it('shows the first Example with its author when the source names one', async () => {
    const card = await build(
      word({
        examples: [
          { text: 'На ярмарку зчинилася така веремія.', author: 'Панас Мирний' },
          { text: 'Друга веремія.' },
        ],
      }),
    );

    expect(card.example).toEqual({
      text: 'На ярмарку зчинилася така веремія.',
      author: 'Панас Мирний',
    });
  });

  it('shows the first Example without an author line when the source names none', async () => {
    const card = await build(word({ examples: [{ text: 'Така веремія.' }] }));

    expect(card.example).toEqual({ text: 'Така веремія.' });
    expect(card.example).not.toHaveProperty('author');
  });

  it('shows at most the first 3 Synonyms', async () => {
    const card = await build(
      word({ synonyms: ['колотнеча', 'гармидер', 'катавасія', 'тарарам', 'шарварок'] }),
    );

    expect(card.synonyms.map(({ text }) => text)).toEqual(['колотнеча', 'гармидер', 'катавасія']);
  });

  it('shows every Synonym when there are fewer than 3', async () => {
    const card = await build(word({ synonyms: ['колотнеча'] }));

    expect(card.synonyms).toEqual([{ text: 'колотнеча', wordId: undefined }]);
  });

  it('links a Synonym to the live Word whose Lemma it is, whatever its case, Stress and apostrophe', async () => {
    const card = await build(word({ synonyms: ['Колотне́ча', "сум'яття", 'гармидер'] }), [], {
      words: [
        word({ id: 'w_kolotnecha', lemma: 'колотнеча' }),
        word({ id: 'w_sumjattja', lemma: 'сумʼяття' }),
      ],
    });

    expect(card.synonyms).toEqual([
      { text: 'Колотне́ча', wordId: 'w_kolotnecha' },
      { text: "сум'яття", wordId: 'w_sumjattja' },
      { text: 'гармидер', wordId: undefined },
    ]);
  });

  it('links no Synonym that is only a part of a Lemma, or that differs from it by ґ or ё', async () => {
    const card = await build(word({ synonyms: ['ґрати', 'битися', 'темнё'] }), [], {
      words: [
        word({ id: 'w_hraty', lemma: 'грати' }),
        word({ id: 'w_byty', lemma: 'битися об заклад' }),
        word({ id: 'w_temne', lemma: 'темне' }),
      ],
    });

    expect(card.synonyms.map(({ wordId }) => wordId)).toEqual([undefined, undefined, undefined]);
  });

  it('links no Synonym that two live Words have as their Lemma', async () => {
    const card = await build(word({ synonyms: ['коса'] }), [], {
      words: [word({ id: 'w_kosa1', lemma: 'коса' }), word({ id: 'w_kosa2', lemma: 'коса' })],
    });

    expect(card.synonyms).toEqual([{ text: 'коса', wordId: undefined }]);
  });

  it('never links a Word to itself', async () => {
    const card = await build(word({ synonyms: ['веремія'] }));

    expect(card.synonyms).toEqual([{ text: 'веремія', wordId: undefined }]);
  });

  it('links no Synonym to a Retired Word, which leaves its live homonym the only one', async () => {
    const retired = word({ id: 'w_old', lemma: 'колотнеча', retired: true });
    const from = word({ synonyms: ['колотнеча'] });

    expect((await build(from, [], { words: [retired] })).synonyms).toEqual([
      { text: 'колотнеча', wordId: undefined },
    ]);
    const live = word({ id: 'w_new', lemma: 'колотнеча' });
    expect((await build(from, [], { words: [retired, live] })).synonyms).toEqual([
      { text: 'колотнеча', wordId: 'w_new' },
    ]);
  });

  it('shows every antonym and register key', async () => {
    const card = await build(
      word({
        partOfSpeech: 'adverb',
        gender: undefined,
        antonyms: ['одесну'],
        registers: ['archaic', 'dialectal'],
      }),
    );

    expect(card).toMatchObject({
      partOfSpeech: 'adverb',
      gender: undefined,
      antonyms: ['одесну'],
      registers: ['archaic', 'dialectal'],
    });
  });

  it('marks both Stresses of a Lemma with two valid Stresses', async () => {
    const card = await build(
      word({ lemma: 'завжди', stress: [1, 5], partOfSpeech: 'adverb', gender: undefined }),
    );

    // за́вжди and завжди́, written with U+0301 after each stressed vowel.
    expect(card.lemma).toBe('за\u0301вжди\u0301');
  });

  it('names the stressed vowels, so VoiceOver can say where the Stress falls', async () => {
    expect((await build(word())).stressedVowels).toEqual(['і']);
    expect(
      (
        await build(
          word({ lemma: 'завжди', stress: [1, 5], partOfSpeech: 'adverb', gender: undefined }),
        )
      ).stressedVowels,
    ).toEqual(['а', 'и']);
  });

  describe('linked Corrections', () => {
    it('list each live Correction the Word is the standard form for, in the order the Word links them', async () => {
      const card = await build(word({ correctionIds: ['c_naprotjazi', 'c_vprodovzh'] }), [
        correction('c_vprodovzh', 'в продовж'),
        correction('c_naprotjazi', 'на протязі'),
      ]);

      expect(card.linkedCorrections).toEqual([
        { correctionId: 'c_naprotjazi', nonStandardForm: 'на протязі' },
        { correctionId: 'c_vprodovzh', nonStandardForm: 'в продовж' },
      ]);
    });

    it('leave out a Retired Correction and one the Language Pack lacks', async () => {
      const card = await build(word({ correctionIds: ['c_retired', 'c_missing', 'c_live'] }), [
        correction('c_retired', 'старе', true),
        correction('c_live', 'на протязі'),
      ]);

      expect(card.linkedCorrections).toEqual([
        { correctionId: 'c_live', nonStandardForm: 'на протязі' },
      ]);
    });
  });

  describe('the Synonym Row back-link', () => {
    const member = { text: 'веремія', wordId: 'w_veremija' };

    it('carries the first live row that links the Word as a member, with its dominant linked as members are', async () => {
      const card = await build(word(), [], {
        words: [word({ id: 'w_bezlad', lemma: 'безлад' })],
        synonymRows: [
          synonymRow('r_retired', [member], { retired: true }),
          synonymRow('r_bezlad', [member], {
            dominant: { text: 'безлад', stress: [4], wordId: 'w_bezlad' },
          }),
          synonymRow('r_kolotnecha', [member], { dominant: { text: 'колотнеча', stress: [6] } }),
        ],
      });

      expect(card.synonymRow).toEqual({
        synonymRowId: 'r_bezlad',
        dominant: { text: 'безла́д', stressedVowels: ['а'], wordId: 'w_bezlad' },
      });
    });

    it('leaves the dominant as plain text when its Word is Retired or not in the Language Pack', async () => {
      const card = await build(word(), [], {
        words: [word({ id: 'w_bezlad', lemma: 'безлад', retired: true })],
        synonymRows: [
          synonymRow('r_bezlad', [member], {
            dominant: { text: 'безлад', stress: [4], wordId: 'w_bezlad' },
          }),
        ],
      });

      expect(card.synonymRow).toEqual({
        synonymRowId: 'r_bezlad',
        dominant: { text: 'безла́д', stressedVowels: ['а'], wordId: undefined },
      });
    });

    it('carries nothing for a Word in no row, the dominant of a row or a member as plain text', async () => {
      const card = await build(word(), [], {
        synonymRows: [
          synonymRow('r_dominant', [], {
            dominant: { text: 'веремія', stress: [5], wordId: 'w_veremija' },
          }),
          synonymRow('r_plain', [{ text: 'веремія' }]),
        ],
      });

      expect(card.synonymRow).toBeUndefined();
    });

    it('carries nothing when only a Retired row links the Word', async () => {
      const card = await build(word(), [], {
        synonymRows: [synonymRow('r_retired', [member], { retired: true })],
      });

      expect(card.synonymRow).toBeUndefined();
    });

    it('carries nothing for a Retired Word, which no row links', async () => {
      const card = await build(word({ retired: true }), [], {
        synonymRows: [synonymRow('r_bezlad', [member])],
      });

      expect(card.synonymRow).toBeUndefined();
    });

    it('carries nothing while the Edition turns Synonym Rows off', async () => {
      const card = await build(word(), [], {
        synonymRows: [synonymRow('r_bezlad', [member])],
        synonymRowsOn: false,
      });

      expect(card.synonymRow).toBeUndefined();
    });
  });

  it('carries the history of a Word that has one', async () => {
    const card = await build(word({ history: 'Слово вилучили зі словників 1933 року.' }));

    expect(card.history).toBe('Слово вилучили зі словників 1933 року.');
    expect(card.details).toBeUndefined();
  });

  describe('details', () => {
    it('are left out when the Word has one Example and no etymology or extra Definitions', async () => {
      const card = await build(word({ examples: [{ text: 'Така веремія.' }] }));

      expect(card.details).toBeUndefined();
    });

    it('hold the etymology alone when that is all the Word has beyond the card', async () => {
      const card = await build(word({ etymology: 'Від дієслова *vьrěti.' }));

      expect(card.details).toEqual({
        etymology: 'Від дієслова *vьrěti.',
        extraDefinitions: [],
        examples: [],
      });
    });

    it('hold the extra Definitions alone', async () => {
      const card = await build(word({ extraDefinitions: ['Гамір.', 'Сварка.'] }));

      expect(card.details).toEqual({
        etymology: undefined,
        extraDefinitions: ['Гамір.', 'Сварка.'],
        examples: [],
      });
    });

    it('hold the Examples after the first one', async () => {
      const card = await build(
        word({
          examples: [
            { text: 'Перша веремія.' },
            { text: 'Друга веремія.', author: 'Леся Українка' },
            { text: 'Третя веремія.' },
          ],
        }),
      );

      expect(card.example).toEqual({ text: 'Перша веремія.' });
      expect(card.details).toEqual({
        etymology: undefined,
        extraDefinitions: [],
        examples: [{ text: 'Друга веремія.', author: 'Леся Українка' }, { text: 'Третя веремія.' }],
      });
    });
  });
});
