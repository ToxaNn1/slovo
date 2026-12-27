import { describe, expect, it, vi } from 'vitest';

import {
  openComposition,
  type Composition,
  type ContentReadPort,
  type Schedule,
  type UserStatePort,
} from './index';
import { createFakeNotificationScheduler, createMemoryContentPort } from './testing';
import { correction, fakeClock, idiom, testEdition, word, wordIdOf } from './test-support';
import { createMemoryUserStatePort, openUserState } from './user-state/user-state';

const SECOND = 1000;

/** Twenty Words of the Category in the Mix. */
const content = createMemoryContentPort({
  categories: [{ id: 'test', displayName: 'Test', description: 'Test.', tone: 'loud' }],
  words: Array.from({ length: 20 }, (_, index) => word(`w_${String(index).padStart(2, '0')}`)),
});

/**
 * The Core composition of one app run over the records, at 08:00 before the
 * first Notification time, so the Word of the Day is Reserved for 09:00.
 */
async function run({
  records = new Map<string, string>(),
  port = createMemoryUserStatePort(records),
  pack = content,
  categories = ['test'],
  schedule,
  written,
}: {
  records?: Map<string, string>;
  port?: UserStatePort;
  pack?: ContentReadPort;
  /** The Categories in the Mix by default. */
  categories?: readonly string[];
  schedule?: Schedule;
  written?: () => void;
} = {}) {
  const time = fakeClock('2026-10-14T08:00:00+03:00');
  const scheduler = createFakeNotificationScheduler();
  const app = await openComposition({
    content: pack,
    edition: testEdition({
      isFeatureEnabled: () => true,
      userSettingDefaults: {
        notificationTimes: ['09:00', '13:00', '19:00'],
        mix: { categoryIds: categories },
      },
    }),
    userState: await openUserState({ port }),
    clock: time.clock,
    random: { next: () => 0.25 },
    scheduling: {
      scheduler,
      ellipsis: '…',
      titles: ['{word}'],
      farewell: 'Farewell',
      streakWarning: 'Streak warning',
      goalNotMet: 'Goal not met',
      noWordToday: 'No word today',
    },
    ...(schedule === undefined ? {} : { schedule }),
    ...(written === undefined ? {} : { written }),
  });
  return { app, time, scheduler, records };
}

describe('a closed composition', () => {
  it('keeps a write made through it, so the composition open now can read it again, and tells `written` once it is applied', async () => {
    const written = vi.fn();
    const { app, scheduler, records } = await run({ written });
    const plan = scheduler.plan;
    written.mockClear();

    await app.close();
    await app.favorites.add('w_03');

    expect(records.has('favorites.w_03')).toBe(true);
    expect(written).toHaveBeenCalledTimes(1);
    expect(scheduler.plan).toBe(plan);
  });

  it('plans nothing for a card that leaves the screen', async () => {
    const { app, time, scheduler } = await run();
    await app.feed.show(0);
    time.advance(2 * SECOND);
    const plan = scheduler.plan;

    await app.close();
    await app.feed.show(undefined);
    await app.feed.show(1);

    expect(scheduler.plan).toBe(plan);
  });

  it('makes no plan on a new day', async () => {
    const { app, time, scheduler } = await run();
    const plan = scheduler.plan;

    await app.close();
    time.advance(24 * 60 * 60 * SECOND);
    await app.resume();
    await app.notifications.keepTime('word', '11:00');

    expect(scheduler.plan).toBe(plan);
  });

  it('keeps an undo held from before the close, but plans nothing', async () => {
    const { app, scheduler, records } = await run();
    const before = new Map(records);
    const hidden = await app.hide({ kind: 'entry', entryId: 'w_05' });
    const plan = scheduler.plan;

    await app.close();
    await hidden?.undo(app);

    expect([...records.keys()].filter((key) => !before.has(key) && key.includes('w_05'))).toEqual(
      [],
    );
    expect(scheduler.plan).toBe(plan);
  });

  it("stops the Game's tries to plan its offers again", async () => {
    const waiting = new Set<() => void>();
    const schedule: Schedule = (later) => {
      waiting.add(later);
      return () => waiting.delete(later);
    };
    const failing: ContentReadPort = {
      ...content,
      listWords: () => Promise.reject(new Error('The pack failed to read')),
    };
    const { app } = await run({ pack: failing, schedule });
    // The first planning fails and waits a second to try again.
    await app.game.next();
    expect(waiting.size).toBe(1);

    await app.close();
    await app.resume();

    expect(waiting.size).toBe(0);
  });

  it('settles once the writes under way end, and keeps them', async () => {
    const records = new Map<string, string>();
    const memory = createMemoryUserStatePort(records);
    const held: (() => void)[] = [];
    let holding = false;
    const port: UserStatePort = {
      ...memory,
      async write(changes) {
        if (holding) await new Promise<void>((resolve) => held.push(resolve));
        return memory.write(changes);
      },
    };
    const { app } = await run({ records, port });
    holding = true;
    const added = app.favorites.add('w_03');
    await vi.waitFor(() => {
      expect(held).toHaveLength(1);
    });

    let closed = false;
    const closing = app.close().then(() => (closed = true));
    // Every promise the composition started settles meanwhile, but the held write.
    for (let tick = 0; tick < 1_000; tick += 1) await Promise.resolve();
    expect(closed).toBe(false);
    held[0]?.();
    await Promise.all([added, closing]);

    expect(records.has('favorites.w_03')).toBe(true);
  });
});

describe('a hidden Entry', () => {
  it('leaves the Feed, the notification plan and the Game Modes on offer at once', async () => {
    const { app, scheduler } = await run();
    await app.feed.show(0);
    const next = app.feed.cards[1]?.entryId;
    if (next === undefined) throw new Error('No card is ready after the Word of the Day');
    const guessWord = () => app.game.state.modes.find(({ modeId }) => modeId === 'guess-word');
    await vi.waitFor(() => {
      expect(guessWord()).toMatchObject({ canStart: true });
    });
    expect(scheduler.plan?.map(wordIdOf)).toContain(next);

    // Six of the twenty Words hidden leave fewer than the 15 a Game needs.
    const shown = new Set(app.feed.cards.map((card) => card.entryId));
    const others = Array.from({ length: 20 }, (_, index) => `w_${String(index).padStart(2, '0')}`)
      .filter((id) => !shown.has(id))
      .slice(0, 5);
    for (const entryId of [next, ...others]) await app.hide({ kind: 'entry', entryId });

    expect(app.feed.cards.map((card) => card.entryId)).not.toContain(next);
    expect(scheduler.plan?.map(wordIdOf)).not.toContain(next);
    expect(guessWord()).toMatchObject({ canStart: false, refusal: 'too-few-entries' });
  });
});

describe('a change to what is eligible', () => {
  /** Twenty Words, every other one rare and of a second Category. */
  const twoCategories = createMemoryContentPort({
    categories: [
      { id: 'test', displayName: 'Test', description: 'Test.', tone: 'loud' },
      { id: 'rare', displayName: 'Rare', description: 'Rare.', tone: 'loud' },
    ],
    words: Array.from({ length: 20 }, (_, index) =>
      word(
        `w_${String(index).padStart(2, '0')}`,
        index % 2 === 0 ? {} : { categoryId: 'rare', rarity: 5 },
      ),
    ),
  });
  const isRare = (entryId: string | undefined) => Number(entryId?.slice(2)) % 2 === 1;

  /** The Entries of the next cards the Feed adds, read right after the change. */
  async function nextEntries(app: Awaited<ReturnType<typeof run>>['app'], count: number) {
    const ids: (string | undefined)[] = [];
    for (let index = 0; index < count; index += 1) ids.push((await app.feed.next())?.entryId);
    return ids;
  }

  /** The composition with the first card on screen and a rare Word's card ready after it. */
  async function opened() {
    const { app } = await run({ pack: twoCategories, categories: ['test', 'rare'] });
    await app.feed.show(0);
    expect(isRare(app.feed.cards[1]?.entryId)).toBe(true);
    return app;
  }

  it('leaves a Category taken out of the Mix out of the very next cards', async () => {
    const app = await opened();

    await app.hide({ kind: 'category', categoryId: 'rare' });

    expect(app.feed.cards.map((card) => card.entryId).filter(isRare)).toEqual([]);
    const next = await nextEntries(app, 5);
    expect(next).not.toContain(undefined);
    expect(next.filter(isRare)).toEqual([]);
  });

  it('leaves a hidden Entry out of the very next cards', async () => {
    const app = await opened();
    const ready = app.feed.cards[1]?.entryId;
    if (ready === undefined) throw new Error('No card is ready after the first');

    await app.hide({ kind: 'entry', entryId: ready });

    expect(app.feed.cards.map((card) => card.entryId)).not.toContain(ready);
    const next = await nextEntries(app, 5);
    expect(next).not.toContain(undefined);
    expect(next).not.toContain(ready);
  });

  it('leaves the Words above a lowered Rarity Range out of the very next cards', async () => {
    const app = await opened();

    await app.rarityRange.set({ from: 1, to: 4 });

    expect(app.feed.cards.map((card) => card.entryId).filter(isRare)).toEqual([]);
    const next = await nextEntries(app, 5);
    expect(next).not.toContain(undefined);
    expect(next.filter(isRare)).toEqual([]);
  });
});

describe('the Lemmas of the whole pack, read to link Synonyms', () => {
  /** Twenty Words, each with the Lemma of the next one as its Synonym, and how often every Lemma was read. */
  function linkedPack() {
    const id = (index: number) => `w_${String(index % 20).padStart(2, '0')}`;
    const memory = createMemoryContentPort({
      categories: [{ id: 'test', displayName: 'Test', description: 'Test.', tone: 'loud' }],
      words: Array.from({ length: 20 }, (_, index) =>
        word(id(index), { lemma: `lemma ${id(index)}`, synonyms: [`lemma ${id(index + 1)}`] }),
      ),
    });
    const listLemmas = vi.fn(() => memory.listLemmas());
    return { pack: { ...memory, listLemmas }, listLemmas };
  }
  /** Each card of the Feed with whether its Synonyms are linked. */
  const linked = (app: Composition) =>
    app.feed.cards.map((card) =>
      card.kind === 'word'
        ? card.model.synonyms.map(({ wordId }) => wordId !== undefined)
        : undefined,
    );

  it('are not read by a launch, before the onboarding or after it, on a kept place or none', async () => {
    const records = new Map<string, string>();
    const { pack, listLemmas } = linkedPack();
    const first = await run({ records, pack });
    expect(first.app.onboarding.state.status).toBe('open');
    expect(listLemmas).not.toHaveBeenCalled();
    await first.app.onboarding.finish();
    await first.app.close();

    const second = await run({ records, pack });
    expect(second.app.onboarding.state.status).toBe('finished');
    expect(second.app.feed.cards).not.toHaveLength(0);
    expect(listLemmas).not.toHaveBeenCalled();
    // Past the day's Feed Notices, which keep no place, to an Entry's card.
    for (const position of [0, 1, 2, 3, 4]) await second.app.feed.show(position);
    await second.app.close();
    listLemmas.mockClear();

    const third = await run({ records, pack });
    expect(third.app.feed.startPosition).toBeGreaterThan(0);
    expect(listLemmas).not.toHaveBeenCalled();
  });

  it('are read once the Feed is on screen, which links the cards it opened on in their places', async () => {
    const { pack, listLemmas } = linkedPack();
    const { app } = await run({ pack });
    const opened = app.feed.cards.map(({ entryId }) => entryId);
    expect(linked(app)).toEqual(opened.map(() => [false]));
    const told = vi.fn();
    app.feed.subscribe(told);

    await app.feed.show(0);

    expect(app.feed.cards.slice(0, opened.length).map(({ entryId }) => entryId)).toEqual(opened);
    expect(app.feed.position).toBe(0);
    expect(linked(app)).toEqual(app.feed.cards.map(() => [true]));
    expect(told).toHaveBeenCalled();
    expect(listLemmas).toHaveBeenCalledTimes(1);
  });

  it('are read again on the next report of the Feed when their read failed', async () => {
    const { pack, listLemmas } = linkedPack();
    listLemmas.mockRejectedValue(new Error('The pack failed to read'));
    const { app } = await run({ pack });
    await expect(app.feed.show(0)).rejects.toThrow('The pack failed to read');
    listLemmas.mockReset();
    listLemmas.mockImplementation(() => pack.listWords());

    await app.feed.show(0);

    expect(linked(app)).toEqual(app.feed.cards.map(() => [true]));
  });
});

describe("today's Word of the Day after the onboarding's Rarity Test", () => {
  /** Twenty Words, the even ones of rarity 3 and the odd ones of rarity 1. */
  const twoRarities = createMemoryContentPort({
    categories: [{ id: 'test', displayName: 'Test', description: 'Test.', tone: 'loud' }],
    words: Array.from({ length: 20 }, (_, index) =>
      word(`w_${String(index).padStart(2, '0')}`, { rarity: index % 2 === 0 ? 3 : 1 }),
    ),
  });

  /** The Word of the Day the Dashboard's hero shows. */
  function heroOf(app: Composition) {
    const block = app.dashboard.blocks.find((each) => each.kind === 'wordOfTheDay');
    if (block?.kind !== 'wordOfTheDay') throw new Error('The Dashboard has no hero');
    return block.hero;
  }

  /**
   * The onboarding up to its first Word, taken with «Беру!», then a Rarity
   * Test whose answers put the first Word above the Rarity Range.
   */
  async function onboarded(records: Map<string, string>) {
    const { app } = await run({ records, pack: twoRarities });
    const first = heroOf(app).wordId;
    expect(Number(first.slice(2)) % 2).toBe(0);
    while (app.onboarding.state.status === 'open') {
      const { kind } = app.onboarding.state.step;
      await app.onboarding.next();
      if (kind === 'firstWord') break;
    }
    await app.rarityTest.apply([
      { rarity: 1, known: true },
      { rarity: 3, known: false },
    ]);
    await app.onboarding.finish();
    return { app, first };
  }

  it("stays the day's in the hero, the Feed and the landing, once its card was Seen", async () => {
    const { app, first } = await onboarded(new Map());

    await app.dashboard.reveal();

    expect(heroOf(app)).toMatchObject({ state: 'revealed', wordId: first });
    const landed = app.feed.landOnWordOfTheDay();
    expect(landed).toBeDefined();
    expect(app.feed.cards[landed ?? -1]?.entryId).toBe(first);
    expect(app.feed.cards[0]?.entryId).toBe(first);
  });

  // Owner, QA 10.12: the Word of the Day is pinned for the whole day, revealed or not.
  it("stays the day's, not yet revealed, when the Rarity Range narrows, also after a relaunch", async () => {
    const records = new Map<string, string>();
    const { app } = await run({ records, pack: twoRarities });
    const first = heroOf(app);
    expect(first.state).not.toBe('revealed');
    expect(Number(first.wordId.slice(2)) % 2).toBe(0);

    await app.rarityTest.apply([
      { rarity: 1, known: true },
      { rarity: 3, known: false },
    ]);

    expect(heroOf(app)).toMatchObject({ state: first.state, wordId: first.wordId });
    expect(app.feed.cards[0]?.entryId).toBe(first.wordId);
    const landed = app.feed.landOnWordOfTheDay();
    expect(app.feed.cards[landed ?? -1]?.entryId).toBe(first.wordId);

    const { app: reopened } = await run({ records, pack: twoRarities });
    expect(heroOf(reopened).wordId).toBe(first.wordId);
    expect(reopened.feed.cards[0]?.entryId).toBe(first.wordId);
    await reopened.dashboard.reveal();
    expect(heroOf(reopened)).toMatchObject({ state: 'revealed', wordId: first.wordId });
  });

  it("stays the day's when the app reopens the same local day", async () => {
    const records = new Map<string, string>();
    const { app: before, first } = await onboarded(records);
    await before.feed.show(0);
    await before.feed.show(undefined);

    const { app } = await run({ records, pack: twoRarities });

    expect(heroOf(app)).toMatchObject({ state: 'revealed', wordId: first });
    const landed = app.feed.landOnWordOfTheDay();
    expect(app.feed.cards[landed ?? -1]?.entryId).toBe(first);
  });
});

describe('eligibility held while the reader changes the Mix tap by tap', () => {
  /** Twenty Words of two Categories, every other one of the second, both in the Mix. */
  const twoCategories = createMemoryContentPort({
    categories: [
      { id: 'test', displayName: 'Test', description: 'Test.', tone: 'loud' },
      { id: 'more', displayName: 'More', description: 'More.', tone: 'loud' },
    ],
    words: Array.from({ length: 20 }, (_, index) =>
      word(`w_${String(index).padStart(2, '0')}`, index % 2 === 0 ? {} : { categoryId: 'more' }),
    ),
  });
  const inMore = (entryId: string | undefined) => Number(entryId?.slice(2)) % 2 === 1;
  const guessWord = (app: Composition) =>
    app.game.state.modes.find(({ modeId }) => modeId === 'guess-word');

  async function opened() {
    const { app, scheduler } = await run({ pack: twoCategories, categories: ['test', 'more'] });
    await app.feed.show(0);
    await vi.waitFor(() => {
      expect(guessWord(app)).toMatchObject({ canStart: true });
    });
    expect(scheduler.plan?.map(wordIdOf).some(inMore)).toBe(true);
    return { app, scheduler };
  }

  it('changes the Mix at once and has the Feed, the plan and the Game follow on release', async () => {
    const { app, scheduler } = await opened();
    const cards = app.feed.cards.map((card) => card.entryId);
    const plan = scheduler.plan;

    const release = app.chosenMix.enter();
    await app.mix.takeOut('more');

    expect(app.mix.state.categoryIds).toEqual(['test']);
    expect(app.feed.cards.map((card) => card.entryId)).toEqual(cards);
    expect(scheduler.plan).toBe(plan);
    expect(guessWord(app)).toMatchObject({ canStart: true });

    await release();

    expect(
      app.feed.cards
        .map((card) => card.entryId)
        .slice(1)
        .filter(inMore),
    ).toEqual([]);
    expect(scheduler.plan?.map(wordIdOf).filter(inMore)).toEqual([]);
    expect(guessWord(app)).toMatchObject({ canStart: false, refusal: 'too-few-entries' });
  });

  it('follows the last of many changes once, and nothing when they came back to where they were', async () => {
    const { app, scheduler } = await opened();
    const release = app.chosenMix.enter();
    await app.mix.takeOut('more');
    await app.mix.putBack('more');
    await app.mix.takeOut('more');
    await release();
    expect(scheduler.plan?.map(wordIdOf).filter(inMore)).toEqual([]);

    const plan = scheduler.plan;
    const again = app.chosenMix.enter();
    await again();
    expect(scheduler.plan).toBe(plan);
  });

  it('holds a hide and a Rarity Range change too, and follows each change once all holds are released', async () => {
    const { app, scheduler } = await opened();
    const first = app.chosenMix.enter();
    const second = app.chosenMix.enter();
    const ready = app.feed.cards[1]?.entryId;
    if (ready === undefined) throw new Error('No card is ready after the first');
    await app.hide({ kind: 'entry', entryId: ready });
    await app.rarityRange.set({ from: 2, to: 5 });

    await first();
    await first();
    expect(app.feed.cards.map((card) => card.entryId)).toContain(ready);

    await second();
    expect(app.feed.cards.map((card) => card.entryId)).not.toContain(ready);
    expect(scheduler.plan?.map(wordIdOf)).not.toContain(ready);
  });

  it('follows the Categories chosen on «Теми» only once the reader leaves, after the choices still waiting are kept', async () => {
    const runs: (() => void)[] = [];
    const { app, scheduler } = await run({
      pack: twoCategories,
      categories: ['test', 'more'],
      schedule: (each) => {
        runs.push(each);
        return () => undefined;
      },
    });
    await app.feed.show(0);
    await vi.waitFor(() => {
      expect(scheduler.plan?.map(wordIdOf).some(inMore)).toBe(true);
    });
    const plan = scheduler.plan;
    const leave = app.chosenMix.enter();

    const settledTaps = app.chosenMix.chooseCategories(['test'], false);
    runs.splice(0).forEach((each) => {
      each();
    });
    await settledTaps;
    expect(app.mix.state.categoryIds).toEqual(['more']);
    expect(scheduler.plan).toBe(plan);

    void app.chosenMix.chooseCategories(['more'], false);
    void app.chosenMix.chooseCategories(['test'], true);
    await leave();

    expect(app.mix.state.categoryIds).toEqual(['test']);
    expect(scheduler.plan?.map(wordIdOf).filter(inMore)).toEqual([]);
  });

  it('follows each change at once again after release', async () => {
    const { app, scheduler } = await opened();
    await app.chosenMix.enter()();

    await app.mix.takeOut('more');

    expect(scheduler.plan?.map(wordIdOf).filter(inMore)).toEqual([]);
  });
});

describe('an Entry opened by id', () => {
  /** A pack with a Word, a Synonym Row that links it as a member and a Tip. */
  const withRowAndTip = createMemoryContentPort({
    categories: [{ id: 'test', displayName: 'Test', description: 'Test.', tone: 'loud' }],
    words: [word('w_ity'), word('w_prostuvaty')],
    synonymRows: [
      {
        kind: 'synonymRow',
        id: 'r_ity',
        dominant: { text: 'іти', stress: [2], wordId: 'w_ity' },
        meaning: 'Рухатися пішки.',
        members: [
          { text: 'простувати', stress: [7], wordId: 'w_prostuvaty' },
          { text: 'чимчикувати', stress: [4] },
          { text: 'шкандибати', stress: [7] },
          { text: 'дибати', stress: [1] },
          { text: 'чалапати', stress: [3] },
        ],
        sources: [{ title: 'Test source' }],
        retired: false,
      },
    ],
    tips: [
      {
        kind: 'tip',
        id: 't_kotrahodyna',
        title: 'Котра година?',
        nonStandardForm: 'Скільки час?',
        standardForm: 'Котра година?',
        explanation: 'Про час питають «котра година».',
        sources: [{ title: 'Test source' }],
        gameQuestion: {
          prompt: 'Як запитати про час?',
          rightAnswer: 'Котра година?',
          wrongAnswers: ['Скільки час?', 'Скільки годин?', 'Який час?'],
        },
        retired: false,
      },
    ],
  });

  it('opens the Synonym Row a Word card links back to, as its Feed card shows it', async () => {
    const { app } = await run({ pack: withRowAndTip });

    const wordCard = await app.entryCard('w_prostuvaty');
    const rowId = wordCard?.kind === 'word' ? wordCard.model.synonymRow?.synonymRowId : undefined;

    expect(rowId).toBe('r_ity');
    expect(await app.entryCard(rowId ?? '')).toMatchObject({
      kind: 'synonymRow',
      entryId: 'r_ity',
      model: { synonymRowId: 'r_ity', dominant: { text: 'іти́', wordId: 'w_ity' } },
    });
  });

  it('opens a Tip by its id', async () => {
    const { app } = await run({ pack: withRowAndTip });

    expect(await app.entryCard('t_kotrahodyna')).toMatchObject({
      kind: 'tip',
      entryId: 't_kotrahodyna',
    });
  });
});

describe('the undo of a toast', () => {
  /** The composition of the same app run opened again over the records, the one before closed. */
  async function reopen(before: Awaited<ReturnType<typeof run>>) {
    const { app } = await run({ records: before.records });
    await before.app.close();
    return app;
  }

  /**
   * What the user keeps, the Notification plan aside: the plan is made again
   * after each change of what is eligible, as of the time it is made.
   */
  const kept = (records: ReadonlyMap<string, string>) =>
    new Map([...records].filter(([key]) => !key.startsWith('notifications.plan.')));

  it('takes a hide of an Entry back to exactly the records before', async () => {
    const { app, records } = await run();
    const before = kept(records);
    const hidden = await app.hide({ kind: 'entry', entryId: 'w_05' });
    expect(kept(records)).not.toEqual(before);

    await hidden?.undo(app);

    expect(kept(records)).toEqual(before);
    expect(app.hiddenEntries.has('w_05')).toBe(false);
  });

  it('takes a hide back in the composition open at the tap, after a reopen', async () => {
    const before = await run({ categories: ['test', 'other'] });
    const keptBefore = kept(before.records);
    const entry = await before.app.hide({ kind: 'entry', entryId: 'w_05' });
    const category = await before.app.hide({ kind: 'category', categoryId: 'test' });
    const after = await reopen(before);

    await category?.undo(after);
    await entry?.undo(after);

    expect(kept(before.records)).toEqual(keptBefore);
    expect(after.hiddenEntries.list).toEqual([]);
    expect(after.mix.state.hiddenCategories).toEqual([]);
  });

  it('takes a restore back in the composition open at the tap, after a reopen: the Entry is hidden again at its old place', async () => {
    const before = await run();
    await before.app.hide({ kind: 'entry', entryId: 'w_01' });
    before.time.advance(60 * SECOND);
    await before.app.hide({ kind: 'entry', entryId: 'w_02' });
    before.time.advance(60 * SECOND);
    await before.app.hide({ kind: 'entry', entryId: 'w_03' });
    const keptBefore = kept(before.records);
    const hiddenList = before.app.hiddenEntries.list;
    const restored = await before.app.unhide({ kind: 'entry', entryId: 'w_02' });
    const after = await reopen(before);
    before.time.advance(60 * SECOND);

    await restored?.undo(after);

    expect(kept(before.records)).toEqual(keptBefore);
    expect(after.hiddenEntries.list).toEqual(hiddenList);
  });

  it('takes a set Knowledge Mark back to exactly the records before', async () => {
    const { app, records } = await run();
    await app.knowledge.set('w_04', 'unknown');
    const before = kept(records);
    await app.knowledge.set('w_04', 'known');
    expect(kept(records)).not.toEqual(before);

    await app.knowledge.undo();

    expect(kept(records)).toEqual(before);
    expect(app.knowledge.state.shown.get('w_04')).toBe('unknown');
  });
});

describe('a Game Mode that depends on another Feature Switch', () => {
  const pack = createMemoryContentPort({
    categories: [{ id: 'test', displayName: 'Test', description: 'Test.', tone: 'loud' }],
    words: Array.from({ length: 20 }, (_, index) => word(`w_${String(index).padStart(2, '0')}`)),
    corrections: Array.from({ length: 20 }, (_, index) => correction(`c_${String(index)}`)),
    idioms: Array.from({ length: 20 }, (_, index) => idiom(`i_${String(index)}`)),
  });

  /** The ids of the Game Modes on offer with every Feature Switch on but those turned off. */
  async function modesOffered(off: readonly string[]) {
    const app = await openComposition({
      content: pack,
      edition: testEdition({ isFeatureEnabled: (feature) => !off.includes(feature) }),
      userState: await openUserState({ port: createMemoryUserStatePort(new Map()) }),
      clock: fakeClock('2026-10-14T08:00:00+03:00').clock,
      random: { next: () => 0.25 },
    });
    return app.game.state.modes.map(({ modeId }) => modeId);
  }

  it.each([
    ['survival', 'gameSurvival', 'corrections'],
    ['anglicism', 'gameAnglicism', 'corrections'],
    ['type-word', 'gameTypeWord', 'corrections'],
    ['correction', 'gameCorrection', 'corrections'],
    ['idiom-meaning', 'gameIdiomMeaning', 'idioms'],
    ['build-idiom', 'gameBuildIdiom', 'idioms'],
  ] as const)(
    'offers %s only while %s, %s and the Game are all on',
    async (modeId, own, dependency) => {
      const switches = [own, dependency, 'game'];
      // Every combination of the three switches off.
      for (let combination = 0; combination < 8; combination += 1) {
        const off = switches.filter((_, index) => (combination & (1 << index)) !== 0);

        expect((await modesOffered(off)).includes(modeId)).toBe(off.length === 0);
      }
    },
  );

  it.each([
    ['word-definition', 'gameWordDefinition'],
    ['synonyms', 'gameSynonyms'],
    ['fill-gap', 'gameFillGap'],
  ] as const)('offers %s only while %s and the Game are both on', async (modeId, own) => {
    expect(await modesOffered([])).toContain(modeId);
    expect(await modesOffered([own])).not.toContain(modeId);
    expect(await modesOffered(['game'])).not.toContain(modeId);
    expect(await modesOffered(['corrections', 'idioms'])).toContain(modeId);
  });

  it('keeps the Game Modes that ask Words on offer with Corrections and Idioms off', async () => {
    const offered = await modesOffered(['corrections', 'idioms']);

    expect(offered).toContain('guess-word');
    expect(offered).not.toContain('survival');
    expect(offered).not.toContain('build-idiom');
  });
});
