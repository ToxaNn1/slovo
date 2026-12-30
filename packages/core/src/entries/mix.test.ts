import { describe, expect, it } from 'vitest';

import {
  kindsShown,
  mixGroupToggle,
  openComposition,
  type Clock,
  type Composition,
  type ContentReadPort,
  type FeedCard,
  type UserStatePort,
} from '../index';
import { categoriesTakenOut } from './mix';
import type { Feed } from '../feed/feed';
import { SEEN_DWELL_MS } from '../feed/feed';
import { createMemoryContentPort } from '../testing';
import { RARITIES, type Category } from '@slovo/contracts';
import { correction, fakeClock, idiom, testEdition, word } from '../test-support';
import { createMemoryUserStatePort, openUserState } from '../user-state/user-state';

/** The Language Pack's Categories, in its order. */
const nature: Category = {
  id: 'nature',
  displayName: 'Nature',
  description: 'Nature.',
  tone: 'loud',
};
const speech: Category = {
  id: 'speech',
  displayName: 'Speech',
  description: 'Speech.',
  tone: 'loud',
};
const crafts: Category = {
  id: 'crafts',
  displayName: 'Crafts',
  description: 'Crafts.',
  tone: 'loud',
};
const categories = [nature, speech, crafts];

/**
 * A small pack: three live Words in each Category, and two live Corrections.
 * The Words' rarity runs 1 to 5 through the pack and starts again.
 */
const wordIdsOf = (category: Category) =>
  [0, 1, 2].map((index) => `w_${category.id}${String(index)}`);
/** The Language Pack's Categories of Corrections, in its order. */
const work: Category = {
  id: 'work',
  displayName: 'At work',
  description: 'At work.',
  tone: 'loud',
};
const shop: Category = {
  id: 'shop',
  displayName: 'In the shop',
  description: 'In the shop.',
  tone: 'loud',
};
const correctionCategories = [work, shop];
/** The live Corrections: the first at work, the second in the shop. */
const correctionIds = ['c_one', 'c_two'];
const correctionCategoryOf = new Map([
  ['c_one', work.id],
  ['c_two', shop.id],
]);
const idiomIds = ['i_one', 'i_two'];
const rarityOf = new Map(
  categories
    .flatMap(wordIdsOf)
    .map((id, index) => [id, RARITIES[index % RARITIES.length] ?? 1] as const),
);
const content = createMemoryContentPort({
  categories,
  words: categories.flatMap((category) =>
    wordIdsOf(category).map((id) =>
      word(id, { categoryId: category.id, rarity: rarityOf.get(id) ?? 1 }),
    ),
  ),
  correctionCategories,
  corrections: correctionIds.map((id) =>
    correction(id, { categoryId: correctionCategoryOf.get(id) ?? work.id }),
  ),
  idioms: idiomIds.map((id) => idiom(id)),
});

const MINUTE = 60_000;

/** The Core composition of one app run over the records, so the user state survives between runs. */
async function run({
  records = new Map<string, string>(),
  pack = content,
  port = createMemoryUserStatePort(records),
  clock = fakeClock().clock,
  defaultCategoryIds = categories.map(({ id }) => id),
  defaultCorrectionCategoryIds = 'all',
  correctionsSwitch = true,
  idiomsSwitch = true,
  rarityCeilingSwitch = true,
}: {
  records?: Map<string, string>;
  port?: UserStatePort;
  pack?: ContentReadPort;
  clock?: Clock;
  /** The Categories of the Edition's default Mix: every one of the pack, or these. */
  defaultCategoryIds?: 'all' | readonly string[];
  /** The Categories of Corrections of the Edition's default Mix: every one of the pack, or these. */
  defaultCorrectionCategoryIds?: 'all' | readonly string[];
  correctionsSwitch?: boolean;
  idiomsSwitch?: boolean;
  rarityCeilingSwitch?: boolean;
} = {}): Promise<Composition> {
  return openComposition({
    content: pack,
    edition: testEdition({
      isFeatureEnabled: (feature) =>
        (feature === 'corrections' && correctionsSwitch) ||
        (feature === 'idioms' && idiomsSwitch) ||
        (feature === 'rarityCeiling' && rarityCeilingSwitch),
      userSettingDefaults: {
        mix: {
          categoryIds: defaultCategoryIds,
          correctionCategoryIds: defaultCorrectionCategoryIds,
        },
      },
    }),
    userState: await openUserState({ port }),
    clock,
    random: { next: () => 0.25 },
  });
}

/** The ids of the Entries the cards show, in order. */
const entryIdsOf = (cards: readonly FeedCard[]) => cards.flatMap((card) => card.entryId ?? []);

/**
 * The ids of every Entry the Feed offers from where it stands, after the
 * cards so far, until it repeats, reaches the end of the Cycle or runs out.
 */
async function walk(feed: Feed): Promise<string[]> {
  // From the card the Feed opens on: a reopened Feed holds the cards before it, of an earlier Cycle too.
  const ids = entryIdsOf(feed.cards.slice(feed.startPosition));
  for (;;) {
    const id = (await feed.next())?.entryId;
    if (id === undefined || ids.includes(id)) return ids;
    ids.push(id);
  }
}

/** The ids the Feed offers past the cards it holds already. */
async function offeredNext(feed: Feed): Promise<string[]> {
  const held = entryIdsOf(feed.cards).length;
  return (await walk(feed)).slice(held);
}

/**
 * Reads every card of the current Cycle to its end, each long enough to be
 * Seen, and swipes on to the first card of the next Cycle. Returns the ids
 * of the Entries read.
 */
async function readToTheNextCycle(feed: Feed, time: ReturnType<typeof fakeClock>) {
  const read: string[] = [];
  for (let position = feed.startPosition; ; position += 1) {
    await feed.show(position);
    const card = feed.cards[position];
    if (card?.kind === 'end-of-cycle') {
      await feed.show(position + 1);
      return read;
    }
    read.push(card?.entryId ?? '');
    time.advance(SEEN_DWELL_MS);
  }
}

/** The Mix records the user state keeps, by key. */
const mixRecordsOf = (records: Map<string, string>) =>
  Object.fromEntries([...records].filter(([key]) => key.startsWith('mix.')));

const isWordOf = (category: Category) => (id: string) => wordIdsOf(category).includes(id);
const isCorrection = (id: string) => id.startsWith('c_');
/** Whether the id is a Word above the Rarity Range. */
const isWordAbove = (ceiling: number) => (id: string) => (rarityOf.get(id) ?? ceiling) > ceiling;

describe('the Mix', () => {
  it('keeps how often the Quick Question comes across app sessions, every 10th card until chosen', async () => {
    const records = new Map<string, string>();
    const app = await run({ records });
    const before = app.feed.cards;

    await app.mix.setQuickQuestionEvery(6);

    expect(app.mix.state.quickQuestionEvery).toBe(6);
    expect(app.feed.cards).toBe(before);
    expect((await run({ records })).mix.state.quickQuestionEvery).toBe(6);
    await app.mix.setQuickQuestionEvery('off');
    expect((await run({ records })).mix.state.quickQuestionEvery).toBe('off');
  });

  it('starts as the Edition default: every Category and every kind as a whole in, no Hidden Category', async () => {
    const app = await run();

    expect(app.mix.state).toEqual({
      subcategoriesOut: {},
      lastSubcategoryId: undefined,
      allCategories: categories,
      categoryIds: ['nature', 'speech', 'crafts'],
      correctionCategories: {
        allCategories: correctionCategories,
        categoryIds: ['work', 'shop'],
        hiddenCategories: [],
        lastCategoryId: undefined,
      },
      kinds: { correction: true, idiom: true, synonymRow: true, tip: true },
      kindWeights: { correction: 'normal', idiom: 'normal', synonymRow: 'normal', tip: 'normal' },
      hiddenCategories: [],
      lastCategoryId: undefined,
      quickQuestionEvery: 10,
    });
  });

  it('takes a Category out and puts it back, one `mix.categories.` record per Category', async () => {
    const records = new Map<string, string>();
    const app = await run({ records });

    expect(await app.mix.takeOut('speech')).toBe(true);

    expect(app.mix.state.categoryIds).toEqual(['nature', 'crafts']);
    expect(app.mix.state.hiddenCategories).toEqual([speech]);
    expect(mixRecordsOf(records)).toEqual({ 'mix.categories.speech': 'false' });

    await app.mix.putBack('speech');

    expect(app.mix.state.categoryIds).toEqual(['nature', 'speech', 'crafts']);
    expect(app.mix.state.hiddenCategories).toEqual([]);
    expect(mixRecordsOf(records)).toEqual({ 'mix.categories.speech': 'true' });
  });

  it('lists the Hidden Categories in the Language Pack order, whatever the order they were taken out in', async () => {
    const app = await run();

    await app.mix.takeOut('crafts');
    await app.mix.takeOut('nature');

    expect(app.mix.state.hiddenCategories).toEqual([nature, crafts]);
    expect(app.mix.state.categoryIds).toEqual(['speech']);
  });

  it('refuses to take out the last Category, and names it', async () => {
    const records = new Map<string, string>();
    const app = await run({ records });
    await app.mix.takeOut('nature');
    expect(app.mix.state.lastCategoryId).toBeUndefined();
    await app.mix.takeOut('crafts');
    const state = app.mix.state;

    expect(state.lastCategoryId).toBe('speech');
    expect(await app.mix.takeOut('speech')).toBe(false);

    expect(app.mix.state).toBe(state);
    expect(state.categoryIds).toEqual(['speech']);
    expect(records.has('mix.categories.speech')).toBe(false);
  });

  it('takes a group of Categories out in one change, telling the subscribers once, and puts it back', async () => {
    const records = new Map<string, string>();
    const app = await run({ records });
    let told = 0;
    app.mix.subscribe(() => {
      told += 1;
    });

    await app.mix.setCategories(['speech', 'crafts', 'unknown'], false);

    expect(app.mix.state.categoryIds).toEqual(['nature']);
    expect(told).toBe(1);
    expect(mixRecordsOf(records)).toEqual({
      'mix.categories.speech': 'false',
      'mix.categories.crafts': 'false',
    });

    await app.mix.setCategories(['speech', 'crafts'], true);

    expect(app.mix.state.categoryIds).toEqual(['nature', 'speech', 'crafts']);
    expect(told).toBe(2);
  });

  it('tells which Categories a group taken out loses: those in the Mix, all but the last when none would be left', () => {
    expect(
      categoriesTakenOut(['speech', 'crafts', 'nature'], ['speech', 'crafts', 'food']),
    ).toEqual(['speech', 'crafts']);
    expect(categoriesTakenOut(['speech', 'crafts'], ['speech', 'crafts'])).toEqual(['speech']);
    expect(categoriesTakenOut(['speech'], ['speech'])).toEqual([]);
  });

  it('keeps the last Category in when the group names a Category twice', () => {
    expect(categoriesTakenOut(['speech'], ['speech', 'speech'])).toEqual([]);
    expect(categoriesTakenOut(['speech', 'crafts'], ['speech', 'crafts', 'speech'])).toEqual([
      'speech',
    ]);
  });

  it('keeps the group’s last Category in when taking the group out would leave none', async () => {
    const app = await run();
    await app.mix.takeOut('nature');

    await app.mix.setCategories(['speech', 'crafts'], false);

    expect(app.mix.state.categoryIds).toEqual(['crafts']);
    expect(app.mix.state.lastCategoryId).toBe('crafts');
  });

  it('tells what a group’s toggle shows and does on the chips the Chosen Mix draws', async () => {
    const app = await run();
    const toggle = (ids: readonly string[]) => mixGroupToggle(app.chosenMix.screen.categories, ids);

    expect(toggle(['speech', 'crafts'])).toEqual({
      selected: 2,
      total: 2,
      tap: { inMix: false, categoryIds: ['speech', 'crafts'], keepsLast: false },
    });

    await app.chosenMix.chooseCategories(['speech'], false);

    // A Category the pack doesn't have is no part of the group.
    expect(toggle(['speech', 'crafts', 'unknown'])).toEqual({
      selected: 1,
      total: 2,
      tap: { inMix: true, categoryIds: ['speech', 'crafts'] },
    });
  });

  it('keeps the last Category in the outcome of a group’s toggle, and the Mix keeps what it says', async () => {
    const app = await run();
    await app.mix.takeOut('nature');
    const toggle = (ids: readonly string[]) => mixGroupToggle(app.chosenMix.screen.categories, ids);

    const { tap } = toggle(['speech', 'crafts']);
    expect(tap).toEqual({ inMix: false, categoryIds: ['speech'], keepsLast: true });

    await app.chosenMix.chooseCategories(tap.categoryIds, tap.inMix);

    expect(app.mix.state.categoryIds).toEqual(['crafts']);
    expect(toggle(['crafts'])).toEqual({
      selected: 1,
      total: 1,
      tap: { inMix: false, categoryIds: [], keepsLast: true },
    });
    expect(toggle(['crafts', 'crafts']).tap).toEqual({
      inMix: false,
      categoryIds: [],
      keepsLast: true,
    });
  });

  it('applies the Edition default to every Category the user never touched', async () => {
    const records = new Map<string, string>();
    const app = await run({ records, defaultCategoryIds: ['speech'] });

    expect(app.mix.state.categoryIds).toEqual(['speech']);
    expect(app.mix.state.hiddenCategories).toEqual([nature, crafts]);
    expect(app.mix.state.lastCategoryId).toBe('speech');
    expect(new Set(await walk(app.feed))).toEqual(
      new Set([...wordIdsOf(speech), ...correctionIds, ...idiomIds]),
    );

    await app.mix.putBack('crafts');
    // A later default, such as one that comes with a Category added by a content update.
    const updated = await run({ records, defaultCategoryIds: ['nature', 'speech'] });

    expect(updated.mix.state.categoryIds).toEqual(['nature', 'speech', 'crafts']);
    const later = await run({ records, defaultCategoryIds: [] });
    expect(later.mix.state.categoryIds).toEqual(['crafts']);
  });

  it('keeps the default Categories in when the records and a later default would leave none', async () => {
    const records = new Map<string, string>();
    const first = await run({ records });
    await first.mix.takeOut('nature');
    await first.mix.takeOut('speech');
    await first.mix.putBack('nature');
    await first.mix.takeOut('crafts');
    // A later default without the one Category the user kept in, by the default before.
    records.delete('mix.categories.nature');
    const app = await run({ records, defaultCategoryIds: ['speech'] });

    expect(app.mix.state.categoryIds).toEqual(['speech']);
    expect(app.mix.state.lastCategoryId).toBe('speech');
    expect(new Set(await walk(app.feed))).toEqual(
      new Set([...wordIdsOf(speech), ...correctionIds, ...idiomIds]),
    );

    await app.mix.putBack('crafts');

    expect(app.mix.state.categoryIds).toEqual(['speech', 'crafts']);
    const reopened = await run({ records, defaultCategoryIds: ['speech'] });
    expect(reopened.mix.state).toEqual(app.mix.state);
  });

  it('reads a Mix with no Category in it, as a merge of two devices can leave, as the Edition default of every Category, and writes nothing for it', async () => {
    // Each device took out a different last Category.
    const records = new Map(
      categories.map(({ id }) => [`mix.categories.${id}`, JSON.stringify(false)]),
    );
    const mixRecords = mixRecordsOf(records);

    const app = await run({ records, defaultCategoryIds: 'all' });

    expect(app.mix.state.categoryIds).toEqual(['nature', 'speech', 'crafts']);
    expect(app.mix.state.hiddenCategories).toEqual([]);
    expect(new Set(await walk(app.feed))).toEqual(
      new Set([...categories.flatMap(wordIdsOf), ...correctionIds, ...idiomIds]),
    );
    expect(mixRecordsOf(records)).toEqual(mixRecords);
  });

  describe('over a Language Pack with a new Category', () => {
    const military: Category = {
      id: 'military',
      displayName: 'Military',
      description: 'Military.',
      tone: 'loud',
    };
    const updated = createMemoryContentPort({
      categories: [...categories, military],
      words: [...categories, military].flatMap((category) =>
        wordIdsOf(category).map((id) => word(id, { categoryId: category.id })),
      ),
      corrections: correctionIds.map((id) => correction(id)),
    });

    it('takes it into a Mix that follows an «all» default, with its name and its Words eligible', async () => {
      const records = new Map<string, string>();
      await (await run({ records, defaultCategoryIds: 'all' })).mix.takeOut('speech');

      const app = await run({ records, pack: updated, defaultCategoryIds: 'all' });

      expect(app.mix.state.allCategories).toEqual([...categories, military]);
      // A Category the user never touched follows the Edition's default.
      expect(app.mix.state.categoryIds).toEqual(['nature', 'crafts', 'military']);
      expect(app.mix.state.hiddenCategories).toEqual([speech]);
      const offered = await walk(app.feed);
      expect(offered.filter(isWordOf(military))).not.toEqual([]);
      expect(offered.filter(isWordOf(speech))).toEqual([]);
      const card = await app.entryCard(wordIdsOf(military)[0] ?? '');
      expect(card?.kind === 'word' ? card.model.categoryName : undefined).toBe('Military');
    });

    it('keeps it out of a Mix whose default lists the Categories, as a Hidden Category', async () => {
      const records = new Map<string, string>();
      const listed = categories.map(({ id }) => id);
      await (await run({ records, defaultCategoryIds: listed })).mix.takeOut('speech');

      const app = await run({ records, pack: updated, defaultCategoryIds: listed });

      expect(app.mix.state.categoryIds).toEqual(['nature', 'crafts']);
      expect(app.mix.state.hiddenCategories).toEqual([speech, military]);
      expect((await walk(app.feed)).filter(isWordOf(military))).toEqual([]);

      await app.mix.putBack('military');

      expect((await walk(app.feed)).filter(isWordOf(military))).not.toEqual([]);
    });
  });

  it('keeps every Category in when the Language Pack has none of the default ones', async () => {
    const app = await run({ defaultCategoryIds: ['gone'] });

    expect(app.mix.state.categoryIds).toEqual(['nature', 'speech', 'crafts']);
    expect(app.mix.state.hiddenCategories).toEqual([]);
  });

  it('turns every Category on at once, leaving the kinds as a whole as they are', async () => {
    const records = new Map<string, string>();
    const app = await run({ records, defaultCategoryIds: ['speech'] });
    await app.mix.setKind('correction', false);

    await app.mix.turnAllOn();

    expect(app.mix.state.categoryIds).toEqual(['nature', 'speech', 'crafts']);
    expect(app.mix.state.kinds.correction).toBe(false);
    expect(mixRecordsOf(records)).toEqual({
      'mix.categories.nature': 'true',
      'mix.categories.crafts': 'true',
      'mix.corrections': 'false',
    });
  });

  it.each([
    ['correction', 'mix.corrections'],
    ['idiom', 'mix.idioms'],
    ['synonymRow', 'mix.synonymRows'],
    ['tip', 'mix.tips'],
  ] as const)(
    'takes the kind %s as a whole out of the Mix and back with its `%s` record, leaving the rest of the Mix as it is',
    async (kind, record) => {
      const records = new Map<string, string>();
      const app = await run({ records });
      const expected = { ...app.mix.state.kinds, [kind]: false };

      await app.mix.setKind(kind, false);

      expect(app.mix.state.kinds).toEqual(expected);
      expect(mixRecordsOf(records)).toEqual({ [record]: 'false' });

      await app.mix.setKind(kind, true);

      expect(app.mix.state.kinds[kind]).toBe(true);
      expect(records.get(record)).toBe('true');
    },
  );

  it('skips a Category the Language Pack does not have', async () => {
    const records = new Map<string, string>();
    records.set('mix.categories.military', JSON.stringify(true));
    const app = await run({ records });

    expect(await app.mix.takeOut('history')).toBe(false);
    await app.mix.putBack('poetry');

    expect(app.mix.state.categoryIds).toEqual(['nature', 'speech', 'crafts']);
    expect(mixRecordsOf(records)).toEqual({ 'mix.categories.military': 'true' });
  });

  it('survives reopening', async () => {
    const records = new Map<string, string>();
    const first = await run({ records });
    await first.mix.takeOut('nature');
    await first.mix.setKind('correction', false);
    await first.mix.setKind('idiom', false);

    const app = await run({ records });

    expect(app.mix.state).toEqual(first.mix.state);
    expect(app.mix.state).toMatchObject({
      categoryIds: ['speech', 'crafts'],
      kinds: { correction: false, idiom: false },
    });
  });

  it('changes nothing in memory when keeping the change fails', async () => {
    const records = new Map<string, string>();
    const port = createMemoryUserStatePort(records);
    let failing = false;
    const app = await run({
      port: {
        ...port,
        write: (changes) =>
          failing ? Promise.reject(new Error('The disk is full')) : port.write(changes),
      },
    });
    await app.mix.takeOut('nature');
    const state = app.mix.state;
    failing = true;

    await expect(app.mix.takeOut('speech')).rejects.toThrow('The disk is full');
    await expect(app.mix.putBack('nature')).rejects.toThrow('The disk is full');
    await expect(app.mix.turnAllOn()).rejects.toThrow('The disk is full');
    await expect(app.mix.setKind('correction', false)).rejects.toThrow('The disk is full');

    expect(app.mix.state).toBe(state);
    const offered = await offeredNext(app.feed);
    expect(offered.filter(isWordOf(nature))).toEqual([]);
    expect(offered.filter(isWordOf(speech))).not.toEqual([]);
    expect(offered.filter(isCorrection)).not.toEqual([]);
  });

  describe('the snapshot', () => {
    it('is a new object after each change, telling the subscribers, and the same one otherwise', async () => {
      const app = await run();
      let told = 0;
      app.mix.subscribe(() => {
        told += 1;
      });
      const all = app.mix.state;

      await app.mix.putBack('speech');
      await app.mix.turnAllOn();
      await app.mix.setKind('correction', true);
      expect(app.mix.state).toBe(all);
      expect(told).toBe(0);

      await app.mix.takeOut('speech');
      const out = app.mix.state;
      expect(out).not.toBe(all);
      await app.mix.takeOut('speech');
      expect(app.mix.state).toBe(out);
      expect(told).toBe(1);

      await app.mix.setKind('correction', false);
      expect(app.mix.state).not.toBe(out);
      expect(told).toBe(2);
    });

    it('stops telling a subscriber that unsubscribed', async () => {
      const app = await run();
      let told = 0;
      const stop = app.mix.subscribe(() => {
        told += 1;
      });

      stop();
      await app.mix.takeOut('speech');

      expect(told).toBe(0);
    });
  });
});

describe('eligibility over the Mix', () => {
  it('Corrections out of the Mix means no Correction cards, in this Cycle, the next one and after reopening', async () => {
    const records = new Map<string, string>();
    const time = fakeClock();
    const app = await run({ records, clock: time.clock });

    await app.mix.setKind('correction', false);

    expect((await offeredNext(app.feed)).filter(isCorrection)).toEqual([]);
    expect((await readToTheNextCycle(app.feed, time)).slice(2).filter(isCorrection)).toEqual([]);
    expect((await walk(app.feed)).filter(isCorrection)).toEqual([]);
    const reopened = await run({ records, clock: time.clock });
    expect((await walk(reopened.feed)).filter(isCorrection)).toEqual([]);
  });

  it('holds no Correction while the Edition turns Corrections off, even with Corrections in the Mix', async () => {
    const app = await run({ correctionsSwitch: false });

    expect(app.mix.state.kinds.correction).toBe(true);
    expect((await walk(app.feed)).filter(isCorrection)).toEqual([]);
  });

  it('a Hidden Category is exactly a Category out of the Mix: none of its Words is offered until it is put back', async () => {
    const records = new Map<string, string>();
    const time = fakeClock();
    const app = await run({ records, clock: time.clock });
    const twin = await walk((await run()).feed);
    // A Category none of whose Words the Feed holds yet.
    const held = entryIdsOf(app.feed.cards);
    const hidden =
      categories.find((category) => !held.some(isWordOf(category))) ?? categories[0] ?? nature;

    await app.mix.takeOut(hidden.id);

    expect(app.mix.state.hiddenCategories).toEqual([hidden]);
    // The Words keep the twin's order; the Idiom's turn, counted in cards, may land elsewhere.
    const offered = await walk(app.feed);
    expect(new Set(offered)).toEqual(new Set(twin.filter((id) => !isWordOf(hidden)(id))));
    expect(offered.filter((id) => id.startsWith('w_'))).toEqual(
      twin.filter((id) => id.startsWith('w_') && !isWordOf(hidden)(id)),
    );
    expect((await readToTheNextCycle(app.feed, time)).filter(isWordOf(hidden))).toEqual([]);
    const reopened = await run({ records, clock: time.clock });
    expect((await walk(reopened.feed)).filter(isWordOf(hidden))).toEqual([]);

    await reopened.mix.putBack(hidden.id);

    expect(reopened.mix.state.hiddenCategories).toEqual([]);
    expect((await walk(reopened.feed)).filter(isWordOf(hidden))).not.toEqual([]);
  });

  it('a Mix change keeps what is Seen, the seed and the order of the Entries that stay', async () => {
    const records = new Map<string, string>();
    const time = fakeClock();
    const app = await run({ records, clock: time.clock });
    const twin = await walk((await run()).feed);
    await app.feed.show(0);
    time.advance(SEEN_DWELL_MS);
    await app.feed.show(1);
    const seen = app.feed.cards[0]?.entryId ?? '';
    const cycle = records.get('feed.cycle');
    const held = entryIdsOf(app.feed.cards);
    const hidden = categories.find((category) => !held.some(isWordOf(category))) ?? nature;

    await app.mix.takeOut(hidden.id);
    await app.mix.setKind('correction', false);

    expect(records.get('feed.cycle')).toBe(cycle);
    expect(records.get(`feed.seen.${seen}`)).toBe('1');
    const words = (ids: readonly string[]) => ids.filter((id) => id.startsWith('w_'));
    expect(words(await walk(app.feed))).toEqual(words(twin).filter((id) => !isWordOf(hidden)(id)));
  });

  it('a Category put back and Corrections turned on again take back their places in the Cycle', async () => {
    const app = await run();
    const twin = await walk((await run()).feed);
    const held = entryIdsOf(app.feed.cards);
    const hidden = categories.find((category) => !held.some(isWordOf(category))) ?? nature;

    await app.mix.takeOut(hidden.id);
    await app.mix.setKind('correction', false);
    await app.mix.turnAllOn();
    await app.mix.setKind('correction', true);

    expect(await walk(app.feed)).toEqual(twin);
  });

  it('a Category taken out leaves the Feed at once, the card on screen included, and comes back where it was when put back', async () => {
    const app = await run();
    await app.feed.show(0);
    await app.feed.show(1);
    const before = entryIdsOf(app.feed.cards);
    const onScreen = before[1] ?? '';
    const hidden = categories.find((category) => isWordOf(category)(onScreen)) ?? nature;

    await app.mix.takeOut(hidden.id);

    expect(entryIdsOf(app.feed.cards).filter(isWordOf(hidden))).toEqual([]);
    // Today's Word of the Day, of the Category, leaves its place to the Word standing in for it.
    const [standIn] = app.feed.cards;
    expect(standIn?.kind === 'word' && standIn.wordOfTheDay !== undefined).toBe(true);
    expect(entryIdsOf(app.feed.cards.slice(1)).slice(0, 1)).toEqual(
      before.filter((id) => !isWordOf(hidden)(id)).slice(0, 1),
    );
    const next = app.feed.cards[app.feed.position + 1];
    expect(next?.entryId).toEqual(expect.any(String));
    expect(isWordOf(hidden)(next?.entryId ?? '')).toBe(false);

    await app.mix.putBack(hidden.id);

    expect(entryIdsOf(app.feed.cards).slice(0, before.length)).toEqual(before);
    expect(app.feed.cards[app.feed.position]?.entryId).toBe(onScreen);
  });

  it('a Category taken out with the card on screen and the next one puts a new card on screen in the same change, and keeps the reader’s place on it', async () => {
    const records = new Map<string, string>();
    const time = fakeClock();
    const app = await run({ records, clock: time.clock });
    const categoryOf = (card: FeedCard | undefined) =>
      categories.find((category) => isWordOf(category)(card?.entryId ?? ''));
    // Reads on, past the Word of the Day, to a Word card whose ready card is a
    // Word of the same Category.
    await app.feed.show(app.feed.startPosition);
    let position = app.feed.startPosition + 1;
    await app.feed.show(position);
    while (
      categoryOf(app.feed.cards[position]) === undefined ||
      categoryOf(app.feed.cards[position]) !== categoryOf(app.feed.cards[position + 1])
    ) {
      position += 1;
      expect(position).toBeLessThan(categories.length * 3);
      await app.feed.show(position);
    }
    const before = entryIdsOf(app.feed.cards);
    const onScreen = before[position] ?? '';
    const hidden = categoryOf(app.feed.cards[position]) ?? nature;
    /** What a subscriber finds on each change: whether the card on screen is there. */
    const told: boolean[] = [];
    app.feed.subscribe(() => {
      told.push(app.feed.cards[app.feed.position] !== undefined);
    });

    await app.mix.takeOut(hidden.id);

    expect(told).not.toContain(false);
    const now = app.feed.cards[app.feed.position];
    expect(now?.kind).not.toBe('end-of-cycle');
    expect(isWordOf(hidden)(now?.entryId ?? '')).toBe(false);
    const next = app.feed.cards[app.feed.position + 1];
    expect(next?.entryId).toEqual(expect.any(String));
    expect(isWordOf(hidden)(next?.entryId ?? '')).toBe(false);
    time.advance(MINUTE);
    const reopened = await run({ records, clock: time.clock });
    expect(reopened.feed.cards[reopened.feed.startPosition]?.entryId).toBe(now?.entryId);

    await app.mix.putBack(hidden.id);

    expect(entryIdsOf(app.feed.cards).slice(0, before.length)).toEqual(before);
    expect(app.feed.cards[app.feed.position]?.entryId).toBe(onScreen);
  });

  it('a Rarity Range of 2 leaves only Words of rarity 1 and 2, and every Correction, in this Cycle, the next one and after reopening', async () => {
    const records = new Map<string, string>();
    const time = fakeClock();
    const app = await run({ records, clock: time.clock });

    await app.rarityRange.set({ from: 1, to: 2 });

    const offered = await walk(app.feed);
    expect(offered.filter(isWordAbove(2))).toEqual([]);
    expect(offered.filter((id) => id.startsWith('w_'))).not.toEqual([]);
    expect(offered.filter(isCorrection).sort()).toEqual(correctionIds);
    const next = await readToTheNextCycle(app.feed, time);
    expect(next.filter(isWordAbove(2))).toEqual([]);
    expect(next.filter(isCorrection).sort()).toEqual(correctionIds);
    const reopened = await run({ records, clock: time.clock });
    expect((await walk(reopened.feed)).filter(isWordAbove(2))).toEqual([]);
  });

  it('a Rarity Range change keeps what is Seen, the seed and the order of the Entries that stay', async () => {
    const records = new Map<string, string>();
    const time = fakeClock();
    const app = await run({ records, clock: time.clock });
    const twin = await walk((await run()).feed);
    await app.feed.show(0);
    time.advance(SEEN_DWELL_MS);
    await app.feed.show(1);
    const seen = app.feed.cards[0]?.entryId ?? '';
    const cycle = records.get('feed.cycle');
    const held = entryIdsOf(app.feed.cards);

    await app.rarityRange.set({ from: 1, to: 1 });

    expect(records.get('feed.cycle')).toBe(cycle);
    expect(records.get(`feed.seen.${seen}`)).toBe('1');
    const words = (ids: readonly string[]) =>
      ids.filter((id) => id.startsWith('w_') && !held.includes(id));
    expect(words(await walk(app.feed))).toEqual(words(twin).filter((id) => !isWordAbove(1)(id)));
  });

  it('a Rarity Range raised again gives the Words back their places in the Cycle', async () => {
    const app = await run();
    const twin = await walk((await run()).feed);

    await app.rarityRange.set({ from: 1, to: 1 });
    await app.rarityRange.set({ from: 1, to: 5 });

    // The cards the Feed holds stay; the Words after them follow the Cycle order.
    const held = entryIdsOf(app.feed.cards);
    const words = (ids: readonly string[]) =>
      ids.filter((id) => id.startsWith('w_') && !held.includes(id));
    expect(words(await walk(app.feed))).toEqual(words(twin));
  });

  it('a Rarity Range the user set narrows nothing while the Edition turns its rarityCeiling switch off', async () => {
    const records = new Map<string, string>();
    await (await run({ records })).rarityRange.set({ from: 1, to: 1 });

    const app = await run({ records, rarityCeilingSwitch: false });

    expect(app.rarityRange.state).toEqual({ from: 1, to: 5 });
    expect(new Set(await walk(app.feed))).toEqual(
      new Set([...categories.flatMap(wordIdsOf), ...correctionIds, ...idiomIds]),
    );
  });

  it('a Word of the Day whose Category is taken out is chosen again', async () => {
    const records = new Map<string, string>();
    const time = fakeClock();
    const first = await run({ records, clock: time.clock });
    const wordOfTheDay = first.feed.cards[0]?.entryId ?? '';
    const category = categories.find((each) => isWordOf(each)(wordOfTheDay)) ?? nature;

    await first.mix.takeOut(category.id);
    time.advance(MINUTE);
    const app = await run({ records, clock: time.clock });

    const opening = app.feed.cards[app.feed.startPosition];
    expect(opening).toMatchObject({
      kind: 'word',
      wordOfTheDay: { year: 2026, month: 10, day: 11 },
    });
    expect(isWordOf(category)(opening?.entryId ?? '')).toBe(false);
  });
});

describe('linked Corrections («Часто кажуть») over the Mix', () => {
  const linked = word('w_linked', { categoryId: 'nature', correctionIds: ['c_one', 'c_two'] });
  const pack = createMemoryContentPort({
    categories,
    words: [
      linked,
      ...categories.flatMap((category) =>
        wordIdsOf(category).map((id) => word(id, { categoryId: category.id })),
      ),
    ],
    corrections: correctionIds.map((id) => correction(id)),
  });
  const links = [
    { correctionId: 'c_one', nonStandardForm: 'not one' },
    { correctionId: 'c_two', nonStandardForm: 'not two' },
  ];

  /** The linked Corrections of the Word's card in the Feed, once the Feed holds it. */
  async function feedLinks(app: Composition) {
    while (!entryIdsOf(app.feed.cards).includes(linked.id)) {
      if ((await app.feed.next()) === undefined) break;
    }
    const card = app.feed.cards.find((shown) => shown.entryId === linked.id);
    return { card, links: card?.kind === 'word' ? card.model.linkedCorrections : undefined };
  }

  /** The linked Corrections of the Word on the Entry screen. */
  async function entryScreenLinks(app: Composition) {
    const card = await app.entryCard(linked.id);
    return card?.kind === 'word' ? card.model.linkedCorrections : undefined;
  }

  it('leaves the block off the Entry screen while Corrections are out of the Mix, and brings it back with them', async () => {
    const app = await run({ pack });
    expect(await entryScreenLinks(app)).toEqual(links);

    await app.mix.setKind('correction', false);
    expect(await entryScreenLinks(app)).toEqual([]);

    await app.mix.setKind('correction', true);
    expect(await entryScreenLinks(app)).toEqual(links);
  });

  it('leaves the block off the Entry screen after reopening with Corrections out of the Mix', async () => {
    const records = new Map<string, string>();
    await (await run({ records, pack })).mix.setKind('correction', false);

    expect(await entryScreenLinks(await run({ records, pack }))).toEqual([]);
  });

  it('keeps the block while only a Category is out of the Mix', async () => {
    const app = await run({ pack });

    await app.mix.takeOut('speech');

    expect(await entryScreenLinks(app)).toEqual(links);
  });

  it('takes the block off a Word card already in the Feed, and puts it back, at once', async () => {
    const app = await run({ pack });
    const before = await feedLinks(app);
    expect(before.links).toEqual(links);
    let told = 0;
    app.feed.subscribe(() => {
      told += 1;
    });
    const position = entryIdsOf(app.feed.cards).indexOf(linked.id);

    await app.mix.setKind('correction', false);

    expect(told).toBeGreaterThan(0);
    const out = app.feed.cards[position];
    expect(out).not.toBe(before.card);
    expect(out?.entryId).toBe(linked.id);
    expect(out?.kind === 'word' ? out.model.linkedCorrections : undefined).toEqual([]);
    expect(await app.feed.openLinkedCorrection(position, 'c_one')).toBeUndefined();
    const toldOut = told;

    await app.mix.setKind('correction', true);

    expect(told).toBeGreaterThan(toldOut);
    const back = app.feed.cards[position];
    expect(back?.kind === 'word' ? back.model.linkedCorrections : undefined).toEqual(links);
    expect(await app.feed.openLinkedCorrection(position, 'c_one')).toBe(position + 1);
  });

  it('keeps the cards of the Feed as they are when the Mix change leaves the block alone', async () => {
    const app = await run({ pack });
    await feedLinks(app);
    const cards = app.feed.cards;

    await app.mix.takeOut('crafts');
    await app.mix.putBack('crafts');

    expect(app.feed.cards).toEqual(cards);
  });
});

describe('the Categories of Corrections in the Mix', () => {
  /** The ids of the Corrections the Feed offers from where it stands, each once, in id order. */
  const correctionsOffered = async (feed: Feed) =>
    [...new Set((await walk(feed)).filter(isCorrection))].sort();

  it('starts as the Edition default: every Category of Corrections in, none Hidden, apart from the Words’ list', async () => {
    const app = await run();

    expect(app.mix.state.correctionCategories).toEqual({
      allCategories: correctionCategories,
      categoryIds: ['work', 'shop'],
      hiddenCategories: [],
      lastCategoryId: undefined,
    });
    expect(app.mix.state.allCategories).toEqual(categories);
  });

  it('takes a Category of Corrections out and puts it back, one `mix.correctionCategories.` record per Category, leaving the Words’ Categories as they are', async () => {
    const records = new Map<string, string>();
    const app = await run({ records });

    expect(await app.mix.takeOut('work', 'correction')).toBe(true);

    expect(app.mix.state.correctionCategories.categoryIds).toEqual(['shop']);
    expect(app.mix.state.correctionCategories.hiddenCategories).toEqual([work]);
    expect(app.mix.state.correctionCategories.lastCategoryId).toBe('shop');
    expect(app.mix.state.categoryIds).toEqual(['nature', 'speech', 'crafts']);
    expect(mixRecordsOf(records)).toEqual({ 'mix.correctionCategories.work': 'false' });

    await app.mix.putBack('work', 'correction');

    expect(app.mix.state.correctionCategories.categoryIds).toEqual(['work', 'shop']);
    expect(app.mix.state.correctionCategories.hiddenCategories).toEqual([]);
    expect(mixRecordsOf(records)).toEqual({ 'mix.correctionCategories.work': 'true' });
  });

  it('a Correction is eligible only while Corrections are in and its Category is in', async () => {
    const app = await run();
    expect(await correctionsOffered(app.feed)).toEqual(['c_one', 'c_two']);

    await app.mix.takeOut('work', 'correction');
    expect(await correctionsOffered(app.feed)).toEqual(['c_two']);

    await app.mix.setKind('correction', false);
    expect(await correctionsOffered(app.feed)).toEqual([]);

    await app.mix.setKind('correction', true);
    await app.mix.putBack('work', 'correction');
    expect(await correctionsOffered(app.feed)).toEqual(['c_one', 'c_two']);
  });

  it('refuses to take out the last Category of Corrections, and names it', async () => {
    const records = new Map<string, string>();
    const app = await run({ records });
    await app.mix.takeOut('shop', 'correction');
    const state = app.mix.state;

    expect(state.correctionCategories.lastCategoryId).toBe('work');
    expect(await app.mix.takeOut('work', 'correction')).toBe(false);

    expect(app.mix.state).toBe(state);
    expect(records.has('mix.correctionCategories.work')).toBe(false);
  });

  it('keeps the two lists apart: a Word Category and a Category of Corrections may share an id', async () => {
    const twin: Category = {
      id: 'work',
      displayName: 'Work words',
      description: 'Work words.',
      tone: 'loud',
    };
    const pack = createMemoryContentPort({
      categories: [twin, nature],
      correctionCategories,
      words: [
        word('w_work0', { categoryId: twin.id }),
        word('w_nature0', { categoryId: nature.id }),
      ],
      corrections: [
        correction('c_one', { categoryId: work.id }),
        correction('c_shop', { categoryId: 'shop' }),
      ],
    });
    const records = new Map<string, string>();
    const app = await run({ records, pack, defaultCategoryIds: 'all' });

    await app.mix.takeOut('work', 'correction');

    expect(app.mix.state.categoryIds).toEqual(['work', 'nature']);
    expect(app.mix.state.correctionCategories.categoryIds).toEqual(['shop']);
    expect(mixRecordsOf(records)).toEqual({ 'mix.correctionCategories.work': 'false' });
    expect((await walk(app.feed)).filter((id) => id.startsWith('w_'))).toEqual(
      expect.arrayContaining(['w_work0', 'w_nature0']),
    );
  });

  it('turns every Category on at once, of Words and of Corrections', async () => {
    const records = new Map<string, string>();
    const app = await run({ records, defaultCategoryIds: ['speech'] });
    await app.mix.takeOut('work', 'correction');

    await app.mix.turnAllOn();

    expect(app.mix.state.categoryIds).toEqual(['nature', 'speech', 'crafts']);
    expect(app.mix.state.correctionCategories.hiddenCategories).toEqual([]);
    expect(mixRecordsOf(records)).toEqual({
      'mix.categories.nature': 'true',
      'mix.categories.crafts': 'true',
      'mix.correctionCategories.work': 'true',
    });
  });

  it('applies the Edition default to every Category of Corrections the user never touched', async () => {
    const records = new Map<string, string>();
    const app = await run({ records, defaultCorrectionCategoryIds: ['shop'] });

    expect(app.mix.state.correctionCategories.categoryIds).toEqual(['shop']);
    expect(app.mix.state.correctionCategories.hiddenCategories).toEqual([work]);
    expect(await correctionsOffered(app.feed)).toEqual(['c_two']);

    await app.mix.putBack('work', 'correction');

    expect(app.mix.state.correctionCategories.categoryIds).toEqual(['work', 'shop']);
    expect(mixRecordsOf(records)).toEqual({ 'mix.correctionCategories.work': 'true' });
  });

  it('reads a Mix with no Category of Corrections in it, as a merge of two devices can leave, as the Edition default, and writes nothing for it', async () => {
    const records = new Map<string, string>([
      ['mix.correctionCategories.work', 'false'],
      ['mix.correctionCategories.shop', 'false'],
    ]);
    const app = await run({ records });

    expect(app.mix.state.correctionCategories.categoryIds).toEqual(['work', 'shop']);
    expect(mixRecordsOf(records)).toEqual({
      'mix.correctionCategories.work': 'false',
      'mix.correctionCategories.shop': 'false',
    });
  });

  it('skips a Category of Corrections the Language Pack does not have, and a Word Category offered as one', async () => {
    const records = new Map<string, string>();
    const app = await run({ records });

    expect(await app.mix.takeOut('nature', 'correction')).toBe(false);
    await app.mix.putBack('bus', 'correction');

    expect(mixRecordsOf(records)).toEqual({});
  });

  it('survives reopening', async () => {
    const records = new Map<string, string>();
    const first = await run({ records });
    await first.mix.takeOut('work', 'correction');

    const app = await run({ records });

    expect(app.mix.state).toEqual(first.mix.state);
    expect(app.mix.state.correctionCategories.categoryIds).toEqual(['shop']);
    expect(await correctionsOffered(app.feed)).toEqual(['c_two']);
  });
});

describe('a kind of Entry put in the Mix at a weight', () => {
  it('comes in at that weight in one change, telling the subscribers once', async () => {
    const records = new Map<string, string>();
    const app = await run({ records });
    await app.mix.setKind('tip', false);
    let told = 0;
    app.mix.subscribe(() => {
      told += 1;
    });

    await app.mix.setKind('tip', true, 'more');

    expect(app.mix.state.kinds.tip).toBe(true);
    expect(app.mix.state.kindWeights.tip).toBe('more');
    expect(told).toBe(1);
    expect((await run({ records })).mix.state.kindWeights.tip).toBe('more');
  });
});

describe('the kinds of Entry shown as a whole', () => {
  const allKinds = { correction: true, idiom: true, synonymRow: true, tip: true };

  it('are the Words and every Mix kind the Edition turns on that is in the Mix, in the Mix order', () => {
    const edition = testEdition();

    expect(kindsShown({ edition, mix: { kinds: allKinds } })).toEqual([
      'word',
      'correction',
      'idiom',
      'synonymRow',
      'tip',
    ]);
  });

  it('leave out a kind the Edition turns off, whatever the Mix says', () => {
    const edition = testEdition({ isFeatureEnabled: (feature) => feature !== 'corrections' });

    expect(kindsShown({ edition, mix: { kinds: allKinds } })).toEqual([
      'word',
      'idiom',
      'synonymRow',
      'tip',
    ]);
  });

  it('leave out a kind out of the Mix, and never the Words', () => {
    const edition = testEdition();

    expect(
      kindsShown({ edition, mix: { kinds: { ...allKinds, idiom: false, tip: false } } }),
    ).toEqual(['word', 'correction', 'synonymRow']);
  });
});
