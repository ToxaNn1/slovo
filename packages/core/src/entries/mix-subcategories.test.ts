import type { Category } from '@slovo/contracts';
import { describe, expect, it } from 'vitest';

import { openComposition, type Composition } from '../index';
import type { Feed } from '../feed/feed';
import { createMemoryContentPort } from '../testing';
import { fakeClock, testEdition, word } from '../test-support';
import { createMemoryUserStatePort, openUserState } from '../user-state/user-state';
import { categoryShare, subcategoryPlace } from './mix';

/** Two Categories of Words; the first has Subcategories (ADR 0239), the second none. */
const people: Category = {
  id: 'people',
  displayName: 'People',
  description: 'People.',
  tone: 'loud',
};
const nature: Category = {
  id: 'nature',
  displayName: 'Nature',
  description: 'Nature.',
  tone: 'loud',
};
const SUBCATEGORIES = {
  people: [
    { id: 'idlers', displayName: 'Idlers' },
    { id: 'talkers', displayName: 'Talkers' },
  ],
};

/** Two Words in each Subcategory of `people`, one Word without a Subcategory, two in `nature`. */
const content = createMemoryContentPort({
  categories: [people, nature],
  words: [
    word('w_idler1', { categoryId: 'people', subcategoryId: 'idlers' }),
    word('w_idler2', { categoryId: 'people', subcategoryId: 'idlers' }),
    word('w_talk1', { categoryId: 'people', subcategoryId: 'talkers' }),
    word('w_talk2', { categoryId: 'people', subcategoryId: 'talkers' }),
    word('w_plain', { categoryId: 'people' }),
    word('w_tree1', { categoryId: 'nature' }),
    word('w_tree2', { categoryId: 'nature' }),
  ],
});

async function run({
  records = new Map<string, string>(),
  switchOn = true,
  defaultCategoryIds = 'all',
}: {
  records?: Map<string, string>;
  switchOn?: boolean;
  defaultCategoryIds?: 'all' | readonly string[];
} = {}): Promise<Composition> {
  return openComposition({
    content,
    edition: testEdition({
      isFeatureEnabled: (feature) =>
        feature === 'categoryScreens' || (feature === 'subcategories' && switchOn),
      subcategories: SUBCATEGORIES,
      userSettingDefaults: { mix: { categoryIds: defaultCategoryIds } },
    }),
    userState: await openUserState({ port: createMemoryUserStatePort(records) }),
    clock: fakeClock().clock,
    random: { next: () => 0.25 },
  });
}

/** Every Entry the Feed offers from where it stands until it repeats or runs out, as a set. */
async function offered(feed: Feed): Promise<ReadonlySet<string>> {
  const ids = feed.cards.flatMap((card) => card.entryId ?? []);
  for (;;) {
    const id = (await feed.next())?.entryId;
    if (id === undefined || ids.includes(id)) return new Set(ids);
    ids.push(id);
  }
}

const mixRecordsOf = (records: Map<string, string>) =>
  Object.fromEntries([...records].filter(([key]) => key.startsWith('mix.')));

describe('the Subcategories in the Mix (ADR 0239)', () => {
  it('takes a Subcategory out: its Words leave the Feed, the Category and its Words without one stay', async () => {
    const records = new Map<string, string>();
    const app = await run({ records });

    expect(await app.mix.setSubcategory('people', 'idlers', false)).toBe(true);

    expect(app.mix.state.categoryIds).toEqual(['people', 'nature']);
    expect(app.mix.state.subcategoriesOut).toEqual({ people: ['idlers'] });
    expect(mixRecordsOf(records)).toEqual({ 'mix.subcategories.people.idlers': 'false' });
    expect(subcategoryPlace(app.mix.state, 'people', 'idlers')).toBe('out');
    expect(subcategoryPlace(app.mix.state, 'people', 'talkers')).toBe('in');
    expect(categoryShare(app.mix.state, 'people')).toBe('part');
    expect(await offered(app.feed)).toEqual(
      new Set(['w_talk1', 'w_talk2', 'w_plain', 'w_tree1', 'w_tree2']),
    );
    // The next app session reads it again.
    expect((await run({ records })).mix.state.subcategoriesOut).toEqual({ people: ['idlers'] });
  });

  it('puts a Subcategory back with no record left', async () => {
    const records = new Map<string, string>();
    const app = await run({ records });
    await app.mix.setSubcategory('people', 'idlers', false);

    expect(await app.mix.setSubcategory('people', 'idlers', true)).toBe(true);

    expect(app.mix.state.subcategoriesOut).toEqual({});
    expect(categoryShare(app.mix.state, 'people')).toBe('all');
    expect(mixRecordsOf(records)).toEqual({});
  });

  it('puts a Category outside the Mix in by one Subcategory, with its others out', async () => {
    const records = new Map<string, string>();
    const app = await run({ records });
    await app.mix.takeOut('people');

    expect(await app.mix.setSubcategory('people', 'talkers', true)).toBe(true);

    expect(app.mix.state.categoryIds).toEqual(['people', 'nature']);
    expect(app.mix.state.subcategoriesOut).toEqual({ people: ['idlers'] });
    expect(mixRecordsOf(records)).toEqual({
      'mix.categories.people': 'true',
      'mix.subcategories.people.idlers': 'false',
    });
    expect(await offered(app.feed)).toEqual(
      new Set(['w_talk1', 'w_talk2', 'w_plain', 'w_tree1', 'w_tree2']),
    );
  });

  it('takes the Category out with its last Subcategory in', async () => {
    const records = new Map<string, string>();
    const app = await run({ records });
    await app.mix.setSubcategory('people', 'idlers', false);

    expect(await app.mix.setSubcategory('people', 'talkers', false)).toBe(true);

    expect(app.mix.state.categoryIds).toEqual(['nature']);
    expect(app.mix.state.subcategoriesOut).toEqual({});
    expect(categoryShare(app.mix.state, 'people')).toBe('none');
    expect(subcategoryPlace(app.mix.state, 'people', 'talkers')).toBe('out');
    expect(mixRecordsOf(records)).toEqual({ 'mix.categories.people': 'false' });
  });

  it('refuses to take out the last Subcategory of the last Category in the Mix', async () => {
    const records = new Map<string, string>();
    const app = await run({ records, defaultCategoryIds: ['people'] });
    await app.mix.setSubcategory('people', 'idlers', false);

    expect(await app.mix.setSubcategory('people', 'talkers', false)).toBe(false);

    expect(app.mix.state.categoryIds).toEqual(['people']);
    expect(app.mix.state.subcategoriesOut).toEqual({ people: ['idlers'] });
  });

  it.each([
    ['in', true],
    ['out', false],
  ])(
    'clears the Subcategories when the Category’s own button takes it all %s',
    async (_, inMix) => {
      const records = new Map<string, string>();
      const app = await run({ records });
      await app.mix.setSubcategory('people', 'idlers', false);

      expect(await app.mix.setCategory('people', inMix)).toBe(true);

      expect(app.mix.state.subcategoriesOut).toEqual({});
      expect(categoryShare(app.mix.state, 'people')).toBe(inMix ? 'all' : 'none');
      expect(mixRecordsOf(records)).toEqual(inMix ? {} : { 'mix.categories.people': 'false' });
    },
  );

  it('refuses a Subcategory the Category does not have', async () => {
    const app = await run();

    expect(await app.mix.setSubcategory('people', 'trees', false)).toBe(false);
    expect(await app.mix.setSubcategory('nature', 'idlers', false)).toBe(false);
    expect(app.mix.state.subcategoriesOut).toEqual({});
  });

  it('keeps the Mix of before while the switch is off: no Subcategory out, every Word of the Category in', async () => {
    const records = new Map([['mix.subcategories.people.idlers', 'false']]);
    const app = await run({ records, switchOn: false });

    expect(app.mix.state.subcategoriesOut).toEqual({});
    expect(await app.mix.setSubcategory('people', 'talkers', false)).toBe(false);
    expect((await offered(app.feed)).has('w_idler1')).toBe(true);
  });

  it('keeps the Subcategories of a Category in one change of the Chosen Mix, shown at once', async () => {
    const records = new Map<string, string>();
    const app = await run({ records });

    const kept = app.chosenMix.chooseSubcategory('people', 'idlers', false);
    expect(app.chosenMix.subcategoryPlace('people', 'idlers')).toBe('out');
    expect(app.chosenMix.categoryShare('people')).toBe('part');
    await kept;

    expect(app.mix.state.subcategoriesOut).toEqual({ people: ['idlers'] });
    expect(app.chosenMix.subcategoryPlace('people', 'idlers')).toBe('out');
  });

  it('puts all of a Category in from a part of it, by its button and by «Усі»', async () => {
    const app = await run();
    await app.mix.setSubcategory('people', 'idlers', false);
    expect(app.mix.screen().allOn).toBe(false);
    await app.mix.putBack('people');
    expect(app.mix.state.subcategoriesOut).toEqual({});

    await app.mix.setSubcategory('people', 'idlers', false);
    await app.mix.turnAllOn();
    expect(app.mix.screen().allOn).toBe(true);
  });

  it('keeps the Subcategories out while another Category or kind changes', async () => {
    const app = await run();
    await app.mix.setSubcategory('people', 'idlers', false);

    await app.mix.takeOut('nature');
    await app.mix.setKind('idiom', false);

    expect(app.mix.state.subcategoriesOut).toEqual({ people: ['idlers'] });
    expect(subcategoryPlace(app.mix.state, 'people', 'talkers')).toBe('last');
  });

  it('reads a Category whole when two devices took out all its Subcategories between them', async () => {
    const records = new Map([
      ['mix.subcategories.people.idlers', 'false'],
      ['mix.subcategories.people.talkers', 'false'],
    ]);
    const app = await run({ records });

    expect(categoryShare(app.mix.state, 'people')).toBe('all');
    expect(await offered(app.feed)).toContain('w_idler1');
  });

  it('keeps a Subcategory chosen right after its Category in that order', async () => {
    const app = await run({ defaultCategoryIds: ['nature'] });

    const category = app.chosenMix.chooseCategories(['people'], true);
    const subcategory = app.chosenMix.chooseSubcategory('people', 'idlers', false);
    expect(app.chosenMix.categoryShare('people')).toBe('part');
    await Promise.all([category, subcategory]);

    expect(app.mix.state.categoryIds).toEqual(['people', 'nature']);
    expect(app.mix.state.subcategoriesOut).toEqual({ people: ['idlers'] });
  });
});
