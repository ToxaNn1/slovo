import { describe, expect, it } from 'vitest';

import { type Clock, type Random, type UserStatePort } from '../index';
import { openCycle, type Cycle } from './cycle';
import { openWordOfTheDay, type WordOfTheDay } from './word-of-the-day';
import { fakeClock, randomOf, randomSequence, word } from '../test-support';
import { createMemoryUserStatePort, openUserState } from '../user-state/user-state';

const wordIds = Array.from({ length: 10 }, (_, index) => `w_${String(index)}`);
const correctionIds = ['c_0', 'c_1', 'c_2'];

/** One app run over the given records: the user state survives between runs. */
async function open({
  records = new Map<string, string>(),
  port = createMemoryUserStatePort(records),
  clock = fakeClock('2026-10-11T09:00:00+03:00').clock,
  random = randomOf(0.25),
  words = wordIds,
  corrections = [],
  idioms = [],
  synonymRows = [],
  tips = [],
}: {
  records?: Map<string, string>;
  port?: UserStatePort;
  clock?: Clock;
  random?: Random;
  words?: readonly string[];
  corrections?: readonly string[];
  idioms?: readonly string[];
  synonymRows?: readonly string[];
  tips?: readonly string[];
} = {}): Promise<{
  cycle: Cycle;
  wordOfTheDay: WordOfTheDay;
  keepSeen(id: string): Promise<void>;
}> {
  const userState = await openUserState({ port });
  const cycle = await openCycle({
    entries: {
      eligible: () => Promise.resolve({ words, corrections, idioms, synonymRows, tips }),
    },
    userState,
    random,
    starterWords: [],
  });
  const wordOfTheDay = await openWordOfTheDay({
    cycle,
    entries: { eligibleWordsOfAnyRarity: () => Promise.resolve([]) },
    userState,
    clock,
  });
  return {
    cycle,
    wordOfTheDay,
    async keepSeen(id) {
      const change = cycle.markSeen(id);
      await userState.write(change.changes);
      change.commit();
    },
  };
}

/** Today's Word of the Day on the given morning, Seen once chosen. */
async function readOn(
  records: Map<string, string>,
  day: number,
  others: {
    corrections?: readonly string[];
    idioms?: readonly string[];
    synonymRows?: readonly string[];
    tips?: readonly string[];
  } = {},
) {
  const clock = fakeClock(`2026-10-${String(day)}T09:00:00+03:00`).clock;
  const run = await open({ records, clock, ...others });
  const today = await run.wordOfTheDay.today();
  await run.keepSeen(today?.wordId ?? '');
  return { ...run, today };
}

describe('the Word of the Day', () => {
  it('is an unseen Word of the Cycle, chosen for the local day in the clock time zone', async () => {
    const { cycle, wordOfTheDay } = await open();
    expect(wordOfTheDay.chosen()).toBeUndefined();

    const today = await wordOfTheDay.today();

    expect(today).toEqual({
      wordId: cycle.unseen().words[0],
      date: { year: 2026, month: 10, day: 11 },
      startedCycle: false,
    });
    expect(wordOfTheDay.chosen()).toEqual({ wordId: today?.wordId, date: today?.date });
  });

  it('stays the same all local day, also after a restart', async () => {
    const records = new Map<string, string>();
    const morning = await open({ records, clock: fakeClock('2026-10-11T00:05:00+03:00').clock });
    const chosen = await morning.wordOfTheDay.today();

    const evening = await open({
      records,
      clock: fakeClock('2026-10-11T23:55:00+03:00').clock,
      random: randomOf(0.75),
    });

    expect(evening.wordOfTheDay.chosen()).toEqual({ wordId: chosen?.wordId, date: chosen?.date });
    expect(await evening.wordOfTheDay.today()).toEqual(chosen);
  });

  it('changes at local midnight, even when the one before was not Seen', async () => {
    const records = new Map<string, string>();
    const yesterday = await (
      await open({ records, clock: fakeClock('2026-10-11T23:59:59+03:00').clock })
    ).wordOfTheDay.today();

    const afterMidnight = await open({
      records,
      clock: fakeClock('2026-10-12T00:00:00+03:00').clock,
    });

    expect(afterMidnight.wordOfTheDay.chosen()).toBeUndefined();
    const today = await afterMidnight.wordOfTheDay.today();
    expect(today?.wordId).not.toBe(yesterday?.wordId);
    expect(today?.date).toEqual({ year: 2026, month: 10, day: 12 });
  });

  it('follows the clock to a new time zone: a new Word on a new local day, the same one on the same day', async () => {
    const records = new Map<string, string>();
    const time = fakeClock('2026-10-11T20:00:00+03:00', 'Europe/Kyiv');
    const inKyiv = await (await open({ records, clock: time.clock })).wordOfTheDay.today();

    // The same moment is still 11 October in London, but 12 October in Tokyo.
    time.moveTo('Europe/London');
    const inLondon = await (await open({ records, clock: time.clock })).wordOfTheDay.today();
    time.moveTo('Asia/Tokyo');
    const inTokyo = await (await open({ records, clock: time.clock })).wordOfTheDay.today();

    expect(inLondon).toEqual(inKyiv);
    expect(inTokyo?.wordId).not.toBe(inKyiv?.wordId);
    expect(inTokyo?.date).toEqual({ year: 2026, month: 10, day: 12 });
  });

  it('is never a Word already Seen in the Cycle', async () => {
    const records = new Map<string, string>();
    const read = [];
    for (let day = 11; day < 11 + wordIds.length; day++)
      read.push((await readOn(records, day)).today?.wordId);

    expect(new Set(read)).toEqual(new Set(wordIds));
  });

  it('passes over the Words to avoid while the Cycle has other unseen Words', async () => {
    const { cycle, wordOfTheDay } = await open({ words: wordIds.slice(0, 3) });
    const [first = '', second = '', third = ''] = cycle.unseen().words;

    expect((await wordOfTheDay.today({ avoid: new Set([first, second]) }))?.wordId).toBe(third);
  });

  it('takes a Word to avoid when the Cycle has no other unseen Word', async () => {
    const { cycle, wordOfTheDay } = await open({ words: wordIds.slice(0, 2) });

    expect((await wordOfTheDay.today({ avoid: new Set(wordIds) }))?.wordId).toBe(
      cycle.unseen().words[0],
    );
  });

  describe('when every Word is Seen', () => {
    it.each([
      ['an Idiom', { idioms: ['i_0'] }],
      ['a Correction', { corrections: ['c_0'] }],
      ['a Synonym Row', { synonymRows: ['s_0'] }],
      ['a Tip', { tips: ['t_0'] }],
    ])(
      'keeps the Cycle while %s is unseen on a new day, with a Seen Word other than the day before',
      async (_kind, others) => {
        const records = new Map<string, string>();
        for (let day = 11; day < 11 + wordIds.length; day++) await readOn(records, day, others);
        const dayBefore = (
          await open({ records, ...others, clock: fakeClock('2026-10-20T21:00:00+03:00').clock })
        ).wordOfTheDay.chosen();

        const { cycle, wordOfTheDay } = await open({
          records,
          ...others,
          clock: fakeClock('2026-10-21T09:00:00+03:00').clock,
        });
        expect(cycle.unseen().words).toEqual([]);
        const order = cycle.order();
        const today = await wordOfTheDay.today({ avoid: new Set(wordIds) });

        expect(today?.startedCycle).toBe(false);
        expect(today?.date).toEqual({ year: 2026, month: 10, day: 21 });
        expect(today?.wordId).toMatch(/^w_/);
        expect(today?.wordId).not.toBe(dayBefore?.wordId);
        // The same Cycle: the other kind is still unseen, and every Word still Seen.
        expect(cycle.order()).toEqual(order);
        expect(cycle.unseen()).toEqual({
          words: [],
          corrections: [],
          idioms: [],
          synonymRows: [],
          tips: [],
          ...others,
        });
        // The next day moves on in the Cycle order, so no Word comes two days running.
        const nextDay = await open({
          records,
          ...others,
          clock: fakeClock('2026-10-22T09:00:00+03:00').clock,
        });
        const tomorrow = await nextDay.wordOfTheDay.today();
        expect(tomorrow?.startedCycle).toBe(false);
        expect(tomorrow?.wordId).not.toBe(today?.wordId);
        expect(nextDay.cycle.order()).toEqual(order);
      },
    );
    it('starts a new Cycle, in which nothing is Seen, with a Word other than the day before', async () => {
      const records = new Map<string, string>();
      for (let day = 11; day < 11 + wordIds.length; day++) await readOn(records, day);
      const dayBefore = (
        await open({ records, clock: fakeClock('2026-10-20T21:00:00+03:00').clock })
      ).wordOfTheDay.chosen();

      const { cycle, wordOfTheDay } = await open({
        records,
        clock: fakeClock('2026-10-21T09:00:00+03:00').clock,
        random: randomOf(0.75),
      });
      expect(cycle.unseen().words).toEqual([]);
      const today = await wordOfTheDay.today({ avoid: new Set(wordIds) });

      expect(today?.startedCycle).toBe(true);
      expect(today?.date).toEqual({ year: 2026, month: 10, day: 21 });
      expect(today?.wordId).not.toBe(dayBefore?.wordId);
      expect(new Set(cycle.unseen().words)).toEqual(new Set(wordIds));
      // The Words to avoid were shown in the Cycle before, so they don't count in the new one.
      expect(today?.wordId).toBe(cycle.unseen().words.find((id) => id !== dayBefore?.wordId));
    });

    it('keeps the new Cycle and the Word of the Day in one write, never one without the other', async () => {
      const records = new Map<string, string>();
      for (let day = 11; day < 11 + wordIds.length; day++) await readOn(records, day);
      // The disk fills up after one more write.
      const memory = createMemoryUserStatePort(records);
      let writesLeft = 1;
      const fillingUp: UserStatePort = {
        get: (key) => memory.get(key),
        list: (prefix) => memory.list(prefix),
        write: (changes) =>
          writesLeft-- > 0 ? memory.write(changes) : Promise.reject(new Error('The disk is full')),
      };
      const nextDay = fakeClock('2026-10-21T09:00:00+03:00').clock;
      const today = await (
        await open({ records, port: fillingUp, clock: nextDay })
      ).wordOfTheDay.today();

      const reopened = await open({ records, clock: nextDay });

      expect(reopened.wordOfTheDay.chosen()?.wordId).toBe(today?.wordId);
      expect(new Set(reopened.cycle.unseen().words)).toEqual(new Set(wordIds));
    });

    it('changes neither the Cycle nor the choice in memory when the write fails, so a retry starts one new Cycle', async () => {
      const records = new Map<string, string>();
      for (let day = 11; day < 11 + wordIds.length; day++) await readOn(records, day);
      const memory = createMemoryUserStatePort(records);
      let full = true;
      const port: UserStatePort = {
        ...memory,
        write: (changes) =>
          full ? Promise.reject(new Error('The disk is full')) : memory.write(changes),
      };
      const nextDay = fakeClock('2026-10-21T09:00:00+03:00').clock;
      const run = await open({ records, port, clock: nextDay, random: randomSequence(0.75, 0.5) });
      const before = run.cycle.order();

      await expect(run.wordOfTheDay.today()).rejects.toThrow('The disk is full');

      expect(run.cycle.order()).toEqual(before);
      expect(run.cycle.unseen().words).toEqual([]);
      expect(run.wordOfTheDay.chosen()).toBeUndefined();
      full = false;
      const today = await run.wordOfTheDay.today();
      const reopened = await open({ records, clock: nextDay });
      expect(run.cycle.order()).toEqual(reopened.cycle.order());
      expect(run.cycle.unseen()).toEqual(reopened.cycle.unseen());
      expect(reopened.wordOfTheDay.chosen()?.wordId).toBe(today?.wordId);
    });
  });

  it('is chosen again when the Word of the Day was retired since, never shown retired', async () => {
    const records = new Map<string, string>();
    const morning = await (await open({ records })).wordOfTheDay.today();

    const evening = await open({
      records,
      clock: fakeClock('2026-10-11T21:00:00+03:00').clock,
      words: wordIds.filter((id) => id !== morning?.wordId),
    });
    const today = await evening.wordOfTheDay.today();

    expect(today?.wordId).not.toBe(morning?.wordId);
    expect(today?.date).toEqual({ year: 2026, month: 10, day: 11 });
    expect(evening.wordOfTheDay.chosen()?.wordId).toBe(today?.wordId);
  });

  it("is not the day before's Word when chosen again the same day, in the same run", async () => {
    const records = new Map<string, string>();
    const dayBefore = await (await open({ records })).wordOfTheDay.today();
    const words = [...wordIds];
    const nextDay = await open({
      records,
      clock: fakeClock('2026-10-12T09:00:00+03:00').clock,
      words,
    });
    const first = await nextDay.wordOfTheDay.today();
    // Today's Word is Hidden since: the Cycle no longer covers it.
    words.splice(words.indexOf(first?.wordId ?? ''), 1);
    await nextDay.cycle.readEligibleAgain();

    const today = await nextDay.wordOfTheDay.today();

    expect(dayBefore?.wordId).toBe(nextDay.cycle.unseen().words[0]);
    expect(today?.wordId).not.toBe(first?.wordId);
    expect(today?.wordId).not.toBe(dayBefore?.wordId);
  });

  it("is not the day before's Word when chosen again the same day, after a restart", async () => {
    const records = new Map<string, string>();
    const dayBefore = await (await open({ records })).wordOfTheDay.today();
    const nextDay = fakeClock('2026-10-12T09:00:00+03:00').clock;
    const first = await (await open({ records, clock: nextDay })).wordOfTheDay.today();

    const { cycle, wordOfTheDay } = await open({
      records,
      clock: nextDay,
      words: wordIds.filter((id) => id !== first?.wordId),
    });
    const today = await wordOfTheDay.today();

    expect(dayBefore?.wordId).toBe(cycle.unseen().words[0]);
    expect(today?.wordId).not.toBe(first?.wordId);
    expect(today?.wordId).not.toBe(dayBefore?.wordId);
  });

  describe('Reserved for the morning by the notification plan', () => {
    /** The records with the plan's Words for the given `date`T`time` slots. */
    const planned = (slots: readonly (readonly [string, string])[]) =>
      new Map(slots.map(([slot, id]) => [`notifications.plan.${slot}`, JSON.stringify(id)]));

    it("is the Word of today's earliest notification, taken in the morning", async () => {
      const records = planned([
        ['2026-10-11T20:00', 'w_5'],
        ['2026-10-12T07:00', 'w_9'],
        ['2026-10-11T08:00', 'w_7'],
      ]);
      const { wordOfTheDay } = await open({ records });

      await wordOfTheDay.takeMorningWord();

      expect(wordOfTheDay.chosen()?.wordId).toBe('w_7');
      expect((await wordOfTheDay.today())?.wordId).toBe('w_7');
    });

    it('leaves the Word today already has', async () => {
      const records = new Map<string, string>();
      const chosen = await (await open({ records })).wordOfTheDay.today();
      const reserved = wordIds.find((id) => id !== chosen?.wordId) ?? '';
      for (const [key, value] of planned([['2026-10-11T08:00', reserved]])) records.set(key, value);
      const { wordOfTheDay } = await open({ records });

      await wordOfTheDay.takeMorningWord();

      expect(wordOfTheDay.chosen()?.wordId).toBe(chosen?.wordId);
    });

    it("is passed over when it is the day before's Word, though still unseen", async () => {
      const records = new Map<string, string>();
      const dayBefore = await (await open({ records })).wordOfTheDay.today();
      for (const [key, value] of planned([['2026-10-12T08:00', dayBefore?.wordId ?? '']]))
        records.set(key, value);
      const { cycle, wordOfTheDay } = await open({
        records,
        clock: fakeClock('2026-10-12T09:00:00+03:00').clock,
      });
      expect(cycle.unseen().words).toContain(dayBefore?.wordId);

      const today = await wordOfTheDay.today();

      expect(today?.wordId).toBeDefined();
      expect(today?.wordId).not.toBe(dayBefore?.wordId);
    });
  });

  describe('while the Cycle goes on with every Word Seen', () => {
    const words = wordIds.slice(0, 3);

    /** A run on 2026-10-11 with every Word Seen, a Correction unseen and the given day before's Word. */
    async function allWordsSeen(dayBefore: string | undefined) {
      const records = new Map<string, string>();
      if (dayBefore !== undefined)
        records.set(
          'feed.wordOfTheDay',
          JSON.stringify({ entryId: dayBefore, date: '2026-10-10' }),
        );
      const run = await open({ records, words, corrections: ['c_0'] });
      for (const id of words) await run.keepSeen(id);
      return run;
    }

    it.each([
      ['the first Word of the Cycle order with no day before', undefined, 0],
      ["the Word after the day before's", 1, 2],
      ['the first Word again after the last', 2, 0],
    ])('takes %s', async (_case, before, expected) => {
      const order = (await allWordsSeen(undefined)).cycle.order().words;
      const { wordOfTheDay } = await allWordsSeen(before === undefined ? undefined : order[before]);

      expect((await wordOfTheDay.today())?.wordId).toBe(order[expected]);
    });

    it("passes over a Word to avoid, coming round to the ones before the day before's", async () => {
      const order = (await allWordsSeen(undefined)).cycle.order().words;
      const { wordOfTheDay } = await allWordsSeen(order[1]);

      const today = await wordOfTheDay.today({ avoid: new Set([order[2] ?? '']) });

      expect(today?.wordId).toBe(order[0]);
    });

    it('takes an unseen Word first while one is left', async () => {
      const { cycle, wordOfTheDay } = await open({ words, corrections: ['c_0'] });
      const [first = ''] = cycle.order().words;
      const change = cycle.markSeen(first);
      change.commit();

      expect((await wordOfTheDay.today())?.wordId).toBe(cycle.order().words[1]);
    });
  });

  it('reads a stored record whose date is not a local date as no record', async () => {
    const records = new Map<string, string>();
    const firstUnseen = (await open({ records })).cycle.unseen().words[0] ?? '';
    records.set('feed.wordOfTheDay', JSON.stringify({ entryId: firstUnseen, date: 'garbage' }));

    const today = await (await open({ records })).wordOfTheDay.today();

    expect(today?.wordId).toBe(firstUnseen);
  });

  it('takes no Word without a morning notification, and starts no Cycle though every Word is Seen', async () => {
    const records = new Map(wordIds.map((id) => [`feed.seen.${id}`, '1']));
    const allSeen = await open({ records });
    await allSeen.wordOfTheDay.takeMorningWord();
    expect(allSeen.wordOfTheDay.chosen()).toBeUndefined();
    expect(records.get('feed.cycle')).toContain('"id":1');
  });

  it('is never a Correction, and nothing when the Cycle covers no Word', async () => {
    const records = new Map<string, string>();
    const withCorrections = await open({ records, corrections: correctionIds });
    expect((await withCorrections.wordOfTheDay.today())?.wordId).toMatch(/^w_/);

    const correctionsOnly = await open({ words: [], corrections: correctionIds });
    for (const id of correctionIds) correctionsOnly.cycle.markSeen(id).commit();

    expect(await correctionsOnly.wordOfTheDay.today()).toBeUndefined();
    // No Word to choose is no reason to start a new Cycle.
    expect(correctionsOnly.cycle.unseen().corrections).toEqual([]);
  });
});

describe('the Word of the Day out of the Cycle since', () => {
  /**
   * Today's Word of the Day chosen over ten Words, then taken out of the
   * Cycle, Seen or not, `aboveRange` when the Rarity Range alone takes it out.
   */
  async function outOfCycle({ seen, aboveRange }: { seen: boolean; aboveRange: boolean }) {
    const records = new Map<string, string>();
    const userState = await openUserState({ port: createMemoryUserStatePort(records) });
    const words = [...wordIds];
    const anyRarity = [...wordIds];
    const none: readonly string[] = [];
    const cycle = await openCycle({
      entries: {
        eligible: () =>
          Promise.resolve({
            words,
            corrections: none,
            idioms: none,
            synonymRows: none,
            tips: none,
          }),
      },
      userState,
      random: randomOf(0.25),
      starterWords: [],
    });
    const wordOfTheDay = await openWordOfTheDay({
      cycle,
      entries: { eligibleWordsOfAnyRarity: () => Promise.resolve(anyRarity.map((id) => word(id))) },
      userState,
      clock: fakeClock('2026-10-11T09:00:00+03:00').clock,
    });
    const first = (await wordOfTheDay.today())?.wordId ?? '';
    if (seen) {
      const change = cycle.markSeen(first);
      await userState.write(change.changes);
      change.commit();
    }
    words.splice(words.indexOf(first), 1);
    if (!aboveRange) anyRarity.splice(anyRarity.indexOf(first), 1);
    await cycle.readEligibleAgain();
    await wordOfTheDay.followEligibility();
    return { first, wordOfTheDay, cycle, userState };
  }

  it("stays the day's once Seen when only the Rarity Range takes it out", async () => {
    const { first, wordOfTheDay, cycle, userState } = await outOfCycle({
      seen: true,
      aboveRange: true,
    });

    expect(wordOfTheDay.chosen()?.wordId).toBe(first);
    expect((await wordOfTheDay.today())?.wordId).toBe(first);
    // A run reopened the same day keeps it too.
    const reopened = await openWordOfTheDay({
      cycle,
      entries: { eligibleWordsOfAnyRarity: () => Promise.resolve([word(first)]) },
      userState,
      clock: fakeClock('2026-10-11T21:00:00+03:00').clock,
    });
    expect(reopened.chosen()?.wordId).toBe(first);
  });

  it('is chosen again when Hidden, Retired or out of the Mix, Seen or not', async () => {
    const { first, wordOfTheDay } = await outOfCycle({ seen: true, aboveRange: false });

    expect(wordOfTheDay.chosen()).toBeUndefined();
    const today = await wordOfTheDay.today();
    expect(today?.wordId).toBeDefined();
    expect(today?.wordId).not.toBe(first);
  });

  // Owner, QA 10.12: the Word of the Day is pinned for the whole day, revealed or not.
  it("stays the day's above the Rarity Range while not Seen yet, also after a relaunch", async () => {
    const { first, wordOfTheDay, cycle, userState } = await outOfCycle({
      seen: false,
      aboveRange: true,
    });

    expect(wordOfTheDay.chosen()?.wordId).toBe(first);
    expect((await wordOfTheDay.today())?.wordId).toBe(first);
    const reopened = await openWordOfTheDay({
      cycle,
      entries: { eligibleWordsOfAnyRarity: () => Promise.resolve([word(first)]) },
      userState,
      clock: fakeClock('2026-10-11T21:00:00+03:00').clock,
    });
    expect(reopened.chosen()?.wordId).toBe(first);
    expect((await reopened.today())?.wordId).toBe(first);
  });

  it('is chosen again on the next day once out of the Cycle', async () => {
    const { first, cycle, userState } = await outOfCycle({ seen: false, aboveRange: true });

    const tomorrow = await openWordOfTheDay({
      cycle,
      entries: { eligibleWordsOfAnyRarity: () => Promise.resolve([word(first)]) },
      userState,
      clock: fakeClock('2026-10-12T09:00:00+03:00').clock,
    });
    expect(tomorrow.chosen()).toBeUndefined();
    expect((await tomorrow.today())?.wordId).not.toBe(first);
  });
});
