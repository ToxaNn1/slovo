import {
  serializeWidgetSnapshot,
  type Category,
  type WidgetSnapshot,
  type WidgetWish,
} from '@slovo/contracts';
import { describe, expect, it } from 'vitest';

import {
  openComposition,
  type Composition,
  type ContentReadPort,
  type FeatureSwitch,
} from '../index';
import { createMemoryContentPort } from '../testing';
import { correction, fakeClock, steppingRandom, testEdition, word } from '../test-support';
import { createMemoryUserStatePort, openUserState } from '../user-state/user-state';
import { WIDGET_QUIZ_STOCK } from './widget';

/** The instant these tests start at. */
const start = '2026-10-16T09:00:00+03:00';

const category = (id: string): Category => ({
  id,
  displayName: `Name of ${id}`,
  description: `${id}.`,
  tone: 'loud',
});
const categories = [category('nature'), category('speech'), category('empty')];

/** Two live Words in each of two Categories, one of them kept out of the games, and two Corrections. */
const words = [
  word('w_nature0', { categoryId: 'nature', shortDefinition: 'Short of nature0.' }),
  word('w_nature1', { categoryId: 'nature' }),
  word('w_speech0', { categoryId: 'speech' }),
  word('w_speech1', { categoryId: 'speech' }),
  word('w_speech2', { categoryId: 'speech', outOfGame: true }),
];
const pack = createMemoryContentPort({
  categories,
  words,
  corrections: [correction('c_one'), correction('c_two')],
});

const strings = { ellipsis: '…', tipStandardForm: 'Так: {form}' };

const HOUR = 3_600_000;

const PACKAGE: readonly FeatureSwitch[] = [
  'widgetButtons',
  'widgetQuiz',
  'widgetCategoryMode',
  'widgetPin',
];

/** The Core composition over the records, with the widget on and the given switches of its package. */
async function run({
  records = new Map<string, string>(),
  content = pack,
  clock = fakeClock(start).clock,
  on = PACKAGE,
}: {
  records?: Map<string, string>;
  content?: ContentReadPort;
  clock?: ReturnType<typeof fakeClock>['clock'];
  on?: readonly FeatureSwitch[];
} = {}): Promise<Composition> {
  return openComposition({
    content,
    edition: testEdition({
      isFeatureEnabled: (feature) =>
        feature === 'widget' || feature === 'corrections' || on.includes(feature),
      userSettingDefaults: { mix: { categoryIds: categories.map(({ id }) => id) } },
    }),
    userState: await openUserState({ port: createMemoryUserStatePort(records) }),
    clock,
    random: steppingRandom(),
  });
}

async function snapshotOf(app: Composition): Promise<WidgetSnapshot> {
  const snapshot = await app.widget.snapshot(strings);
  if (snapshot === undefined) throw new Error('No Widget Snapshot was built');
  return snapshot;
}

/** A pack of `perCategory` Words in each of `count` Categories, and Corrections. */
function largePack(count: number, perCategory: (index: number) => number, corrections = 0) {
  const many = Array.from({ length: count }, (_, index) => category(`cat${String(index)}`));
  return {
    categories: many,
    content: createMemoryContentPort({
      categories: many,
      words: many.flatMap(({ id }, index) =>
        Array.from({ length: perCategory(index) }, (_, n) =>
          word(`w_${id}x${String(n)}`, { categoryId: id }),
        ),
      ),
      corrections: Array.from({ length: corrections }, (_, n) => correction(`c_${String(n)}`)),
    }),
  };
}

async function runLarge(
  large: ReturnType<typeof largePack>,
  on: readonly FeatureSwitch[],
  clock = fakeClock(start).clock,
): Promise<Composition> {
  return openComposition({
    content: large.content,
    edition: testEdition({
      isFeatureEnabled: (feature) =>
        feature === 'widget' || feature === 'corrections' || on.includes(feature),
      userSettingDefaults: { mix: { categoryIds: large.categories.map(({ id }) => id) } },
    }),
    userState: await openUserState({ port: createMemoryUserStatePort() }),
    clock,
    random: steppingRandom(),
  });
}

describe("The Widget Snapshot of the widget's package", () => {
  it('carries no buttons, Word Categories, Widget Quiz or Pinned Word while their switches are off', async () => {
    const app = await run({ on: [] });
    await app.widget.pin('w_nature0');

    const snapshot = await snapshotOf(app);

    expect(snapshot).not.toHaveProperty('buttons');
    expect(snapshot).not.toHaveProperty('categories');
    expect(snapshot).not.toHaveProperty('quiz');
    expect(snapshot).not.toHaveProperty('pinned');
  });

  it('says the buttons are on while their switch is', async () => {
    expect((await snapshotOf(await run({ on: ['widgetButtons'] }))).buttons).toBe(true);
  });

  it('lists each Word Category with an Eligible Word, in the Edition’s order, with its name and Words', async () => {
    const app = await run({ on: ['widgetCategoryMode'] });
    await app.hide({ kind: 'entry', entryId: 'w_nature1' });

    const snapshot = await snapshotOf(app);

    expect(snapshot.categories).toEqual([
      { id: 'nature', name: 'Name of nature', entryIds: ['w_nature0'] },
      { id: 'speech', name: 'Name of speech', entryIds: ['w_speech0', 'w_speech1', 'w_speech2'] },
    ]);
    expect(() => serializeWidgetSnapshot(snapshot)).not.toThrow();
  });

  it('leaves a Hidden Category out of the Word Categories', async () => {
    const app = await run({ on: ['widgetCategoryMode'] });
    await app.hide({ kind: 'category', categoryId: 'speech' });

    expect((await snapshotOf(app)).categories?.map(({ id }) => id)).toEqual(['nature']);
  });

  it('draws 1000 Entries with a share for every Word Category while Category mode is on', async () => {
    // 3 small Categories a plain draw of 1000 from 3030 would mostly cut, and one big one.
    const large = largePack(4, (index) => (index === 3 ? 2400 : 10), 600);
    const app = await runLarge(large, ['widgetCategoryMode']);

    const snapshot = await snapshotOf(app);

    expect(snapshot.allEntries).toHaveLength(1000);
    expect(new Set(snapshot.allEntries).size).toBe(1000);
    expect(snapshot.entries.map(({ id }) => id)).toEqual(snapshot.allEntries);
    expect(snapshot.categories?.map(({ id }) => id)).toEqual(['cat0', 'cat1', 'cat2', 'cat3']);
    for (const { entryIds } of snapshot.categories?.slice(0, 3) ?? []) {
      expect(entryIds).toHaveLength(10);
    }
    const big = snapshot.categories?.[3]?.entryIds ?? [];
    expect(big.length).toBeGreaterThanOrEqual(250);
    expect(snapshot.allEntries.some((id) => id.startsWith('c_'))).toBe(true);
    for (const { entryIds } of snapshot.categories ?? []) {
      expect(snapshot.allEntries).toEqual(expect.arrayContaining(entryIds));
    }
    expect(() => serializeWidgetSnapshot(snapshot)).not.toThrow();
  });

  it('keeps the draw for a week from Monday, whatever is hidden meanwhile, and then draws others', async () => {
    const large = largePack(3, () => 1000);
    // A Monday morning.
    const { clock, set } = fakeClock('2026-12-21T09:00:00+02:00');
    const app = await runLarge(large, ['widgetCategoryMode'], clock);
    const first = await snapshotOf(app);
    const hidden = first.allEntries[0];
    if (hidden === undefined) throw new Error('Nothing was drawn');

    await app.hide({ kind: 'entry', entryId: hidden });
    set('2026-12-27T23:00:00+02:00');
    const sunday = await snapshotOf(app);
    set('2026-12-28T09:00:00+02:00');
    const monday = await snapshotOf(app);

    const stayed = first.allEntries.filter((id) => sunday.allEntries.includes(id));
    expect(stayed).toEqual(first.allEntries.slice(1));
    expect(sunday.allEntries).toHaveLength(1000);
    expect(monday.allEntries.filter((id) => stayed.includes(id)).length).toBeLessThan(600);
  });

  it('draws as before the package while Category mode is off', async () => {
    const large = largePack(4, (index) => (index === 3 ? 2400 : 10), 600);
    const before = await snapshotOf(await runLarge(large, []));
    const after = await snapshotOf(await runLarge(large, ['widgetButtons', 'widgetPin']));

    expect(after.allEntries).toEqual(before.allEntries);
    expect(after.entries).toEqual(before.entries);
    // A plain draw of a third leaves some of a Category of 10 out.
    expect(before.allEntries.filter((id) => id.startsWith('w_cat0x')).length).toBeLessThan(10);
  });

  it('asks the Widget Quiz about Words in the games only, with the definition the Due Quiz shows and 3 Distractor Lemmas', async () => {
    const snapshot = await snapshotOf(await run({ on: ['widgetQuiz'] }));

    const quiz = snapshot.quiz ?? [];
    expect(quiz.map(({ entryId }) => entryId).sort()).toEqual([
      'w_nature0',
      'w_nature1',
      'w_speech0',
      'w_speech1',
    ]);
    const lemmas = ['nature0', 'nature1', 'speech0', 'speech1'];
    for (const question of quiz) {
      const lemma = question.entryId.slice(2);
      expect(question.voiceOver[question.answer]).toBe(lemma);
      expect(new Set(question.voiceOver).size).toBe(4);
      for (const option of question.voiceOver) expect(lemmas).toContain(option);
      expect(question.options[question.answer]).not.toBe(lemma);
      expect(question.definition).toBe(
        lemma === 'nature0' ? 'Short of nature0.' : `The meaning of ${lemma}.`,
      );
    }
    expect(() => serializeWidgetSnapshot(snapshot)).not.toThrow();
  });

  it('puts the answer of the Widget Quiz in different places', async () => {
    const large = largePack(2, () => 30);
    const quiz = (await snapshotOf(await runLarge(large, ['widgetQuiz']))).quiz ?? [];

    expect(new Set(quiz.map(({ answer }) => answer)).size).toBeGreaterThan(1);
  });

  it('keeps a stock of 40 questions, each of a Word among the entries, drawn again at every write', async () => {
    const large = largePack(4, () => 500);
    const app = await runLarge(large, ['widgetQuiz']);

    const first = await snapshotOf(app);
    const second = await snapshotOf(app);

    expect(WIDGET_QUIZ_STOCK).toBe(40);
    expect(first.quiz).toHaveLength(40);
    expect(new Set(first.quiz?.map(({ entryId }) => entryId)).size).toBe(40);
    expect(first.allEntries).toEqual(
      expect.arrayContaining(first.quiz?.map((q) => q.entryId) ?? []),
    );
    expect(first.entries).toHaveLength(1000);
    expect(second.quiz?.map(({ entryId }) => entryId)).not.toEqual(
      first.quiz?.map(({ entryId }) => entryId),
    );
    expect(() => serializeWidgetSnapshot(first)).not.toThrow();
  });

  it('asks nothing about a Word with fewer than 3 Distractor Lemmas', async () => {
    const content = createMemoryContentPort({
      categories,
      words: [word('w_a', { categoryId: 'nature' }), word('w_b', { categoryId: 'nature' })],
    });

    expect((await snapshotOf(await run({ content, on: ['widgetQuiz'] }))).quiz).toEqual([]);
  });
});

describe('The Pinned Word', () => {
  it('stays pinned for 24 hours of the Clock and is in the snapshot until then', async () => {
    const { clock, advance } = fakeClock(start);
    const app = await run({ clock });

    expect(await app.widget.pinned()).toBeUndefined();
    await app.widget.pin('w_speech0');
    advance(23 * HOUR);

    const until = new Date(new Date(start).getTime() + 24 * HOUR);
    expect(await app.widget.pinned()).toEqual({ entryId: 'w_speech0', until });
    expect((await snapshotOf(app)).pinned).toEqual({
      entryId: 'w_speech0',
      until: until.toISOString(),
    });

    advance(HOUR);

    expect(await app.widget.pinned()).toBeUndefined();
    expect(await snapshotOf(app)).not.toHaveProperty('pinned');
  });

  it('is replaced by the next one pinned, and gone once unpinned', async () => {
    const { clock, advance } = fakeClock(start);
    const app = await run({ clock });
    await app.widget.pin('w_speech0');
    advance(HOUR);

    await app.widget.pin('c_one');

    expect(await app.widget.pinned()).toEqual({
      entryId: 'c_one',
      until: new Date(new Date(start).getTime() + 25 * HOUR),
    });

    await app.widget.unpin();

    expect(await app.widget.pinned()).toBeUndefined();
    expect(await snapshotOf(app)).not.toHaveProperty('pinned');
  });

  it('survives a restart, on this device only', async () => {
    const records = new Map<string, string>();
    await (await run({ records })).widget.pin('w_nature0');

    const again = await run({ records });

    expect((await again.widget.pinned())?.entryId).toBe('w_nature0');
    expect([...records.keys()].filter((key) => key.startsWith('sync.pending.'))).toEqual([]);
  });

  it('is among the entries of a snapshot whose draw left it out', async () => {
    const app = await runLarge(
      largePack(1, () => 1500),
      ['widgetPin'],
    );
    const { allEntries } = await snapshotOf(app);
    const undrawn = Array.from({ length: 1500 }, (_, n) => `w_cat0x${String(n)}`).find(
      (id) => !allEntries.includes(id),
    );
    if (undrawn === undefined) throw new Error('Every Entry was drawn');

    await app.widget.pin(undrawn);

    const snapshot = await snapshotOf(app);
    expect(snapshot.pinned?.entryId).toBe(undrawn);
    expect(snapshot.allEntries).not.toContain(undrawn);
    expect(snapshot.entries.map(({ id }) => id)).toContain(undrawn);
    expect(() => serializeWidgetSnapshot(snapshot)).not.toThrow();
  });

  it('shows an Entry outside the Mix, which no Widget Mode draws', async () => {
    const large = largePack(2, () => 3);
    const app = await runLarge({ ...large, categories: large.categories.slice(0, 1) }, [
      'widgetPin',
    ]);

    await app.widget.pin('w_cat1x0');

    const snapshot = await snapshotOf(app);
    expect(snapshot.pinned?.entryId).toBe('w_cat1x0');
    expect(snapshot.allEntries).not.toContain('w_cat1x0');
    expect(snapshot.entries.filter(({ id }) => id === 'w_cat1x0')).toHaveLength(1);
  });

  it('says of a Favorite outside the Mix that its heart is filled, and only of a Favorite', async () => {
    const large = largePack(2, () => 3);
    const app = await runLarge({ ...large, categories: large.categories.slice(0, 1) }, [
      'widgetPin',
    ]);
    await app.widget.pin('w_cat1x0');
    expect((await snapshotOf(app)).pinned).not.toHaveProperty('favorite');

    await app.favorites.add('w_cat1x0');

    const snapshot = await snapshotOf(app);
    expect(snapshot.pinned?.favorite).toBe(true);
    // Else the Favorites mode would show a Word that is out of the Mix.
    expect(snapshot.favorites).toEqual([]);
  });

  it('leaves the snapshot while it is hidden, and never pins an Entry the Language Pack lacks', async () => {
    const app = await run();
    await app.widget.pin('w_nature0');
    await app.hide({ kind: 'entry', entryId: 'w_nature0' });

    expect(await snapshotOf(app)).not.toHaveProperty('pinned');

    await app.widget.pin('w_missing');

    expect((await app.widget.pinned())?.entryId).toBe('w_nature0');
  });

  it('pins nothing while its switch is off', async () => {
    const app = await run({ on: [] });

    await app.widget.pin('w_nature0');

    expect(await app.widget.pinned()).toBeUndefined();
  });
});

describe("The widget's wishes", () => {
  const wish = (entryId: string, favorite: boolean, at: string): WidgetWish => ({
    entryId,
    favorite,
    at,
  });

  it('adds and removes Favorites, the latest wish of an Entry winning whatever the order', async () => {
    const app = await run();
    await app.favorites.add('w_speech0');

    await app.widget.applyWishes([
      wish('w_nature0', false, '2026-10-16T06:00:02.000Z'),
      wish('w_nature0', true, '2026-10-16T06:00:03.000Z'),
      wish('w_nature0', false, '2026-10-16T06:00:01.000Z'),
      wish('w_speech0', true, '2026-10-16T06:00:01.000Z'),
      wish('w_speech0', false, '2026-10-16T06:00:02.000Z'),
      wish('c_one', true, '2026-10-16T06:00:01.000Z'),
      wish('w_missing', true, '2026-10-16T06:00:01.000Z'),
    ]);

    expect(app.favorites.list.map(({ entryId }) => entryId).sort()).toEqual(['c_one', 'w_nature0']);
    expect((await snapshotOf(app)).favorites.sort()).toEqual(['c_one', 'w_nature0']);
  });

  it('changes nothing when applied again, and nothing but the Favorites at all', async () => {
    const { clock, advance } = fakeClock(start);
    const records = new Map<string, string>();
    const app = await run({ records, clock });
    const before = new Map(records);
    const streak = app.progress.state.streak;
    const wishes = [wish('w_nature0', true, '2026-10-16T06:00:03.000Z')];

    await app.widget.applyWishes(wishes);
    const [added] = app.favorites.list;
    const once = new Map(records);
    advance(HOUR);
    await app.widget.applyWishes(wishes);

    expect(app.favorites.list).toEqual([added]);
    expect(records).toEqual(once);
    const changed = [...once.keys()].filter((key) => once.get(key) !== before.get(key));
    expect(changed.filter((key) => !/^(favorites|counters|sync)\./.test(key))).toEqual([]);
    expect(app.progress.state.streak).toBe(streak);
  });
});
