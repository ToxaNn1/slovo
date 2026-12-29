import { RARITIES, type FeatureSwitch, type Rarity, type Word } from '@slovo/contracts';
import { describe, expect, it, vi } from 'vitest';

import type { AnalyticsPort } from '../analytics/analytics';
import { openComposition, type Composition, type Random } from '../index';
import { createMemoryContentPort } from '../testing';
import { analyticsInto, fakeClock, seededRandom, settle, testEdition, word } from '../test-support';
import { createMemoryUserStatePort, openUserState } from '../user-state/user-state';
import type { Schedule } from '../ports';
import type { VocabularySizeItem } from './vocabulary-size';

/** The letters the test Words begin with, one per rarity, so a text tells its rarity. */
const FIRST_LETTER: Readonly<Record<Rarity, string>> = { 1: 'б', 2: 'в', 3: 'г', 4: 'д', 5: 'ж' };
/** The letters after the first: three of them tell the Words of a rarity apart. */
const LETTERS = 'абвгдежзиклмнопрстуфхцчш';

/** The `index`-th Lemma of a rarity: no two of them share a root. */
function lemmaOf(rarity: Rarity, index: number): string {
  const [a, b, c] = [index % 24, Math.floor(index / 24) % 24, Math.floor(index / 576) % 24];
  return `${FIRST_LETTER[rarity]}${LETTERS[c] ?? ''}${LETTERS[b] ?? ''}${LETTERS[a] ?? ''}ка`;
}

/** A pack shaped like the real one: rarity 5 holds almost half of it. */
const COUNTS: Readonly<Record<Rarity, number>> = { 1: 300, 2: 400, 3: 500, 4: 700, 5: 1600 };
const TOTAL = 3500;

const packOf = (counts: Readonly<Record<Rarity, number>> = COUNTS): Word[] =>
  RARITIES.flatMap((rarity) =>
    Array.from({ length: counts[rarity] }, (_, index) =>
      word(`w_${String(rarity)}_${String(index)}`, { rarity, lemma: lemmaOf(rarity, index) }),
    ),
  );

const pack = packOf();

/** Made-up words, each beginning with «ґ», which no test Word begins with. */
const MADE_UP = [
  'ґабуля',
  'ґебуля',
  'ґибуля',
  'ґобуля',
  'ґубуля',
  'ґюбуля',
  'ґябуля',
  'ґєбуля',
  'ґїбуля',
  'ґібуля',
];

const isMadeUp = (item: VocabularySizeItem) => item.text.startsWith('ґ');
const rarityOf = (item: VocabularySizeItem): Rarity | undefined =>
  RARITIES.find((rarity) => item.text.startsWith(FIRST_LETTER[rarity]));

/** The Core composition over the pack, with every Feature Switch on but those in `off`. */
async function open({
  words = pack,
  madeUp = MADE_UP,
  random = seededRandom(7),
  off = [],
  analytics,
  schedule,
}: {
  words?: readonly Word[];
  madeUp?: readonly string[];
  random?: Random;
  off?: readonly FeatureSwitch[];
  analytics?: AnalyticsPort;
  schedule?: Schedule;
} = {}) {
  const time = fakeClock('2026-11-25T09:00:00+02:00');
  const userState = await openUserState({ port: createMemoryUserStatePort() });
  const app: Composition = await openComposition({
    content: createMemoryContentPort({
      categories: [
        { id: 'test', displayName: 'Test', description: 'Test.', tone: 'loud' },
        { id: 'other', displayName: 'Other', description: 'Other.', tone: 'loud' },
      ],
      words: [...words],
      corrections: [],
    }),
    edition: testEdition({
      isFeatureEnabled: (feature) => !off.includes(feature),
      vocabularySizeMadeUpWords: [...madeUp],
      userSettingDefaults: {
        mix: {
          categoryIds: 'all',
          kinds: { correction: false, idiom: false, synonymRow: false, tip: false },
        },
        notificationTimes: ['09:00'],
      },
    }),
    userState,
    clock: time.clock,
    random,
    ...(analytics === undefined ? {} : { analytics: analyticsInto(analytics) }),
    ...(schedule === undefined ? {} : { schedule }),
  });
  return { app, time, userState };
}

async function drawn(app: Composition) {
  const run = await app.vocabularySize.draw();
  if (run === undefined) throw new Error('The test drew no run.');
  return run;
}

/** The keys of the drawn words `which` picks. */
const keysOf = (
  lists: readonly (readonly VocabularySizeItem[])[],
  which: (item: VocabularySizeItem) => boolean,
) =>
  lists
    .flat()
    .filter(which)
    .map((item) => item.key);

describe('the Vocabulary Size Test draw', () => {
  it('draws 4 lists of 16, each with 2 made-up words, the commonest Words first', async () => {
    const { app } = await open();

    const { lists } = await drawn(app);

    expect(lists.map((list) => list.length)).toEqual([16, 16, 16, 16]);
    expect(lists.map((list) => list.filter(isMadeUp).length)).toEqual([2, 2, 2, 2]);
    const rarities = lists.map((list) => list.flatMap((item) => rarityOf(item) ?? []));
    for (const [index, list] of rarities.entries()) {
      const next = rarities[index + 1];
      if (next !== undefined) expect(Math.max(...list)).toBeLessThanOrEqual(Math.min(...next));
    }
    expect(new Set(lists.flat().map((item) => item.key)).size).toBe(64);
    expect(new Set(lists.flat().map((item) => item.text)).size).toBe(64);
  });

  it('spreads the 56 Words over every rarity, the most where the pack has the most', async () => {
    const { app } = await open();

    const items = (await drawn(app)).lists.flat().filter((item) => !isMadeUp(item));
    const asked = (rarity: Rarity) => items.filter((item) => rarityOf(item) === rarity).length;

    expect(items).toHaveLength(56);
    for (const rarity of RARITIES) expect(asked(rarity)).toBeGreaterThanOrEqual(4);
    expect(asked(5)).toBeGreaterThan(asked(1));
    expect(asked(5)).toBe(Math.max(...RARITIES.map(asked)));
  });

  it('draws the same run for the same seed and another for another seed', async () => {
    const texts = async (seed: number) =>
      (await drawn((await open({ random: seededRandom(seed) })).app)).lists
        .flat()
        .map((item) => item.text)
        .join();

    expect(await texts(42)).toBe(await texts(42));
    expect(new Set(await Promise.all([1, 2, 3, 4].map(texts))).size).toBeGreaterThan(1);
  });

  it('asks no Retired Word and no Word kept out of the games', async () => {
    const words = pack.map((each) =>
      each.rarity === 1 && each.lemma.endsWith('ака')
        ? { ...each, retired: true }
        : each.rarity === 2 && each.lemma.endsWith('ака')
          ? { ...each, outOfGame: true }
          : each,
    );
    const left = new Set(
      words.filter((each) => !each.retired && !each.outOfGame).map((each) => each.lemma),
    );

    for (const seed of [1, 2, 3]) {
      const { app } = await open({ words, random: seededRandom(seed) });
      const texts = (await drawn(app)).lists.flat().filter((item) => !isMadeUp(item));
      for (const { text } of texts) expect(left).toContain(text);
    }
  });

  it('asks no two Words that share a root', async () => {
    const words = [
      ...pack.filter((each) => each.rarity !== 1),
      ...Array.from({ length: 6 }, (_, index) =>
        word(`w_root_${String(index)}`, { rarity: 1, lemma: `бобер${'ик'.repeat(index)}` }),
      ),
      ...pack.filter((each) => each.rarity === 1).slice(0, 4),
    ];

    for (const seed of [1, 2, 3, 4, 5]) {
      const { app } = await open({ words, random: seededRandom(seed) });
      const texts = (await drawn(app)).lists.flat().map((item) => item.text);
      expect(texts.filter((text) => text.startsWith('бобер')).length).toBeLessThanOrEqual(1);
    }
  });

  it('mixes in no made-up word the pack has as a Lemma', async () => {
    const madeUp = [...MADE_UP, ...pack.slice(0, 20).map((each) => each.lemma)];
    const lemmas = new Set(pack.map((each) => each.lemma));

    for (const seed of [1, 2, 3]) {
      const { app } = await open({ madeUp, random: seededRandom(seed) });
      const { lists } = await drawn(app);
      const counted = lists.flat().filter((item) => !lemmas.has(item.text) && !isMadeUp(item));
      expect(counted).toEqual([]);
      expect(lists.flat().filter(isMadeUp)).toHaveLength(8);
    }
  });

  it('draws whatever the Mix, the Rarity Range and the Hidden Entries', async () => {
    const { app } = await open();
    await app.rarityRange.set({ from: 1, to: 2 });
    await app.mix.takeOut('test');

    const items = (await drawn(app)).lists.flat();

    expect(new Set(items.flatMap((item) => rarityOf(item) ?? []))).toEqual(new Set(RARITIES));
  });

  it('draws nothing while the Edition turns it off, or with too few made-up words or Words', async () => {
    expect(
      await (await open({ off: ['vocabularySize'] })).app.vocabularySize.draw(),
    ).toBeUndefined();
    expect(
      await (await open({ madeUp: MADE_UP.slice(0, 7) })).app.vocabularySize.draw(),
    ).toBeUndefined();
    const few = packOf({ 1: 4, 2: 4, 3: 4, 4: 4, 5: 30 });
    expect(await (await open({ words: few })).app.vocabularySize.draw()).toBeUndefined();
  });
});

describe('the Vocabulary Size Test result', () => {
  it('counts every Word of the pack for a reader who knows every one, never over the total', async () => {
    const { app } = await open();
    const run = await drawn(app);

    const outcome = await run.finish(keysOf(run.lists, (item) => !isMadeUp(item)));

    expect(outcome).toMatchObject({
      kind: 'counted',
      result: { estimate: 3000, total: TOTAL, top: 5, previous: undefined },
    });
  });

  it('counts the Words of each rarity the reader knows, to a thousand', async () => {
    const { app } = await open();
    const run = await drawn(app);

    const outcome = await run.finish(keysOf(run.lists, (item) => (rarityOf(item) ?? 9) <= 3));

    // 300 + 400 + 500 Words of rarities 1–3.
    expect(outcome).toMatchObject({ kind: 'counted', result: { estimate: 1000, top: 3 } });
  });

  it('rounds an estimate under 1 000 to a hundred', async () => {
    const { app } = await open();
    const run = await drawn(app);

    const outcome = await run.finish(keysOf(run.lists, (item) => rarityOf(item) === 1));

    expect(outcome).toMatchObject({ kind: 'counted', result: { estimate: 300, top: 1 } });
  });

  it('sets the known share back by the share of made-up words tapped', async () => {
    const { app } = await open();
    const run = await drawn(app);
    const items = run.lists.flat();
    const rarest = items.filter((item) => rarityOf(item) === 5);
    const tapped = [
      ...keysOf(run.lists, (item) => (rarityOf(item) ?? 9) <= 3),
      ...rarest.slice(0, rarest.length / 2).map((item) => item.key),
      ...items
        .filter(isMadeUp)
        .slice(0, 4)
        .map((item) => item.key),
    ];

    const outcome = await run.finish(tapped);

    // Half the made-up words tapped: half the rarest Words tapped is none known.
    expect(outcome).toMatchObject({ kind: 'counted', result: { estimate: 1000, top: 3 } });
  });

  it.each([
    ['every word', () => true],
    ['no word', () => false],
    ['made-up words alone', isMadeUp],
  ])('tells nothing for a reader who taps %s, and keeps and sets nothing', async (_, taps) => {
    const { app, userState } = await open();
    await app.rarityRange.set({ from: 2, to: 4 });
    const run = await drawn(app);
    const written: string[] = [];
    userState.watch((keys) => written.push(...keys));

    expect(await run.finish(keysOf(run.lists, taps))).toEqual({ kind: 'unclear' });

    expect(written).toEqual([]);
    expect(app.rarityRange.state).toMatchObject({ from: 2, to: 4 });
  });

  it('tells nothing once more than half the made-up words are tapped', async () => {
    const { app } = await open();
    const run = await drawn(app);
    const madeUp = keysOf(run.lists, isMadeUp);

    const outcome = await run.finish([
      ...keysOf(run.lists, (item) => !isMadeUp(item)),
      ...madeUp.slice(0, madeUp.length / 2 + 1),
    ]);

    expect(outcome).toEqual({ kind: 'unclear' });
  });

  it('leaves the Rarity Range as it was when the result can’t be kept, and ends on a second call', async () => {
    const { app, userState } = await open();
    await app.rarityRange.set({ from: 2, to: 4 });
    const run = await drawn(app);
    const taps = keysOf(run.lists, (item) => rarityOf(item) === 1);
    vi.spyOn(userState, 'write').mockRejectedValueOnce(new Error('The disk is full.'));

    await expect(run.finish(taps)).rejects.toThrow('The disk is full.');
    expect(app.rarityRange.state).toMatchObject({ from: 2, to: 4 });

    expect(await run.finish(taps)).toMatchObject({ kind: 'counted', result: { estimate: 300 } });
    expect(app.rarityRange.state).toMatchObject({ from: 1, to: 1 });
  });

  it('ends before the Game follows the new Rarity Range, which it does in later turns', async () => {
    const turns: (() => void)[] = [];
    const { app } = await open({
      // Too few Words of rarity 1 for a Game.
      words: packOf({ ...COUNTS, 1: 4 }),
      schedule: (turn, delay) => {
        if (delay === 0) turns.push(turn);
        return () => undefined;
      },
    });
    const takeTurns = async () => {
      await settle();
      while (turns.length > 0) {
        for (const turn of turns.splice(0)) turn();
        await settle();
      }
    };
    const canStart = () =>
      app.game.state.modes.some((offer) => 'canStart' in offer && offer.canStart);
    await takeTurns();
    expect(canStart()).toBe(true);
    const run = await drawn(app);
    const ofRarity = (rarity: Rarity) => keysOf(run.lists, (item) => rarityOf(item) === rarity);

    // All of rarity 1 and a third of rarity 5: an estimate over 0 with the top at 1.
    const outcome = await run.finish([
      ...ofRarity(1),
      ...ofRarity(5).filter((_, index) => index % 3 === 0),
    ]);

    expect(outcome).toMatchObject({ kind: 'counted', result: { changed: true, top: 1 } });
    expect(app.rarityRange.state).toMatchObject({ from: 1, to: 1 });
    expect(canStart()).toBe(true);
    await takeTurns();
    expect(canStart()).toBe(false);
  });

  it('counts the total from the pack, the Mix and the Hidden Entries aside', async () => {
    const { app } = await open();
    await app.mix.takeOut('test');
    await app.hide({ kind: 'entry', entryId: 'w_5_0' });
    const run = await drawn(app);

    const outcome = await run.finish(keysOf(run.lists, (item) => rarityOf(item) === 1));

    expect(outcome).toMatchObject({ kind: 'counted', result: { estimate: 300, total: TOTAL } });
  });

  it('sets the top of the Rarity Range by the share known', async () => {
    const { app } = await open();
    await app.rarityRange.set({ from: 3, to: 5 });
    const run = await drawn(app);

    const outcome = await run.finish(keysOf(run.lists, (item) => (rarityOf(item) ?? 9) <= 2));

    expect(app.rarityRange.state).toMatchObject({ from: 1, to: 2 });
    expect(outcome).toMatchObject({ kind: 'counted', result: { changed: true } });
  });

  it('writes nothing but the result: no Knowledge Mark, Review, Seen or XP', async () => {
    const { app, userState } = await open();
    const run = await drawn(app);
    const written: string[] = [];
    userState.watch((keys) => written.push(...keys));

    await run.finish(keysOf(run.lists, (item) => !isMadeUp(item)));

    expect(written).toEqual([expect.stringMatching(/^vocabularySize\.result\./)]);
  });

  it('keeps each result with its date and shows the one before', async () => {
    const { app, time } = await open();
    const first = await drawn(app);
    await first.finish(keysOf(first.lists, (item) => rarityOf(item) === 1));
    time.advance(30 * 24 * 60 * 60 * 1000);
    const second = await drawn(app);

    const outcome = await second.finish(keysOf(second.lists, (item) => (rarityOf(item) ?? 9) <= 3));

    expect(outcome).toMatchObject({
      kind: 'counted',
      result: {
        previous: { estimate: 300, total: TOTAL, top: 1, date: '2026-11-25' },
        date: '2026-12-25',
      },
    });
    expect(await app.vocabularySize.last()).toEqual({
      estimate: 1000,
      total: TOTAL,
      top: 3,
      date: '2026-12-25',
    });
  });

  it('has no last result before a first, and tells a watcher of each', async () => {
    const { app } = await open();
    let told = 0;
    app.vocabularySize.watch(() => (told += 1));
    expect(await app.vocabularySize.last()).toBeUndefined();
    const run = await drawn(app);

    await run.finish(keysOf(run.lists, (item) => rarityOf(item) === 1));

    expect(told).toBe(1);
  });

  it('ends a run once: a second finish resolves to the first result', async () => {
    const { app } = await open();
    const run = await drawn(app);

    const once = await run.finish(keysOf(run.lists, (item) => rarityOf(item) === 1));
    const again = await run.finish(keysOf(run.lists, () => true));

    expect(again).toEqual(once);
  });

  it('tells analytics of the rounded estimate and the made-up words tapped', async () => {
    const events: unknown[][] = [];
    const analytics: AnalyticsPort = {
      track: (event, properties) => {
        if (event === 'vocabularySizeFinished') events.push([event, properties]);
      },
      stop: () => undefined,
    };
    const { app } = await open({ analytics });
    const run = await drawn(app);
    const items = run.lists.flat();

    await run.finish([
      ...keysOf(run.lists, (item) => rarityOf(item) === 1),
      ...items
        .filter(isMadeUp)
        .slice(0, 1)
        .map((item) => item.key),
    ]);

    await vi.waitFor(() => {
      expect(events).toEqual([
        ['vocabularySizeFinished', expect.objectContaining({ estimate: 300, madeUpTapped: 1 })],
      ]);
    });
  });
});
