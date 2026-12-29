import { type Correction, type Idiom, type Word, type Category } from '@slovo/contracts';
import { openComposition, type Composition, type EntryFeedCard } from '@slovo/core';
import { createMemoryContentPort, seedUserState } from '@slovo/core/testing';
import { describe, expect, it } from 'vitest';

import { hideChoice, hideToast } from './hide-choice';
import { correctionIn, wordIn } from './test-support';
import { strings, ukrainian } from '../test-support';

/** The Language Pack's Categories, in its order. */
const first: Category = {
  id: 'nature-weather',
  displayName: 'Природа і погода',
  description: 'Природа і погода.',
  tone: 'loud',
};
const categories: Category[] = [
  first,
  {
    id: 'household-crafts',
    displayName: 'Побут і ремесла',
    description: 'Побут і ремесла.',
    tone: 'loud',
  },
];
/** The Language Pack's Categories of Corrections, a list of their own. */
const everyday: Category = {
  id: 'everyday',
  displayName: 'Щодня',
  description: 'Щодня.',
  tone: 'loud',
};
const correctionCategories: Category[] = [
  everyday,
  { id: 'work', displayName: 'На роботі', description: 'На роботі.', tone: 'loud' },
];

const word: Word = {
  kind: 'word',
  id: 'w_test',
  lemma: 'слово',
  stress: [2],
  partOfSpeech: 'noun',
  primaryDefinition: 'Одиниця мови.',
  extraDefinitions: [],
  examples: [],
  synonyms: [],
  antonyms: [],
  registers: [],
  categoryId: first.id,
  rarity: 3,
  sources: [{ title: 'Test source' }],
  correctionIds: [],
  outOfGame: false,
  retired: false,
};

const correction: Correction = {
  kind: 'correction',
  id: 'c_test',
  nonStandardForm: 'приймати участь',
  correctionType: 'calque',
  standardEquivalents: ['брати участь'],
  explanation: 'Калька.',
  examplePair: { nonStandard: 'Приймати участь.', standard: 'Брати участь.' },
  categoryId: 'everyday',
  sources: [{ title: 'Test source' }],
  literaryUses: [],
  retired: false,
};

const idiom: Idiom = {
  kind: 'idiom',
  id: 'i_test',
  expression: 'бити байдики',
  idiomType: 'idiom',
  primaryDefinition: 'Ледарювати.',
  extraDefinitions: [],
  examples: [],
  sources: [{ title: 'Test source' }],
  outOfGame: false,
  retired: false,
};

async function open(): Promise<Composition> {
  return openComposition({
    content: createMemoryContentPort({
      categories,
      correctionCategories,
      words: [word, wordIn('household-crafts')],
      corrections: [correction, correctionIn('work')],
      idioms: [idiom],
    }),
    edition: ukrainian,
    userState: await seedUserState(),
    clock: { now: () => new Date('2026-10-13T09:00:00Z'), timeZone: () => 'Europe/Kyiv' },
    random: { next: () => 0.25 },
  });
}

async function cardOf(app: Composition, entryId: string): Promise<EntryFeedCard> {
  const card = await app.entryCard(entryId);
  if (card === undefined || card.kind === 'synonymRow' || card.kind === 'tip')
    throw new Error(`No card of a Word, a Correction or an Idiom for ${entryId}`);
  return card;
}

const choiceOn = (app: Composition, card: EntryFeedCard) =>
  hideChoice({ card, mix: app.mix, strings });

describe('the hide choice', () => {
  it('offers a Word card’s Entry and its Category, named, with the Category’s toast', async () => {
    const app = await open();

    const choice = choiceOn(app, await cardOf(app, word.id));

    expect(choice).toEqual([
      {
        kind: 'entry',
        target: { kind: 'entry', entryId: word.id },
        label: 'Не показувати цей запис',
      },
      {
        kind: 'category',
        target: { kind: 'category', categoryId: first.id },
        label: `Не показувати категорію «${first.displayName}»`,
        toast: `Категорію «${first.displayName}» приховано`,
      },
    ]);
  });

  it('offers a Correction card’s Entry, its Category of Corrections and Corrections as a whole, with their toasts', async () => {
    const app = await open();

    const choice = choiceOn(app, await cardOf(app, correction.id));

    expect(choice).toEqual([
      {
        kind: 'entry',
        target: { kind: 'entry', entryId: correction.id },
        label: 'Не показувати цей запис',
      },
      {
        kind: 'category',
        target: { kind: 'category', categoryId: everyday.id, of: 'correction' },
        label: `Не показувати категорію «${everyday.displayName}»`,
        toast: `Категорію «${everyday.displayName}» приховано`,
      },
      {
        kind: 'whole-kind',
        target: { kind: 'whole-kind', entryKind: 'correction' },
        label: 'Не показувати Виправлення',
        toast: 'Виправлення приховано',
      },
    ]);
  });

  it('offers the last Category of Corrections in the Mix disabled, saying why', async () => {
    const app = await open();
    await app.mix.takeOut('work', 'correction');

    const choice = choiceOn(app, await cardOf(app, correction.id));

    expect(choice.map(({ kind }) => kind)).toEqual(['entry', 'last-category', 'whole-kind']);
    expect(choice[1]).toMatchObject({
      label: `Не показувати категорію «${everyday.displayName}»`,
      disabledHint: strings.mix.corrections.lastCategoryHint,
    });
  });

  it('offers an Idiom card’s Entry and Idioms as a whole, with their toast', async () => {
    const app = await open();

    const choice = choiceOn(app, await cardOf(app, idiom.id));

    expect(choice).toEqual([
      {
        kind: 'entry',
        target: { kind: 'entry', entryId: idiom.id },
        label: 'Не показувати цей запис',
      },
      {
        kind: 'whole-kind',
        target: { kind: 'whole-kind', entryKind: 'idiom' },
        label: 'Не показувати Фразеологізми',
        toast: 'Фразеологізми приховано',
      },
    ]);
  });
});

describe('the toast of a hide', () => {
  const toastAfter = async (app: Composition, entryId: string, index: number) => {
    const option = choiceOn(app, await cardOf(app, entryId))[index];
    if (option === undefined || option.kind === 'last-category')
      throw new Error(`No option to choose at ${String(index)}`);
    const result = await app.hide(option.target);
    if (result === undefined) throw new Error('Nothing was hidden');
    return hideToast({ option, changed: result.changed, strings: strings.hiding });
  };

  it('names the hidden Entry by its title', async () => {
    const app = await open();

    expect(await toastAfter(app, word.id, 0)).toBe('«сло\u0301во» приховано');
  });

  it('is the Category’s toast for a hidden Category', async () => {
    const app = await open();

    expect(await toastAfter(app, word.id, 1)).toBe(`Категорію «${first.displayName}» приховано`);
  });

  it('is the Category’s toast for a hidden Category of Corrections, which is out of the Mix then', async () => {
    const app = await open();

    expect(await toastAfter(app, correction.id, 1)).toBe(
      `Категорію «${everyday.displayName}» приховано`,
    );
    expect(app.mix.state.correctionCategories.categoryIds).toEqual(['work']);
    expect(app.mix.state.categoryIds).toHaveLength(categories.length);
  });

  it('is the Corrections toast for hidden Corrections', async () => {
    const app = await open();

    expect(await toastAfter(app, correction.id, 2)).toBe('Виправлення приховано');
  });

  it('is the Idioms toast for hidden Idioms, which are out of the Mix then', async () => {
    const app = await open();

    expect(await toastAfter(app, idiom.id, 1)).toBe('Фразеологізми приховано');
    expect(app.mix.state.kinds.idiom).toBe(false);
  });
});
