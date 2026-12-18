import { describe, expect, it, vi } from 'vitest';

import { openComposition, type Composition } from '../index';
import type { Schedule } from '../ports';
import { createMemoryContentPort } from '../testing';
import type { Category } from '@slovo/contracts';
import { correction, fakeClock, testEdition, word } from '../test-support';
import { createMemoryUserStatePort, openUserState } from '../user-state/user-state';

const category = (id: string): Category => ({
  id,
  displayName: id,
  description: `${id}.`,
  tone: 'loud',
});

const content = createMemoryContentPort({
  categories: [category('body'), category('mind'), category('home')],
  words: ['body', 'mind', 'home'].map((id) => word(`w_${id}`, { categoryId: id })),
  correctionCategories: [category('work'), category('shop')],
  corrections: [
    correction('c_work', { categoryId: 'work' }),
    correction('c_shop', { categoryId: 'shop' }),
  ],
});

/** A Schedule whose runs wait until the test lets the time pass. */
function fakeSchedule() {
  const waiting = new Map<object, { run: () => void; delay: number }>();
  const schedule: Schedule = (run, delay) => {
    const turn = {};
    waiting.set(turn, { run, delay });
    return () => waiting.delete(turn);
  };
  return {
    schedule,
    /** The delays of the runs waiting. */
    delays: () => [...waiting.values()].map(({ delay }) => delay),
    /** Runs every run waiting, as the time passing their delay would. */
    pass: async () => {
      const due = [...waiting.values()];
      waiting.clear();
      for (const { run } of due) run();
      await settled();
    },
  };
}

/** Lets the writes and the changes under way end. */
async function settled() {
  for (let turn = 0; turn < 100; turn += 1) await Promise.resolve();
}

/**
 * The composition over a user state whose writes the test can hold or fail,
 * the Categories of Words `inMix` in the Mix, with the Schedule given.
 */
async function open({
  inMix = ['body', 'mind', 'home'],
  schedule,
}: { inMix?: readonly string[]; schedule?: Schedule } = {}) {
  const userState = await openUserState({ port: createMemoryUserStatePort() });
  const writes = { held: [] as (() => void)[], holding: false, failing: false, count: 0 };
  const app: Composition = await openComposition({
    content,
    edition: testEdition({
      isFeatureEnabled: (feature) => feature === 'corrections' || feature === 'mixKindWeights',
      userSettingDefaults: { mix: { categoryIds: inMix } },
    }),
    userState: {
      ...userState,
      write: async (changes) => {
        writes.count += 1;
        if (writes.failing) throw new Error('The disk is full');
        if (writes.holding) {
          await new Promise<void>((resolve) => writes.held.push(resolve));
        }
        await userState.write(changes);
      },
    },
    clock: fakeClock().clock,
    random: { next: () => 0.25 },
    ...(schedule === undefined ? {} : { schedule }),
  });
  const told = vi.fn();
  app.mix.subscribe(told);
  writes.count = 0;
  return { app, writes, told };
}

/**
 * Lets the first write, held, through, then each change land in turn,
 * checking what «Теми» shows after each one.
 */
async function letWritesLand(
  writes: { held: (() => void)[]; holding: boolean },
  changes: readonly Promise<void>[],
  check: () => void,
) {
  await settled();
  expect(writes.held).toHaveLength(1);
  writes.holding = false;
  writes.held.splice(0).forEach((write) => {
    write();
  });
  for (const change of changes) {
    await change;
    check();
  }
}

/** Where each Category of Words stands on «Теми», by id. */
const places = (app: Composition) =>
  Object.fromEntries(
    app.chosenMix.screen.categories.map(({ category: { id }, place }) => [id, place]),
  );

/** The kind of Entry's choice as «Теми» shows it: out, in, or in at its weight. */
const kindShown = (app: Composition, kind: 'correction') => {
  const { kinds, kindWeights } = app.chosenMix.screen;
  if (kinds.find(({ entryKind }) => entryKind === kind)?.on !== true) return 'off';
  return kindWeights?.[kind] ?? 'on';
};

describe('the Categories of Words chosen on «Теми»', () => {
  it('stand at once, and the Mix keeps them once the taps settle', async () => {
    const time = fakeSchedule();
    const { app, told } = await open({ schedule: time.schedule });

    void app.chosenMix.chooseCategories(['mind'], false);

    expect(places(app)).toEqual({ body: 'in', mind: 'out', home: 'in' });
    expect(app.mix.state.categoryIds).toContain('mind');
    expect(time.delays()).toEqual([600]);
    await time.pass();
    expect(told).toHaveBeenCalledTimes(1);
    expect(app.mix.state.categoryIds).toEqual(['body', 'home']);
    expect(places(app)).toEqual({ body: 'in', mind: 'out', home: 'in' });
  });

  it('tell the screen at each choice, before the Mix keeps it', async () => {
    const time = fakeSchedule();
    const { app } = await open({ schedule: time.schedule });
    const before = app.chosenMix.screen;
    const told: (typeof before)[] = [];
    app.chosenMix.subscribe(() => told.push(app.chosenMix.screen));

    void app.chosenMix.chooseCategories(['mind'], false);

    expect(told).toHaveLength(1);
    expect(told[0]).not.toBe(before);
    expect(told[0]?.categories.find(({ category }) => category.id === 'mind')?.place).toBe('out');
    // The same screen until the next change, as a store's snapshot must be.
    expect(app.chosenMix.screen).toBe(told[0]);
    expect(app.mix.state.categoryIds).toContain('mind');
  });

  it('keep quick taps on several Categories in one change of the Mix', async () => {
    const time = fakeSchedule();
    const { app, told, writes } = await open({ schedule: time.schedule });

    void app.chosenMix.chooseCategories(['mind'], false);
    void app.chosenMix.chooseCategories(['mind'], true);
    void app.chosenMix.chooseCategories(['body'], false);
    expect(app.mix.state.categoryIds).toEqual(['body', 'mind', 'home']);
    expect(time.delays()).toEqual([600]);
    await time.pass();

    expect(told).toHaveBeenCalledTimes(1);
    expect(writes.count).toBe(1);
    expect(app.mix.state.categoryIds).toEqual(['mind', 'home']);
    expect(places(app)).toEqual({ body: 'out', mind: 'in', home: 'in' });
  });

  it('change nothing in the Mix for a Category taken out and quickly put back', async () => {
    const time = fakeSchedule();
    const { app, told, writes } = await open({ schedule: time.schedule });

    void app.chosenMix.chooseCategories(['mind'], false);
    void app.chosenMix.chooseCategories(['mind'], true);
    await time.pass();

    expect(told).not.toHaveBeenCalled();
    expect(writes.count).toBe(0);
    expect(places(app)).toEqual({ body: 'in', mind: 'in', home: 'in' });
  });

  it('end on the last tap of a Category', async () => {
    const time = fakeSchedule();
    const { app } = await open({ schedule: time.schedule });

    void app.chosenMix.chooseCategories(['mind'], false);
    void app.chosenMix.chooseCategories(['mind'], true);
    void app.chosenMix.chooseCategories(['mind'], false);
    await time.pass();

    expect(app.mix.state.categoryIds).toEqual(['body', 'home']);
  });

  it('put in before they take out, so taking out never meets a last Category the same taps put back', async () => {
    const time = fakeSchedule();
    const { app } = await open({ inMix: ['body'], schedule: time.schedule });

    void app.chosenMix.chooseCategories(['body'], false);
    void app.chosenMix.chooseCategories(['home'], true);
    expect(places(app)).toEqual({ body: 'out', mind: 'out', home: 'last' });
    await time.pass();

    expect(app.mix.state.categoryIds).toEqual(['home']);
    expect(places(app)).toEqual({ body: 'out', mind: 'out', home: 'last' });
  });

  it('show the last Category shown in as the last, which takes no tap', async () => {
    const time = fakeSchedule();
    const { app } = await open({ inMix: ['body', 'mind'], schedule: time.schedule });

    void app.chosenMix.chooseCategories(['mind'], false);

    expect(places(app)).toEqual({ body: 'last', mind: 'out', home: 'out' });
    expect(app.chosenMix.screen.allOn).toBe(false);
  });

  it('show a group taken out as chosen while its change is written, and as kept after', async () => {
    const time = fakeSchedule();
    const { app, writes } = await open({ schedule: time.schedule });
    writes.holding = true;

    void app.chosenMix.chooseCategories(['body', 'mind'], false);
    await time.pass();
    expect(app.mix.state.categoryIds).toEqual(['body', 'mind', 'home']);
    expect(places(app)).toEqual({ body: 'out', mind: 'out', home: 'last' });

    await settled();
    writes.holding = false;
    writes.held.forEach((write) => {
      write();
    });
    await settled();
    expect(app.mix.state.categoryIds).toEqual(['home']);
    expect(places(app)).toEqual({ body: 'out', mind: 'out', home: 'last' });
  });

  it('show a choice tapped again while its change is written until the tap after it is kept', async () => {
    const time = fakeSchedule();
    const { app, writes } = await open({ schedule: time.schedule });
    writes.holding = true;
    void app.chosenMix.chooseCategories(['mind'], false);
    await time.pass();

    void app.chosenMix.chooseCategories(['mind'], true);
    writes.held.splice(0).forEach((write) => {
      write();
    });
    await settled();
    expect(app.mix.state.categoryIds).toEqual(['body', 'home']);
    expect(places(app)['mind']).toBe('in');

    await settled();
    writes.holding = false;
    await time.pass();
    expect(app.mix.state.categoryIds).toEqual(['body', 'mind', 'home']);
    expect(places(app)['mind']).toBe('in');
  });

  it('go back to the Mix as it was when the change cannot be kept, and say so', async () => {
    const time = fakeSchedule();
    const { app, writes } = await open({ schedule: time.schedule });
    writes.failing = true;

    const kept = app.chosenMix.chooseCategories(['mind'], false);
    await time.pass();

    await expect(kept).rejects.toThrow('The disk is full');
    expect(app.mix.state.categoryIds).toEqual(['body', 'mind', 'home']);
    expect(places(app)['mind']).toBe('in');
  });

  it('say once that a change carrying several taps could not be kept', async () => {
    const time = fakeSchedule();
    const { app, writes } = await open({ schedule: time.schedule });
    writes.failing = true;
    const failures: unknown[] = [];

    for (const [id, inMix] of [
      ['mind', false],
      ['home', false],
      ['mind', true],
    ] as const) {
      app.chosenMix.chooseCategories([id], inMix).catch((error: unknown) => failures.push(error));
    }
    await time.pass();

    expect(failures).toHaveLength(1);
    expect(app.mix.state.categoryIds).toEqual(['body', 'mind', 'home']);
  });

  it('settle a choice of no Categories at once, changing nothing in the Mix', async () => {
    const time = fakeSchedule();
    const { app, told } = await open({ schedule: time.schedule });
    let kept = false;

    void app.chosenMix.chooseCategories([], false).then(() => {
      kept = true;
    });
    await time.pass();

    expect(kept).toBe(true);
    expect(told).not.toHaveBeenCalled();
    expect(app.mix.state.categoryIds).toEqual(['body', 'mind', 'home']);
  });

  it('are kept at once without a Schedule', async () => {
    const { app } = await open();

    await app.chosenMix.chooseCategories(['mind'], false);

    expect(app.mix.state.categoryIds).toEqual(['body', 'home']);
  });
});

describe('a kind of Entry chosen on «Теми»', () => {
  it('stands at once and is kept at once', async () => {
    const { app, writes } = await open();
    writes.holding = true;

    void app.chosenMix.chooseKind('correction', 'more');
    expect(kindShown(app, 'correction')).toBe('more');

    await settled();
    writes.holding = false;
    writes.held.forEach((write) => {
      write();
    });
    await settled();
    expect(app.mix.state.kindWeights.correction).toBe('more');
    expect(kindShown(app, 'correction')).toBe('more');
  });

  it('ends on the last tap: Менше → Помірно → Вимк → Помірно', async () => {
    const { app, writes } = await open();
    writes.holding = true;

    const changes = (['less', 'normal', 'off', 'normal'] as const).map((choice) => {
      const change = app.chosenMix.chooseKind('correction', choice);
      expect(kindShown(app, 'correction')).toBe(choice);
      return change;
    });
    await letWritesLand(writes, changes, () => {
      expect(kindShown(app, 'correction')).toBe('normal');
    });

    expect(app.mix.state.kinds.correction).toBe(true);
    expect(app.mix.state.kindWeights.correction).toBe('normal');
  });

  it('ends on the last tap: Вимк → Більше → Менше → Більше', async () => {
    const { app, writes } = await open();
    writes.holding = true;

    const changes = (['off', 'more', 'less', 'more'] as const).map((choice) =>
      app.chosenMix.chooseKind('correction', choice),
    );
    expect(kindShown(app, 'correction')).toBe('more');
    await letWritesLand(writes, changes, () => {
      expect(kindShown(app, 'correction')).toBe('more');
    });

    expect(app.mix.state.kinds.correction).toBe(true);
    expect(app.mix.state.kindWeights.correction).toBe('more');
  });

  it('goes back to the Mix as it was when its change cannot be kept', async () => {
    const { app, writes } = await open();
    writes.failing = true;

    await expect(app.chosenMix.chooseKind('correction', 'off')).rejects.toThrow('The disk is full');

    expect(kindShown(app, 'correction')).toBe('normal');
  });
});

describe('the other choices on «Теми»', () => {
  it('take a Category of Corrections out and put it back at once', async () => {
    const { app } = await open();

    await app.chosenMix.chooseCorrectionCategory('work', false);
    expect(app.chosenMix.screen.correctionCategories?.map(({ place }) => place)).toEqual([
      'out',
      'last',
    ]);
    await app.chosenMix.chooseCorrectionCategory('work', true);
    expect(app.mix.state.correctionCategories.categoryIds).toEqual(['work', 'shop']);
  });

  it('show a Category of Corrections chosen out at once, before the Mix keeps it', async () => {
    const { app, writes } = await open();
    writes.holding = true;

    const change = app.chosenMix.chooseCorrectionCategory('work', false);

    expect(app.chosenMix.screen.correctionCategories?.map(({ place }) => place)).toEqual([
      'out',
      'last',
    ]);
    expect(app.mix.state.correctionCategories.categoryIds).toEqual(['work', 'shop']);
    await letWritesLand(writes, [change], () => {
      expect(app.mix.state.correctionCategories.categoryIds).toEqual(['shop']);
    });
    expect(app.chosenMix.categoryPlace('correction', 'work')).toBe('out');
  });

  it('show a Category of Corrections as it was when its change cannot be kept', async () => {
    const { app, writes } = await open();
    writes.failing = true;

    await expect(app.chosenMix.chooseCorrectionCategory('work', false)).rejects.toThrow();

    expect(app.chosenMix.categoryPlace('correction', 'work')).toBe('in');
  });

  it('set how often the Quick Question comes', async () => {
    const { app } = await open();

    await app.chosenMix.chooseQuickQuestionEvery(20);

    expect(app.chosenMix.screen.quickQuestionEvery).toBe(20);
    expect(app.mix.state.quickQuestionEvery).toBe(20);
  });
});

describe('a Category toggled on its own screen', () => {
  it('stands at once as chosen, and a Category of Words waits for the taps to settle', async () => {
    const time = fakeSchedule();
    const { app } = await open({ schedule: time.schedule });

    void app.chosenMix.chooseCategory('word', 'mind', false);

    expect(app.chosenMix.categoryPlace('word', 'mind')).toBe('out');
    expect(app.mix.state.categoryIds).toContain('mind');
    expect(time.delays()).toEqual([600]);
    await time.pass();
    expect(app.mix.state.categoryIds).toEqual(['body', 'home']);
    expect(app.chosenMix.categoryPlace('word', 'mind')).toBe('out');
  });

  it('shows the one Category left in as the last before the Mix keeps the taps', async () => {
    const time = fakeSchedule();
    const { app } = await open({ inMix: ['body', 'mind'], schedule: time.schedule });

    void app.chosenMix.chooseCategory('word', 'body', false);

    expect(app.chosenMix.categoryPlace('word', 'mind')).toBe('last');
    expect(app.mix.state.lastCategoryId).toBeUndefined();
  });

  it('puts a Category of Corrections out through the same call', async () => {
    const { app } = await open();

    await app.chosenMix.chooseCategory('correction', 'work', false);

    expect(app.mix.state.correctionCategories.categoryIds).toEqual(['shop']);
    expect(app.chosenMix.categoryPlace('correction', 'shop')).toBe('last');
  });

  it('has no place for a Category the list does not have', async () => {
    const { app } = await open();

    expect(app.chosenMix.categoryPlace('word', 'work')).toBeUndefined();
    expect(app.chosenMix.categoryPlace('correction', 'nowhere')).toBeUndefined();
  });
});

describe('leaving «Теми»', () => {
  it('keeps the choices still waiting at once, without waiting for the taps to settle', async () => {
    const time = fakeSchedule();
    const { app } = await open({ schedule: time.schedule });
    const leave = app.chosenMix.enter();

    void app.chosenMix.chooseCategories(['mind'], false);
    await leave();

    expect(app.mix.state.categoryIds).toEqual(['body', 'home']);
    expect(time.delays()).toEqual([]);
  });
});
