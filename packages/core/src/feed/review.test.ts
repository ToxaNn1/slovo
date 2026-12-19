import { describe, expect, it } from 'vitest';

import type { Correction, Idiom, SynonymRow, Tip, Word } from '@slovo/contracts';

import { openComposition, type Composition, type FeatureSwitch } from '../index';
import type { Feed } from './feed';
import { createMemoryContentPort } from '../testing';
import { correction, fakeClock, idiom, randomOf, testEdition, word } from '../test-support';
import { createMemoryUserStatePort, openUserState } from '../user-state/user-state';

/** Twenty Words of the test Category, one of another Category and one of rarity 5. */
const words: readonly Word[] = [
  ...Array.from({ length: 20 }, (_, index) => word(`w_${String(index).padStart(2, '0')}`)),
  word('w_other', { categoryId: 'other' }),
  word('w_rare', { rarity: 5 }),
];

const corrections: readonly Correction[] = Array.from({ length: 4 }, (_, index) =>
  correction(`c_${String(index)}`),
);

const idioms: readonly Idiom[] = Array.from({ length: 4 }, (_, index) =>
  idiom(`i_${String(index)}`),
);

const synonymRows: readonly SynonymRow[] = Array.from({ length: 4 }, (_, index) => ({
  kind: 'synonymRow',
  id: `r_${String(index)}`,
  dominant: { text: 'іти', stress: [2] },
  meaning: 'Рухатися пішки.',
  members: [
    { text: 'простувати', stress: [6] },
    { text: 'чимчикувати', stress: [6] },
  ],
  sources: [{ title: 'Test source' }],
  retired: false,
}));

const tips: readonly Tip[] = Array.from({ length: 4 }, (_, index) => ({
  kind: 'tip',
  id: `t_${String(index)}`,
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
}));

const dayOne = '2026-10-11T09:00:00+03:00';
const dayTwo = '2026-10-12T09:00:00+03:00';

/** The Core composition of one app run on the day, over the records, so the user state survives between runs. */
async function run({
  records,
  at,
  withCorrections = false,
  withIdioms = false,
  withRowsAndTips = false,
  content = words,
  on = ['knowledge', 'corrections', 'idioms', 'synonymRows', 'tips', 'rarityCeiling'],
}: {
  records: Map<string, string>;
  at: string;
  withCorrections?: boolean;
  withIdioms?: boolean;
  withRowsAndTips?: boolean;
  content?: readonly Word[];
  on?: readonly FeatureSwitch[];
}): Promise<Composition & { advance: (ms: number) => void }> {
  const { clock, advance } = fakeClock(at);
  const app = await openComposition({
    content: createMemoryContentPort({
      words: content,
      corrections: withCorrections ? corrections : [],
      idioms: withIdioms ? idioms : [],
      synonymRows: withRowsAndTips ? synonymRows : [],
      tips: withRowsAndTips ? tips : [],
    }),
    edition: testEdition({
      isFeatureEnabled: (feature) => on.includes(feature),
      userSettingDefaults: { mix: { categoryIds: ['test', 'other'] } },
    }),
    userState: await openUserState({ port: createMemoryUserStatePort(records) }),
    clock,
    random: randomOf(0.25),
  });
  return Object.assign(app, { advance });
}

/** The ids of the Feed's first `count` cards, asking for the next card until there are that many. */
async function firstCards(feed: Feed, count: number): Promise<(string | undefined)[]> {
  while (feed.cards.length < count) {
    if ((await feed.next()) === undefined) break;
  }
  return feed.cards.slice(0, count).map((card) => card.entryId);
}

/**
 * On day one the reader reads the Feed's first `count` cards, each long
 * enough to be Seen, and marks the Words of the last `unknown` of them
 * «Не знаю». Returns the Words marked, due on day two.
 */
async function markSeenWordsUnknown(
  records: Map<string, string>,
  {
    count,
    unknown,
    withCorrections = false,
    withIdioms = false,
  }: { count: number; unknown: number; withCorrections?: boolean; withIdioms?: boolean },
): Promise<string[]> {
  const app = await run({ records, at: dayOne, withCorrections, withIdioms });
  for (let position = 0; position < count; position += 1) {
    await app.feed.show(position);
    app.advance(1000);
  }
  await app.feed.show(undefined);
  const marked = app.feed.cards
    .slice(0, count)
    .filter((card) => card.kind === 'word')
    .slice(-unknown)
    .map((card) => card.entryId);
  for (const id of marked) await app.knowledge.tap(id, 'unknown');
  return marked;
}

/** Marks the Entries «Не знаю» on day one, without showing them. */
async function markUnknown(
  records: Map<string, string>,
  ids: readonly string[],
  withCorrections = false,
  withIdioms = false,
): Promise<void> {
  const app = await run({ records, at: dayOne, withCorrections, withIdioms });
  for (const id of ids) await app.knowledge.tap(id, 'unknown');
}

// Spec #461: a Word due for Review comes back in every 3rd slot of the Feed.
describe('Review in the Feed', () => {
  it('puts a due Word in slots 3, 6 and 9, even one Seen in this Cycle, the one shown longest ago first', async () => {
    const records = new Map<string, string>();
    const due = await markSeenWordsUnknown(records, { count: 3, unknown: 2 });

    const ids = await firstCards((await run({ records, at: dayTwo })).feed, 9);

    expect([ids[2], ids[5]].sort()).toEqual([...due].sort());
    expect(ids[8]).toBe(ids[2]);
    const otherSlots = ids.filter((_, index) => ![2, 5, 8].includes(index));
    expect(otherSlots.filter((id) => id !== undefined && due.includes(id))).toEqual([]);
  });

  it('leaves the Feed as before while no Word is due', async () => {
    const records = new Map<string, string>();
    await markSeenWordsUnknown(records, { count: 3, unknown: 0 });
    const unmarked = new Map(records);
    // Marked today, due only tomorrow.
    const marking = await run({ records, at: dayOne });
    await marking.knowledge.tap('w_05', 'unknown');
    await marking.knowledge.tap('w_06', 'unknown');

    const ids = await firstCards((await run({ records, at: dayOne })).feed, 12);

    expect(ids).toEqual(await firstCards((await run({ records: unmarked, at: dayOne })).feed, 12));
  });

  it('leaves the Feed as before with the knowledge Feature Switch off', async () => {
    const records = new Map<string, string>();
    await markSeenWordsUnknown(records, { count: 3, unknown: 0 });
    const unmarked = new Map(records);
    await markUnknown(records, ['w_05', 'w_06']);
    const off: FeatureSwitch[] = ['corrections', 'rarityCeiling'];

    const ids = await firstCards((await run({ records, at: dayTwo, on: off })).feed, 12);

    expect(ids).toEqual(
      await firstCards((await run({ records: unmarked, at: dayTwo, on: off })).feed, 12),
    );
  });

  it('keeps a due Word due, slot after slot, until the reader answers it', async () => {
    const records = new Map<string, string>();
    const [due] = await markSeenWordsUnknown(records, { count: 3, unknown: 1 });
    const app = await run({ records, at: dayTwo });

    const before = await firstCards(app.feed, 6);
    expect([before[2], before[5]]).toEqual([due, due]);

    await app.knowledge.tap(due ?? '', 'known');
    const after = await firstCards(app.feed, 12);
    expect(after.slice(6)).not.toContain(due);
  });

  // A Review read and passed without a mark waits until the next day (CONTEXT.md, Feed).
  it('takes a due Word read and passed without a mark out of the Review slots until the next day', async () => {
    const records = new Map<string, string>();
    const [due] = await markSeenWordsUnknown(records, { count: 3, unknown: 1 });
    const dayThree = '2026-10-13T09:00:00+03:00';
    const passing = await run({ records, at: dayTwo });

    for (let position = 0; position < 12; position += 1) {
      await passing.feed.show(position);
      passing.advance(1000);
    }
    await passing.feed.show(undefined);
    const passed = await firstCards(passing.feed, 18);
    expect(passed[2]).toBe(due);
    expect(passed.filter((id) => id === due)).toHaveLength(1);

    const tomorrow = await firstCards((await run({ records, at: dayThree })).feed, 3);
    expect(tomorrow[2]).toBe(due);
  });

  it('skips a Hidden due Word until it is restored', async () => {
    const records = new Map<string, string>();
    const [due] = await markSeenWordsUnknown(records, { count: 3, unknown: 1 });
    const app = await run({ records, at: dayTwo });

    await app.hiddenEntries.hide(due ?? '');
    expect(await firstCards(app.feed, 9)).not.toContain(due);

    await app.hiddenEntries.restore(due ?? '');
    expect((await firstCards(app.feed, 12))[11]).toBe(due);
  });

  it('keeps the Review slots where they were when the reader hides a card', async () => {
    const records = new Map<string, string>();
    const [due] = await markSeenWordsUnknown(records, { count: 3, unknown: 1 });
    const app = await run({ records, at: dayTwo });
    const shown = await firstCards(app.feed, 4);
    expect(shown[2]).toBe(due);

    await app.hiddenEntries.hide(shown[1] ?? '');

    // The hidden card was the 2nd of the session, so the 6th is the 5th shown.
    expect((await firstCards(app.feed, 5))[4]).toBe(due);
  });

  it('skips a due Word out of the Mix or above the Rarity Range until it is eligible again', async () => {
    const records = new Map<string, string>();
    const due = ['w_other', 'w_rare'];
    await markUnknown(records, due);
    const app = await run({ records, at: dayTwo });

    await app.mix.takeOut('other');
    await app.rarityRange.set({ from: 1, to: 4 });
    const ids = await firstCards(app.feed, 9);
    expect(ids.filter((id) => id !== undefined && due.includes(id))).toEqual([]);

    await app.mix.putBack('other');
    await app.rarityRange.set({ from: 1, to: 5 });
    const back = await firstCards(app.feed, 15);
    expect(due).toContain(back[11]);
    expect(due).toContain(back[14]);
  });

  it('keeps every 5th card a Correction, taking the Review slots around it', async () => {
    const records = new Map<string, string>();
    const due = await markSeenWordsUnknown(records, {
      count: 3,
      unknown: 1,
      withCorrections: true,
    });

    const ids = await firstCards(
      (await run({ records, at: dayTwo, withCorrections: true })).feed,
      15,
    );

    expect([ids[4], ids[9], ids[14]].every((id) => id?.startsWith('c_'))).toBe(true);
    expect([ids[2], ids[5], ids[8], ids[11]]).toEqual([due[0], due[0], due[0], due[0]]);
  });

  // Spec #461: a card brought back for Review is labelled «Повторення».
  it('tells the card of a due Word or Correction it is a Review, and no other card', async () => {
    const records = new Map<string, string>();
    const [dueWord] = await markSeenWordsUnknown(records, {
      count: 3,
      unknown: 1,
      withCorrections: true,
    });
    await markUnknown(records, ['c_0'], true);
    const app = await run({ records, at: dayTwo, withCorrections: true });

    await firstCards(app.feed, 10);
    const reviews = app.feed.cards.flatMap((card, index) =>
      card.kind !== 'end-of-cycle' && card.review === true ? [[index, card.entryId]] : [],
    );

    expect(reviews).toEqual([
      [2, dueWord],
      [4, 'c_0'],
      [5, dueWord],
      [8, dueWord],
      [9, 'c_0'],
    ]);
  });

  // Spec #461: a Correction due for Review takes the next Correction slot.
  describe('a due Correction', () => {
    it('takes the Correction slots, every 5th card, until the reader answers it', async () => {
      const records = new Map<string, string>();
      await markUnknown(records, ['c_0'], true);
      const app = await run({ records, at: dayTwo, withCorrections: true });

      const before = await firstCards(app.feed, 10);
      expect([before[4], before[9]]).toEqual(['c_0', 'c_0']);
      expect(before.filter((id) => id === 'c_0')).toHaveLength(2);

      await app.knowledge.tap('c_0', 'known');
      const after = await firstCards(app.feed, 20);
      expect(after.slice(10)).not.toContain('c_0');
      expect([after[14], after[19]].every((id) => id?.startsWith('c_'))).toBe(true);
    });

    it('shares the slots with the other due Corrections, the one shown longest ago first', async () => {
      const records = new Map<string, string>();
      await markUnknown(records, ['c_0', 'c_1'], true);

      const ids = await firstCards(
        (await run({ records, at: dayTwo, withCorrections: true })).feed,
        15,
      );

      expect([ids[4], ids[9]].sort()).toEqual(['c_0', 'c_1']);
      expect(ids[14]).toBe(ids[4]);
      expect(ids.filter((id) => id?.startsWith('c_'))).toHaveLength(3);
    });

    it('leaves the Feed as before while no Correction is due', async () => {
      const records = new Map<string, string>();
      await markSeenWordsUnknown(records, { count: 3, unknown: 0, withCorrections: true });
      const unmarked = new Map(records);
      // Marked today, due only tomorrow.
      await markUnknown(records, ['c_0', 'c_1'], true);

      const ids = await firstCards(
        (await run({ records, at: dayOne, withCorrections: true })).feed,
        15,
      );

      expect(ids).toEqual(
        await firstCards(
          (await run({ records: unmarked, at: dayOne, withCorrections: true })).feed,
          15,
        ),
      );
    });
  });

  // Spec #549: an Idiom due for Review takes the next Idiom turn.
  describe('a due Idiom', () => {
    it('takes the Idiom turns, every 7th card, until the reader answers it', async () => {
      const records = new Map<string, string>();
      await markUnknown(records, ['i_0'], true, true);
      const app = await run({ records, at: dayTwo, withCorrections: true, withIdioms: true });

      const before = await firstCards(app.feed, 14);
      expect([before[6], before[13]]).toEqual(['i_0', 'i_0']);
      expect(before.filter((id) => id?.startsWith('i_'))).toEqual(['i_0', 'i_0']);
      expect(app.feed.cards[6]).toMatchObject({ kind: 'idiom', review: true });

      await app.knowledge.tap('i_0', 'known');
      const after = await firstCards(app.feed, 21);
      expect(after.slice(14)).not.toContain('i_0');
      expect(after[20]?.startsWith('i_')).toBe(true);
    });
  });

  it('keeps the Review slots for Words, while a due Correction and a due Idiom wait for their own turns', async () => {
    const records = new Map<string, string>();
    const [dueWord] = await markSeenWordsUnknown(records, {
      count: 3,
      unknown: 1,
      withCorrections: true,
      withIdioms: true,
    });
    await markUnknown(records, ['c_0', 'i_0'], true, true);

    const ids = await firstCards(
      (await run({ records, at: dayTwo, withCorrections: true, withIdioms: true })).feed,
      21,
    );

    // 'R' for the due Word, 'C' for the due Correction, 'I' for the due Idiom,
    // 'W' for any other Word. Cards 15 and 21 are Review slots, taken by the turns.
    const kinds = ids
      .map((id) => {
        if (id === dueWord) return 'R';
        if (id === 'c_0') return 'C';
        if (id === 'i_0') return 'I';
        return id?.startsWith('w_') === true ? 'W' : '?';
      })
      .join('');
    expect(kinds).toBe('WWRWCRIWRCWRWICWWRWCI');
  });

  // Spec #730: a due Synonym Row or Tip takes its kind's next turn before a new one.
  describe('a due Synonym Row and a due Tip', () => {
    /** 'R' for the due Word, 'S' for the due row, 'T' for the due Tip, lower case for a new one, 'W' for any other Word. */
    function kindsOf(
      ids: readonly (string | undefined)[],
      {
        dueWord,
        dueRow = 'r_0',
        dueTip = 't_0',
      }: {
        dueWord?: string | undefined;
        dueRow?: string | undefined;
        dueTip?: string | undefined;
      } = {},
    ): string {
      return ids
        .map((id) => {
          if (id === dueWord) return 'R';
          if (id === dueRow) return 'S';
          if (id === dueTip) return 'T';
          if (id?.startsWith('r_') === true) return 's';
          if (id?.startsWith('t_') === true) return 't';
          return id?.startsWith('w_') === true ? 'W' : '?';
        })
        .join('');
    }

    it('take their turns, every 9th and every 11th card, until the reader answers them', async () => {
      const records = new Map<string, string>();
      await markUnknown(records, ['r_0', 't_0']);
      const app = await run({ records, at: dayTwo, withRowsAndTips: true });

      const before = await firstCards(app.feed, 22);
      expect(kindsOf(before)).toBe('WWWWWWWWSWTWWWWWWSWWWT');
      expect(app.feed.cards[8]).toMatchObject({ kind: 'synonymRow', review: true });
      expect(app.feed.cards[10]).toMatchObject({ kind: 'tip', review: true });

      await app.knowledge.tap('r_0', 'known');
      await app.knowledge.tap('t_0', 'known');
      const after = await firstCards(app.feed, 27);
      expect(kindsOf(after.slice(22))).toBe('WWWWs');
      expect(app.feed.cards[26]).not.toHaveProperty('review');
    });

    it('come back on their turns though Seen in this Cycle', async () => {
      const records = new Map<string, string>();
      const app = await run({ records, at: dayOne, withRowsAndTips: true });
      for (let position = 0; position < 11; position += 1) {
        await app.feed.show(position);
        app.advance(1000);
      }
      await app.feed.show(undefined);
      const dueRow = app.feed.cards[8]?.entryId;
      const dueTip = app.feed.cards[10]?.entryId;
      expect([dueRow?.startsWith('r_'), dueTip?.startsWith('t_')]).toEqual([true, true]);
      await app.knowledge.tap(dueRow ?? '', 'unknown');
      await app.knowledge.tap(dueTip ?? '', 'unknown');

      const ids = await firstCards(
        (await run({ records, at: dayTwo, withRowsAndTips: true })).feed,
        12,
      );

      expect(kindsOf(ids, { dueRow, dueTip })).toBe('WWWWWWWWSWTW');
    });

    it('leave the Review slots and the Word of the Day to Words', async () => {
      const records = new Map<string, string>();
      const [dueWord] = await markSeenWordsUnknown(records, { count: 3, unknown: 1 });
      await markUnknown(records, ['r_0', 't_0']);

      const app = await run({ records, at: dayTwo, withRowsAndTips: true });
      const ids = await firstCards(app.feed, 22);

      expect(app.feed.cards[0]).toMatchObject({ kind: 'word' });
      expect(app.feed.cards[0]?.kind === 'word' && app.feed.cards[0].wordOfTheDay).toBeTruthy();
      // Cards 3, 6, 9, ... are Review slots: the row's turns take cards 9 and 18 from the due Word.
      expect(kindsOf(ids, { dueWord })).toBe('WWRWWRWWSWTRWWRWWSWWRT');
    });
  });
});

describe("the reader's place in the Feed", () => {
  it('goes back to the card hidden from it when it is restored before the reader moves on', async () => {
    const app = await run({ records: new Map(), at: dayOne });
    const shown = await firstCards(app.feed, 4);
    await app.feed.show(2);

    await app.hiddenEntries.hide(shown[2] ?? '');
    expect([app.feed.position, app.feed.cards[2]?.entryId]).toEqual([2, shown[3]]);
    await app.hiddenEntries.restore(shown[2] ?? '');

    expect([app.feed.position, app.feed.cards[2]?.entryId]).toEqual([2, shown[2]]);
  });

  it('stays on its card when the card hidden from it is restored after the reader moved on', async () => {
    const app = await run({ records: new Map(), at: dayOne });
    const shown = await firstCards(app.feed, 4);
    await app.feed.show(1);
    await app.hiddenEntries.hide(shown[1] ?? '');
    await app.feed.show(2);

    await app.hiddenEntries.restore(shown[1] ?? '');

    expect(app.feed.cards[app.feed.position]?.entryId).toBe(shown[3]);
    expect(app.feed.cards[1]?.entryId).toBe(shown[1]);
  });

  it('stays on its card when another card is hidden while the card hidden from it is out', async () => {
    const app = await run({ records: new Map(), at: dayOne });
    const shown = await firstCards(app.feed, 4);
    await app.feed.show(2);
    await app.hiddenEntries.hide(shown[2] ?? '');
    // Long enough on the card that took the place to make it Seen once the reader leaves it.
    app.advance(1000);

    await app.hiddenEntries.hide(shown[0] ?? '');

    expect(app.feed.cards[app.feed.position]?.entryId).toBe(shown[3]);
    // The reader never left it, so it is not Seen yet.
    expect(app.history.list.map(({ entryId }) => entryId)).not.toContain(shown[3]);
    // The card hidden from the place still takes it back.
    await app.hiddenEntries.restore(shown[2] ?? '');
    expect(app.feed.cards[app.feed.position]?.entryId).toBe(shown[2]);
  });

  it('changes nothing and tells nobody when a change of eligibility leaves every card of the Feed as it was', async () => {
    const app = await run({ records: new Map(), at: dayOne });
    const shown = await firstCards(app.feed, 4);
    await app.feed.show(2);
    await app.hiddenEntries.hide(shown[0] ?? '');
    // The one Word of the other Category is not in the Feed, so taking it out drops no card.
    expect(app.feed.cards.map((card) => card.entryId)).not.toContain('w_other');
    let told = 0;
    app.feed.subscribe(() => {
      told += 1;
    });
    app.advance(1000);

    await app.mix.takeOut('other');

    expect(told).toBe(0);
    expect(app.feed.cards[app.feed.position]?.entryId).toBe(shown[2]);
    expect(app.history.list.map(({ entryId }) => entryId)).not.toContain(shown[2]);
  });

  it('moves the reader to the card at a position before a hidden card', async () => {
    const app = await run({ records: new Map(), at: dayOne });
    const shown = await firstCards(app.feed, 4);
    await app.feed.show(0);
    await app.hiddenEntries.hide(shown[2] ?? '');

    await app.feed.show(1);

    expect([app.feed.position, app.feed.cards[app.feed.position]?.entryId]).toEqual([1, shown[1]]);
  });

  it("counts no hidden card in the Correction's turn", async () => {
    const app = await run({ records: new Map(), at: dayOne, withCorrections: true });
    const shown = await firstCards(app.feed, 7);
    expect(shown[4]?.startsWith('c_')).toBe(true);
    await app.feed.show(5);
    await app.hiddenEntries.hide(shown[5] ?? '');

    const after = await firstCards(app.feed, 11);

    // Four Words after the Correction, the hidden one not counted, then the next Correction.
    expect(after.findIndex((id, index) => index > 4 && id?.startsWith('c_') === true)).toBe(9);
  });

  it('keeps the reader on the Word card whose linked Correction opens', async () => {
    const linking = words.map((each) => ({ ...each, correctionIds: ['c_0'] }));
    const app = await run({
      records: new Map(),
      at: dayOne,
      withCorrections: true,
      content: linking,
    });
    const shown = await firstCards(app.feed, 4);
    await app.feed.show(1);

    expect(await app.feed.openLinkedCorrection(1, 'c_0')).toBe(2);

    expect([app.feed.position, app.feed.cards[app.feed.position]?.entryId]).toEqual([1, shown[1]]);
  });

  it('keeps the reader on its card when a linked Correction opens before it', async () => {
    const linking = words.map((each) => ({ ...each, correctionIds: ['c_0'] }));
    const app = await run({
      records: new Map(),
      at: dayOne,
      withCorrections: true,
      content: linking,
    });
    const shown = await firstCards(app.feed, 4);
    await app.feed.show(3);

    expect(await app.feed.openLinkedCorrection(1, 'c_0')).toBe(2);

    expect(app.feed.cards[2]?.entryId).toBe('c_0');
    expect([app.feed.position, app.feed.cards[app.feed.position]?.entryId]).toEqual([4, shown[3]]);
  });
});
