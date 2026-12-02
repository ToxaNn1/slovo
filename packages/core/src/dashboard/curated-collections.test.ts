import type { CuratedCollection, Idiom } from '@slovo/contracts';
import { describe, expect, it } from 'vitest';

import { openComposition, type FeatureSwitch } from '../index';
import type { UserStatePort } from '../ports';
import { createMemoryContentPort } from '../testing';
import { correction, fakeClock, idiom, settle, testEdition, word } from '../test-support';
import { createMemoryUserStatePort, openUserState } from '../user-state/user-state';

function collection(id: string, publishedOn: string): CuratedCollection {
  return {
    id,
    name: `Name ${id}`,
    description: `About ${id}`,
    publishedOn,
    entryIds: ['w_one'],
    retired: false,
  };
}

const collections = [
  collection('cc_jan', '2026-01-01'),
  collection('cc_today', '2026-11-04'),
  collection('cc_tomorrow', '2026-11-05'),
  collection('cc_oct', '2026-10-20'),
];

/** The Core composition of one app run over the records, the Curated Collections on unless said otherwise. */
async function run({
  records = new Map<string, string>(),
  on = ['wordOfTheDay', 'curatedCollections'],
  curatedCollections = collections,
  idioms = [],
  start = '2026-11-04T09:00:00+02:00',
  port = createMemoryUserStatePort(records),
}: {
  records?: Map<string, string>;
  on?: FeatureSwitch[];
  curatedCollections?: readonly CuratedCollection[];
  idioms?: readonly Idiom[];
  start?: string;
  port?: UserStatePort;
} = {}) {
  const time = fakeClock(start);
  const app = await openComposition({
    content: createMemoryContentPort({
      words: [word('w_one'), word('w_two'), word('w_three')],
      idioms,
      curatedCollections,
    }),
    edition: testEdition({ isFeatureEnabled: (feature) => on.includes(feature) }),
    userState: await openUserState({ port }),
    clock: time.clock,
    random: { next: () => 0.25 },
  });
  return { app, time, records };
}

const idsOf = (app: Awaited<ReturnType<typeof run>>['app']) =>
  app.curatedCollections.rail.map(({ collection: { id }, state }) => `${id}:${state}`);

describe('The Curated Collections rail', () => {
  it('shows the collections published by today, newest first, all new', async () => {
    const { app } = await run();

    expect(idsOf(app)).toEqual(['cc_today:new', 'cc_oct:new', 'cc_jan:new']);
    const block = app.dashboard.blocks.find((it) => it.kind === 'curatedCollections');
    expect(block?.kind === 'curatedCollections' && block.cards).toEqual(
      app.curatedCollections.rail,
    );
  });

  it('comes before the Correction Types rail on the Dashboard', async () => {
    const app = await openComposition({
      content: createMemoryContentPort({
        words: [word('w_one'), word('w_two')],
        corrections: [correction('c_one', { correctionType: 'calque' })],
        curatedCollections: collections,
      }),
      edition: testEdition({
        isFeatureEnabled: (feature) =>
          ['wordOfTheDay', 'curatedCollections', 'corrections', 'correctionTypes'].includes(
            feature,
          ),
      }),
      userState: await openUserState({ port: createMemoryUserStatePort() }),
      clock: fakeClock('2026-11-04T09:00:00+02:00').clock,
      random: { next: () => 0.25 },
    });

    expect(app.dashboard.blocks.map(({ kind }) => kind)).toEqual([
      'wordOfTheDay',
      'curatedCollections',
      'correctionTypes',
    ]);
  });

  it('is unlocked by the local date: a collection appears the day it is published', async () => {
    const { app, time } = await run({ start: '2026-11-04T23:59:00+02:00' });
    expect(idsOf(app)).not.toContain('cc_tomorrow:new');

    time.advance(2 * 60 * 1000);
    await app.resume();

    expect(idsOf(app)[0]).toBe('cc_tomorrow:new');
  });

  it('moves an opened collection behind the unopened ones, and the Dashboard follows', async () => {
    const { app, records } = await run();
    let told = 0;
    app.dashboard.subscribe(() => (told += 1));

    await app.curatedCollections.open('cc_today');
    await settle();

    expect(idsOf(app)).toEqual(['cc_oct:new', 'cc_jan:new', 'cc_today:opened']);
    expect(told).toBe(1);
    expect(app.dashboard.blocks.map(({ kind }) => kind)).toEqual([
      'wordOfTheDay',
      'curatedCollections',
    ]);
    expect([...records.keys()]).toContain('curatedCollections.opened.cc_today');

    const { app: reopened } = await run({ records });
    expect(idsOf(reopened)).toEqual(['cc_oct:new', 'cc_jan:new', 'cc_today:opened']);
  });

  it('opens an unknown or already opened collection without a change', async () => {
    const { app, records } = await run();
    await app.curatedCollections.open('cc_today');
    const before = app.curatedCollections.rail;

    await app.curatedCollections.open('cc_today');
    await app.curatedCollections.open('cc_none');

    expect(app.curatedCollections.rail).toBe(before);
    expect([...records.keys()].filter((key) => key.startsWith('curatedCollections.'))).toEqual([
      'curatedCollections.opened.cc_today',
    ]);
  });

  it('keeps the newer rail when an older refresh reads after it', async () => {
    const memory = createMemoryUserStatePort();
    const held: (() => void)[] = [];
    let holding = false;
    const port: UserStatePort = {
      ...memory,
      async list(prefix) {
        const found = await memory.list(prefix);
        if (!holding || !prefix.startsWith('curatedCollections.opened.')) return found;
        return new Promise((resolve) =>
          held.push(() => {
            resolve(found);
          }),
        );
      },
    };
    const { app } = await run({ port });

    // «+ Додати» changes the Collections, which refreshes the rail: its read is slow.
    holding = true;
    await app.curatedCollections.add('cc_jan');
    holding = false;
    expect(held).toHaveLength(1);
    await app.curatedCollections.open('cc_jan');
    expect(idsOf(app)).toEqual(['cc_today:new', 'cc_oct:new', 'cc_jan:opened']);

    for (const release of held) release();
    await settle();

    expect(idsOf(app)).toEqual(['cc_today:new', 'cc_oct:new', 'cc_jan:opened']);
  });

  it('keeps an older refresh’s rail when a newer one fails to read', async () => {
    const memory = createMemoryUserStatePort();
    const held: (() => void)[] = [];
    /** How the next reads of what was opened go, in order; each later one passes. */
    const reads: ('pass' | 'hold' | 'fail')[] = [];
    const port: UserStatePort = {
      ...memory,
      async list(prefix) {
        const found = await memory.list(prefix);
        if (!prefix.startsWith('curatedCollections.opened.')) return found;
        const read = reads.shift() ?? 'pass';
        if (read === 'fail') throw new Error('The database is busy');
        if (read === 'pass') return found;
        return new Promise((resolve) =>
          held.push(() => {
            resolve(found);
          }),
        );
      },
    };
    const { app } = await run({ port });

    // Opening a collection refreshes the rail with a slow read; a second open
    // meanwhile refreshes it with a read that fails.
    reads.push('pass', 'hold', 'pass', 'fail');
    const opening = app.curatedCollections.open('cc_jan');
    await settle();
    await expect(app.curatedCollections.open('cc_oct')).rejects.toThrow('The database is busy');
    for (const release of held) release();
    await opening;

    expect(idsOf(app)).toContain('cc_jan:opened');
  });

  it('shows ten collections at most', async () => {
    const many = Array.from({ length: 12 }, (_, i) =>
      collection(`cc_${String(i).padStart(2, '0')}`, `2026-01-${String(i + 1).padStart(2, '0')}`),
    );
    const { app } = await run({ curatedCollections: many });

    expect(app.curatedCollections.rail).toHaveLength(10);
    expect(idsOf(app)[0]).toBe('cc_11:new');
    expect(idsOf(app)).not.toContain('cc_00:new');
  });

  it('lists every collection published by today on the grid, in rail order, a future one absent', async () => {
    const many = Array.from({ length: 12 }, (_, i) =>
      collection(`cc_${String(i).padStart(2, '0')}`, `2026-01-${String(i + 1).padStart(2, '0')}`),
    );
    const { app, time } = await run({
      curatedCollections: [...many, collection('cc_tomorrow', '2026-11-05')],
      start: '2026-11-04T23:59:00+02:00',
    });
    const gridOf = () =>
      app.curatedCollections.grid.map(({ collection: { id }, state }) => `${id}:${state}`);

    await app.curatedCollections.open('cc_11');
    await settle();

    expect(gridOf()).toEqual([
      ...Array.from({ length: 11 }, (_, i) => `cc_${String(10 - i).padStart(2, '0')}:new`),
      'cc_11:opened',
    ]);
    expect(app.curatedCollections.rail).toEqual(app.curatedCollections.grid.slice(0, 10));
    expect(app.curatedCollections.published).toBe(12);

    time.advance(2 * 60 * 1000);
    // Past midnight, the header counts the grid it heads until the grid is read again.
    expect(app.curatedCollections.published).toBe(12);
    await app.resume();

    expect(gridOf()[0]).toBe('cc_tomorrow:new');
    expect(gridOf()).toHaveLength(13);
    expect(app.curatedCollections.published).toBe(13);
  });

  it('leaves a Retired collection out of the rail, its count and the grid, and opens it without a change', async () => {
    const { app, records } = await run({
      curatedCollections: [
        ...collections,
        { ...collection('cc_gone', '2026-11-03'), retired: true },
      ],
    });

    expect(idsOf(app)).toEqual(['cc_today:new', 'cc_oct:new', 'cc_jan:new']);
    expect(app.curatedCollections.grid.map(({ collection: { id } }) => id)).not.toContain(
      'cc_gone',
    );
    expect(app.curatedCollections.published).toBe(3);

    await app.curatedCollections.open('cc_gone');
    expect([...records.keys()]).not.toContain('curatedCollections.opened.cc_gone');
  });

  it('has no rail and no block with `curatedCollections` off', async () => {
    const { app } = await run({ on: ['wordOfTheDay'] });

    expect(app.curatedCollections.rail).toEqual([]);
    expect(app.curatedCollections.grid).toEqual([]);
    expect(app.dashboard.blocks.map(({ kind }) => kind)).toEqual(['wordOfTheDay']);
  });

  it("draws on each card the pictogram of the Category it names, else the Edition's default", async () => {
    const category = (id: string) => ({
      id,
      displayName: id,
      description: `About ${id}`,
      tone: 'loud' as const,
    });
    const app = await openComposition({
      content: createMemoryContentPort({
        words: [word('w_one')],
        categories: [category('nature'), category('feelings')],
        correctionCategories: [category('shop'), category('speech')],
        curatedCollections: [
          { ...collection('cc_a', '2026-11-04'), pictogram: 'feelings' },
          { ...collection('cc_b', '2026-11-03'), pictogram: 'speech' },
          collection('cc_c', '2026-11-02'),
          { ...collection('cc_d', '2026-11-01'), pictogram: 'gone' },
        ],
      }),
      edition: testEdition({
        isFeatureEnabled: (feature) => ['wordOfTheDay', 'curatedCollections'].includes(feature),
        curatedCollectionPictogram: 'nature',
      }),
      userState: await openUserState({ port: createMemoryUserStatePort() }),
      clock: fakeClock('2026-11-04T09:00:00+02:00').clock,
      random: { next: () => 0.25 },
    });

    expect(app.curatedCollections.rail.map(({ pictogram }) => pictogram)).toEqual([
      { of: 'category', categoryId: 'feelings', position: 1 },
      { of: 'correctionCategory', categoryId: 'speech', position: 1 },
      { of: 'category', categoryId: 'nature', position: 0 },
      { of: 'category', categoryId: 'nature', position: 0 },
    ]);
  });

  it('has no block when nothing is published yet', async () => {
    const { app } = await run({ curatedCollections: [collection('cc_later', '2027-01-01')] });

    expect(app.dashboard.blocks.map(({ kind }) => kind)).toEqual(['wordOfTheDay']);
  });
});

describe('A Curated Collection screen', () => {
  const picks: CuratedCollection = {
    id: 'cc_picks',
    name: 'Добірка',
    description: 'Про добірку',
    publishedOn: '2026-11-01',
    retired: false,
    entryIds: ['w_three', 'w_old', 'w_one', 'w_two'],
  };

  async function runPicks(records = new Map<string, string>(), collection = picks) {
    let draws = 0;
    const time = fakeClock('2026-11-04T09:00:00+02:00');
    const app = await openComposition({
      content: createMemoryContentPort({
        words: [word('w_one'), word('w_two'), word('w_three'), word('w_old', { retired: true })],
        curatedCollections: [collection],
      }),
      edition: testEdition({
        isFeatureEnabled: (feature) =>
          ['wordOfTheDay', 'curatedCollections', 'knowledge'].includes(feature),
      }),
      userState: await openUserState({ port: createMemoryUserStatePort(records) }),
      clock: time.clock,
      // A new value each call, so a second Collection gets a free id.
      random: { next: () => (draws = (draws + 0.37) % 1) },
    });
    return { app, records };
  }

  it('shows the name, the description and the live Entries in order, «Знаю 0 з 3»', async () => {
    const { app } = await runPicks();
    const screen = await app.curatedCollections.screen('cc_picks');

    expect(screen?.collection.name).toBe('Добірка');
    expect(screen?.collection.description).toBe('Про добірку');
    expect(screen?.entries.map(({ entryId, known }) => `${entryId}:${String(known)}`)).toEqual([
      'w_three:false',
      'w_one:false',
      'w_two:false',
    ]);
    expect(screen && { known: screen.known, total: screen.total }).toEqual({ known: 0, total: 3 });
    expect(screen?.added).toBe(false);
  });

  it('counts a Known tap at once, and leaves a Hidden Entry out of N', async () => {
    const { app } = await runPicks();
    let told = 0;
    app.curatedCollections.subscribe(() => (told += 1));

    await app.knowledge.tap('w_one', 'known');
    await app.knowledge.tap('w_two', 'unknown');
    await settle();
    expect(told).toBeGreaterThan(0);
    const marked = await app.curatedCollections.screen('cc_picks');
    expect(marked && { known: marked.known, total: marked.total }).toEqual({ known: 1, total: 3 });

    await app.hiddenEntries.hide('w_three');
    await settle();
    const hidden = await app.curatedCollections.screen('cc_picks');
    expect(hidden?.entries.map(({ entryId }) => entryId)).toEqual(['w_one', 'w_two']);
    expect(hidden && { known: hidden.known, total: hidden.total }).toEqual({ known: 1, total: 2 });
  });

  it('is nothing for an unknown or unpublished id', async () => {
    const { app } = await runPicks();
    expect(await app.curatedCollections.screen('cc_none')).toBeUndefined();
  });

  it('is nothing for a Retired collection, which has no Feed and no «+ Додати» either', async () => {
    const { app } = await runPicks(undefined, { ...picks, retired: true });

    expect(await app.curatedCollections.screen('cc_picks')).toBeUndefined();
    expect(await app.curatedCollections.add('cc_picks')).toBeUndefined();
    expect(app.collections.list).toEqual([]);
  });

  it("keeps the reader's copy in Collections once the collection is Retired", async () => {
    const { app, records } = await runPicks();
    const copy = await app.curatedCollections.add('cc_picks');

    const next = await runPicks(records, { ...picks, retired: true });

    expect(next.app.curatedCollections.rail).toEqual([]);
    expect(next.app.collections.list).toContainEqual(copy);
    expect(next.app.collections.entries(copy?.id ?? '').map(({ entryId }) => entryId)).toEqual([
      'w_three',
      'w_one',
      'w_two',
    ]);
  });

  it('opening an Entry from it makes nothing Seen and writes nothing', async () => {
    const { app, records } = await runPicks();
    const before = new Map(records);
    const history = app.history.list;
    const screen = await app.curatedCollections.screen('cc_picks');
    const entryId = screen?.entries[0]?.entryId ?? '';

    expect((await app.entryCard(entryId))?.entryId).toBe(entryId);
    expect(app.history.list).toBe(history);
    expect(records).toEqual(before);
  });

  it('«+ Додати» copies it into Collections with its source, Retired skipped, then «Додано ✓»', async () => {
    const { app, records } = await runPicks();

    const copy = await app.curatedCollections.add('cc_picks');

    expect(copy?.name).toBe('Добірка');
    expect(copy?.source).toBe('cc_picks');
    expect(app.collections.list).toContainEqual(copy);
    expect(app.collections.entries(copy?.id ?? '').map(({ entryId }) => entryId)).toEqual([
      'w_three',
      'w_one',
      'w_two',
    ]);
    expect((await app.curatedCollections.screen('cc_picks'))?.added).toBe(true);
    expect(app.curatedCollections.rail.map(({ added }) => added)).toEqual([true]);

    // Again, it makes no second copy.
    expect(await app.curatedCollections.add('cc_picks')).toBeUndefined();
    expect(app.collections.list).toHaveLength(1);

    // The source is kept: the next app run still shows «Додано ✓».
    const next = await runPicks(records);
    expect(next.app.curatedCollections.rail[0]?.added).toBe(true);
  });

  it('makes one copy on a double tap: the second «+ Додати» while the first is copying is nothing', async () => {
    const { app } = await runPicks();

    const [first, second] = await Promise.all([
      app.curatedCollections.add('cc_picks'),
      app.curatedCollections.add('cc_picks'),
    ]);

    expect(first?.source).toBe('cc_picks');
    expect(second).toBeUndefined();
    expect(app.collections.list.filter(({ source }) => source === 'cc_picks')).toHaveLength(1);
  });

  it('copies under the duplicate-name rule, and is «Додати» again once the copy is deleted', async () => {
    const { app } = await runPicks();
    await app.collections.create('Добірка');

    const copy = await app.curatedCollections.add('cc_picks');
    expect(copy?.name).toBe('Добірка (2)');

    await app.collections.delete(copy?.id ?? '');
    await settle();
    expect(app.curatedCollections.rail[0]?.added).toBe(false);
    expect((await app.curatedCollections.screen('cc_picks'))?.added).toBe(false);
  });
});

// Audit 1.8: a refresh nobody awaits keeps its failed read to itself. A rejection
// left unhandled fails the test run.
describe('A refresh whose read fails', () => {
  it('leaves the rail as it was with nothing rejected unhandled, and reads again on the next change', async () => {
    const memory = createMemoryUserStatePort();
    let failing = false;
    const port: UserStatePort = {
      ...memory,
      list: (prefix) =>
        failing && prefix.startsWith('curatedCollections.opened.')
          ? Promise.reject(new Error('The disk is gone'))
          : memory.list(prefix),
    };
    const { app } = await run({ port });
    const before = app.curatedCollections.rail;

    failing = true;
    await app.collections.create('Мої слова');
    await settle();

    expect(app.curatedCollections.rail).toBe(before);

    failing = false;
    await app.curatedCollections.open('cc_today');
    expect(idsOf(app)).toEqual(['cc_oct:new', 'cc_jan:new', 'cc_today:opened']);
  });

  it('leaves the Dashboard as it was with nothing rejected unhandled, and reads again on the next change', async () => {
    const words = createMemoryContentPort({
      words: [word('w_one'), word('w_two'), word('w_three')],
      curatedCollections: collections,
    });
    let failing = false;
    const app = await openComposition({
      content: {
        ...words,
        getEntries: (ids) =>
          failing ? Promise.reject(new Error('The disk is gone')) : words.getEntries(ids),
      },
      edition: testEdition({
        isFeatureEnabled: (feature) => ['wordOfTheDay', 'curatedCollections'].includes(feature),
      }),
      userState: await openUserState({ port: createMemoryUserStatePort() }),
      clock: fakeClock('2026-11-04T09:00:00+02:00').clock,
      random: { next: () => 0.25 },
    });
    await app.dashboard.reveal();
    const before = app.dashboard.blocks;
    expect(before.find((block) => block.kind === 'wordOfTheDay')).toMatchObject({
      hero: { state: 'revealed' },
    });
    const railOf = () => app.dashboard.blocks.find((block) => block.kind === 'curatedCollections');

    failing = true;
    await app.curatedCollections.open('cc_today');
    await settle();

    expect(app.dashboard.blocks).toBe(before);

    failing = false;
    await app.curatedCollections.open('cc_oct');
    await settle();
    expect(railOf()).toMatchObject({
      cards: [
        { collection: { id: 'cc_jan' }, state: 'new' },
        { collection: { id: 'cc_today' }, state: 'opened' },
        { collection: { id: 'cc_oct' }, state: 'opened' },
      ],
    });
  });
});

describe('A Curated Collection by its publication date', () => {
  it('opens a screen and takes «+ Додати» from the day it is published, not before', async () => {
    const { app } = await run();

    expect(await app.curatedCollections.screen('cc_today')).toMatchObject({
      collection: { id: 'cc_today' },
    });
    expect(await app.curatedCollections.screen('cc_tomorrow')).toBeUndefined();
    expect(await app.curatedCollections.add('cc_tomorrow')).toBeUndefined();
    expect(app.collections.list).toEqual([]);
  });
});

describe('A Curated Collection and its Entries', () => {
  it('skips an Entry the Language Pack does not have', async () => {
    const { app } = await run({
      curatedCollections: [
        { ...collection('cc_some', '2026-11-01'), entryIds: ['w_one', 'w_missing', 'w_two'] },
      ],
    });

    const screen = await app.curatedCollections.screen('cc_some');

    expect(screen?.entries.map(({ entryId }) => entryId)).toEqual(['w_one', 'w_two']);
  });

  it('leaves out a place-name Idiom while the Edition turns place names off, the other Idioms kept', async () => {
    const shownWith = async (on: FeatureSwitch[]) => {
      const { app } = await run({
        on: ['wordOfTheDay', 'curatedCollections', ...on],
        idioms: [idiom('i_saying'), idiom('i_place', { idiomType: 'placeName' })],
        curatedCollections: [
          { ...collection('cc_some', '2026-11-01'), entryIds: ['i_place', 'w_one', 'i_saying'] },
        ],
      });
      const screen = await app.curatedCollections.screen('cc_some');
      return screen?.entries.map(({ entryId }) => entryId);
    };

    expect(await shownWith(['idioms', 'placeNames'])).toEqual(['i_place', 'w_one', 'i_saying']);
    expect(await shownWith(['idioms'])).toEqual(['w_one', 'i_saying']);
    expect(await shownWith(['placeNames'])).toEqual(['w_one']);
  });

  it('tells its subscribers when an Entry is hidden, and nothing with `curatedCollections` off', async () => {
    const cases: [FeatureSwitch[], number][] = [
      [['wordOfTheDay', 'curatedCollections'], 1],
      [['wordOfTheDay'], 0],
    ];
    for (const [on, expected] of cases) {
      const { app } = await run({ on });
      let told = 0;
      app.curatedCollections.subscribe(() => (told += 1));

      await app.hiddenEntries.hide('w_one');
      await settle();

      expect(told).toBe(expected);
    }
  });

  it('copies it again once the copy is deleted', async () => {
    const { app } = await run();
    const first = await app.curatedCollections.add('cc_today');
    await app.collections.delete(first?.id ?? '');
    await settle();

    const second = await app.curatedCollections.add('cc_today');

    expect(second?.source).toBe('cc_today');
    expect(app.collections.list.map(({ source }) => source)).toEqual(['cc_today']);
  });
});
