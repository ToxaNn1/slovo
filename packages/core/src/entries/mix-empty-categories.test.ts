import type { Category } from '@slovo/contracts';
import { describe, expect, it } from 'vitest';

import { openComposition, type Composition } from '../index';
import { createMemoryContentPort } from '../testing';
import { correction, fakeClock, testEdition, word } from '../test-support';
import { createMemoryUserStatePort, openUserState } from '../user-state/user-state';
import { categoryPlace, categoryShare, subcategoryPlace } from './mix';

const category = (id: string): Category => ({
  id,
  displayName: id,
  description: `${id}.`,
  tone: 'loud',
});

/** Every Word of `misc` is Retired, and so is every one of the Subcategory `loners` of `people`. */
const content = createMemoryContentPort({
  categories: [category('people'), category('nature'), category('misc')],
  words: [
    word('w_idler', { categoryId: 'people', subcategoryId: 'idlers' }),
    word('w_talker', { categoryId: 'people', subcategoryId: 'talkers' }),
    word('w_loner', { categoryId: 'people', subcategoryId: 'loners', retired: true }),
    word('w_tree', { categoryId: 'nature' }),
    word('w_misc', { categoryId: 'misc', retired: true }),
  ],
  correctionCategories: [category('work'), category('shop')],
  corrections: [
    correction('c_work', { categoryId: 'work' }),
    correction('c_shop', { categoryId: 'shop', retired: true }),
  ],
});

async function run(records = new Map<string, string>()): Promise<Composition> {
  return openComposition({
    content,
    edition: testEdition({
      isFeatureEnabled: (feature) =>
        ['categoryScreens', 'subcategories', 'corrections'].includes(feature),
      subcategories: {
        people: ['idlers', 'talkers', 'loners'].map((id) => ({ id, displayName: id })),
      },
    }),
    userState: await openUserState({ port: createMemoryUserStatePort(records) }),
    clock: fakeClock().clock,
    random: { next: () => 0.25 },
  });
}

const idsOf = (categories: readonly { readonly id: string }[]) => categories.map(({ id }) => id);

/** The Words the Feed offers until it repeats or runs out. */
async function offeredWords({ feed }: Composition): Promise<readonly string[]> {
  const ids = feed.cards.flatMap((card) => card.entryId ?? []);
  for (;;) {
    const id = (await feed.next())?.entryId;
    if (id === undefined || ids.includes(id)) break;
    ids.push(id);
  }
  return ids.filter((id) => id.startsWith('w_')).toSorted();
}

describe('a Category with no live Entry', () => {
  it('is not offered or counted by the Mix, of the Words or of the Corrections', async () => {
    const { mix } = await run();

    expect(idsOf(mix.state.allCategories)).toEqual(['people', 'nature']);
    expect(mix.screen().categories.map((chip) => chip.category.id)).toEqual(['people', 'nature']);
    expect(mix.screen().allOn).toBe(true);
    expect(idsOf(mix.state.correctionCategories.allCategories)).toEqual(['work']);
    expect(categoryPlace(mix.state, 'word', 'misc')).toBeUndefined();
  });

  it('is not on the Dashboard', async () => {
    const { dashboard } = await run();
    const block = dashboard.blocks.find(({ kind }) => kind === 'categories');
    expect(block?.kind === 'categories' && idsOf(block.categories)).toEqual(['people', 'nature']);
  });

  it('never leaves a reader who chose it alone without Words, and its record stays', async () => {
    const records = new Map([
      ['mix.categories.people', 'false'],
      ['mix.categories.nature', 'false'],
    ]);
    const app = await run(records);

    expect(app.mix.state.categoryIds).toEqual(['people', 'nature']);
    expect(await offeredWords(app)).toEqual(['w_idler', 'w_talker', 'w_tree']);
    expect(records.get('mix.categories.people')).toBe('false');
  });

  it('is no Category to keep in: the last one with Words can’t be taken out', async () => {
    const { mix } = await run();
    expect(await mix.takeOut('people')).toBe(true);

    expect(mix.state.lastCategoryId).toBe('nature');
    expect(await mix.takeOut('nature')).toBe(false);
  });

  it('is not listed among what is hidden', async () => {
    const { mix } = await run(new Map([['mix.categories.misc', 'false']]));
    expect(mix.outOfMix().categories).toEqual([]);
  });

  it('still names itself on the card of a Retired Word the reader kept', async () => {
    const card = await (await run()).entryCard('w_misc');
    expect(card?.kind === 'word' && card.model.categoryName).toBe('misc');
  });
});

describe('a Subcategory with no live Word', () => {
  it('does not hold its Category in once every Subcategory with Words is out', async () => {
    const { mix } = await run();
    expect(await mix.setSubcategory('people', 'idlers', false)).toBe(true);
    expect(await mix.setSubcategory('people', 'talkers', false)).toBe(true);

    expect(mix.state.categoryIds).toEqual(['nature']);
    expect(await mix.setSubcategory('people', 'loners', true)).toBe(false);
  });

  it('is not the one left in: the last one with Words can’t be taken out', async () => {
    const { mix } = await run();
    await mix.takeOut('nature');
    await mix.setSubcategory('people', 'idlers', false);

    expect(subcategoryPlace(mix.state, 'people', 'talkers')).toBe('last');
  });

  it('chosen alone before, leaves the whole Category in rather than no Words', async () => {
    const app = await run(
      new Map([
        ['mix.categories.nature', 'false'],
        ['mix.subcategories.people.idlers', 'false'],
        ['mix.subcategories.people.talkers', 'false'],
      ]),
    );

    expect(categoryShare(app.mix.state, 'people')).toBe('all');
    expect(await offeredWords(app)).toEqual(expect.arrayContaining(['w_idler', 'w_talker']));
  });
});
