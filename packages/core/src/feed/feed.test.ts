import { describe, expect, it } from 'vitest';

import type { Correction, EntryKind, Idiom, SynonymRow, Tip, Word } from '@slovo/contracts';

import {
  openComposition,
  type Clock,
  type Composition,
  type ContentReadPort,
  type FeedCard,
  type Random,
  type UserStatePort,
} from '../index';
import { buildEntryCard, isTodaysWordOfTheDay, SEEN_DWELL_MS, type Feed } from './feed';
import { createEntries, EVERYTHING_IN } from '../entries/entries';
import { type WordFeedCard } from './feed-card';
import { ENTRY_KINDS } from '../entries/entry-kinds';
import { createMemoryContentPort } from '../testing';
import {
  correction,
  fakeClock,
  idiom,
  randomOf,
  randomSequence,
  seededRandom,
  testEdition,
  word as sharedWord,
  testComparison,
} from '../test-support';
import { createMemoryUserStatePort, openUserState } from '../user-state/user-state';

/** The Feed turns of the kinds, from the kind table: every how many cards each takes one. */
const CORRECTION_EVERY = ENTRY_KINDS.correction.feedTurn;
const IDIOM_EVERY = ENTRY_KINDS.idiom.feedTurn;
const SYNONYM_ROW_EVERY = ENTRY_KINDS.synonymRow.feedTurn;
const TIP_EVERY = ENTRY_KINDS.tip.feedTurn;

/** A Word whose Definition is the same for every id, so a card can be matched to it. */
const word = (id: string, overrides: Partial<Word> = {}) =>
  sharedWord(id, { primaryDefinition: 'A meaning.', ...overrides });

/** A small pack: ten live Words and two Retired ones. */
const liveIds = Array.from({ length: 10 }, (_, index) => `w_live${String(index)}`);
const retiredIds = ['w_retired0', 'w_retired1'];
const pack = [
  ...liveIds.map((id) => word(id)),
  ...retiredIds.map((id) => word(id, { retired: true })),
];

/**
 * An Edition with the Corrections, Idioms, Synonym Rows and Tips Feature
 * Switches on or off, whose one Category, the test Words' own, is in its
 * default Mix.
 */
const editionWith = (corrections: boolean, idioms = true, synonymRows = true, tips = true) =>
  testEdition({
    isFeatureEnabled: (feature) =>
      (feature === 'corrections' && corrections) ||
      (feature === 'idioms' && idioms) ||
      (feature === 'synonymRows' && synonymRows) ||
      (feature === 'tips' && tips),
  });

/** The local day a card is the Word of the Day of, if it is. */
const wordOfTheDayOf = (card: FeedCard | undefined) =>
  card?.kind === 'word' ? card.wordOfTheDay : undefined;

/** The Word card a card shows, if it shows one. */
const wordCardOf = (card: FeedCard | undefined) => (card?.kind === 'word' ? card.model : undefined);

/** The Correction card a card shows, if it shows one. */
const correctionCardOf = (card: FeedCard | undefined) =>
  card?.kind === 'correction' ? card.model : undefined;

/** The ids of the Entries the cards show, in order. */
const entryIdsOf = (cards: readonly FeedCard[]) => cards.flatMap((card) => card.entryId ?? []);

/**
 * The Core composition of one app run over the given records: the user state
 * survives between runs.
 */
async function runApp({
  records = new Map<string, string>(),
  port = createMemoryUserStatePort(records),
  clock = fakeClock('2026-10-11T09:00:00+03:00').clock,
  random = randomOf(0.25),
  words = pack,
  corrections = [],
  idioms = [],
  synonymRows = [],
  tips = [],
  content = createMemoryContentPort({ words, corrections, idioms, synonymRows, tips }),
  correctionsSwitch = true,
  idiomsSwitch = true,
  synonymRowsSwitch = true,
  tipsSwitch = true,
}: {
  records?: Map<string, string>;
  port?: UserStatePort;
  clock?: Clock;
  random?: Random;
  words?: readonly Word[];
  corrections?: readonly Correction[];
  idioms?: readonly Idiom[];
  synonymRows?: readonly SynonymRow[];
  tips?: readonly Tip[];
  content?: ContentReadPort;
  correctionsSwitch?: boolean;
  idiomsSwitch?: boolean;
  synonymRowsSwitch?: boolean;
  tipsSwitch?: boolean;
} = {}): Promise<Composition> {
  return openComposition({
    content,
    edition: editionWith(correctionsSwitch, idiomsSwitch, synonymRowsSwitch, tipsSwitch),
    userState: await openUserState({ port }),
    clock,
    random,
  });
}

/** The Feed of one app run over the given records, opened through the Core composition. */
async function run(options: Parameters<typeof runApp>[0] = {}): Promise<Feed> {
  return (await runApp(options)).feed;
}

/** A user-state port over the records whose writes fail while `failing` says so. */
function failingPort(records: Map<string, string>, failing: () => boolean): UserStatePort {
  const port = createMemoryUserStatePort(records);
  return {
    ...port,
    write: (changes) =>
      failing() ? Promise.reject(new Error('The disk is full')) : port.write(changes),
  };
}

/**
 * The ids of every Entry the Feed offers from where it stands, after the
 * `shown` ones (every card so far, unless given), until it repeats, reaches
 * the end of the Cycle or runs out.
 */
async function walk(feed: Feed, shown = entryIdsOf(feed.cards)): Promise<string[]> {
  const ids = [...shown];
  for (;;) {
    const id = (await feed.next())?.entryId;
    if (id === undefined || ids.includes(id)) return ids;
    ids.push(id);
  }
}

describe('the Feed', () => {
  it('offers every live Word once and never a Retired Word', async () => {
    const ids = await walk(await run());

    expect(ids).toHaveLength(liveIds.length);
    expect(new Set(ids)).toEqual(new Set(liveIds));
  });

  it('moves past an eligible Entry the Language Pack cannot read', async () => {
    const expected = await walk(await run());
    const unreadable = expected[2];
    const memory = createMemoryContentPort({ words: pack });
    const content: ContentReadPort = {
      ...memory,
      getEntries: async (ids) =>
        (await memory.getEntries(ids)).filter((entry) => entry.id !== unreadable),
    };
    const feed = await run({ content });
    await feed.next();

    expect((await feed.next())?.entryId).toBe(expected[3]);
    expect(await walk(feed)).toEqual(expected.filter((id) => id !== unreadable));
  });

  it('gives two cards in turn when asked for the next card twice at once', async () => {
    const expected = await walk(await run());
    const feed = await run();

    const [second, third] = await Promise.all([feed.next(), feed.next()]);

    expect([second?.entryId, third?.entryId]).toEqual(expected.slice(1, 3));
    expect(feed.cards).toHaveLength(3);
  });

  it('gives every card the Word card of its Entry', async () => {
    const feed = await run();
    const next = await feed.next();

    for (const card of [feed.cards[0], next]) {
      expect(card?.kind === 'word' ? card.model : undefined).toMatchObject({
        kind: 'word',
        wordId: card?.entryId,
        primaryDefinition: 'A meaning.',
      });
    }
  });

  describe('Seen', () => {
    /** Shows the card at `position` for `ms`, as the UI reports it. */
    async function look(
      feed: Feed,
      time: ReturnType<typeof fakeClock>,
      position: number,
      ms: number,
    ) {
      await feed.show(position);
      time.advance(ms);
      await feed.show(undefined);
    }

    /** The Words still unseen in the Cycle, as the next app run offers them a day later. */
    async function unseenNextDay(records: Map<string, string>) {
      const nextDay = fakeClock('2026-10-12T09:00:00+03:00').clock;
      return walk(await run({ records, clock: nextDay }));
    }

    it(`marks an Entry Seen once its card stayed on screen ${String(SEEN_DWELL_MS)} ms, and never offers it again in the Cycle`, async () => {
      const records = new Map<string, string>();
      const time = fakeClock('2026-10-11T09:00:00+03:00');
      const feed = await run({ records, clock: time.clock });
      const first = feed.cards[0]?.entryId;

      await look(feed, time, 0, SEEN_DWELL_MS);

      const unseen = await unseenNextDay(records);
      expect(unseen).toHaveLength(liveIds.length - 1);
      expect(unseen).not.toContain(first);
    });

    it('offers an Entry whose Seen mark is of another Cycle, as a device offline since then brings it', async () => {
      const records = new Map<string, string>();
      const time = fakeClock('2026-10-11T09:00:00+03:00');
      const feed = await run({ records, clock: time.clock });
      const [first = '', second = ''] = await walk(feed);
      // This device is in Cycle 2 now; the other one Seen `first` in Cycle 1, and `second` in this one.
      const { seed } = JSON.parse(records.get('feed.cycle') ?? '{}') as { seed: number };
      records.set('feed.cycle', JSON.stringify({ id: 2, seed }));
      records.set(`feed.seen.${first}`, '1');
      records.set(`feed.seen.${second}`, '2');

      const unseen = await unseenNextDay(records);

      expect(unseen).toContain(first);
      expect(unseen).not.toContain(second);
      expect(unseen).toHaveLength(liveIds.length - 1);
    });

    it('opens on the Word of the Day the composition keeps, and a Seen mark made through the Feed survives reopening the composition', async () => {
      const records = new Map<string, string>();
      const time = fakeClock('2026-10-11T09:00:00+03:00');
      const feed = await run({ records, clock: time.clock });
      const first = feed.cards[0]?.entryId;

      await look(feed, time, 0, SEEN_DWELL_MS);
      time.advance(60_000);
      const reopened = await run({ records, clock: time.clock });

      expect(wordOfTheDayOf(feed.cards[0])).toEqual({ year: 2026, month: 10, day: 11 });
      expect(reopened.cards[0]?.entryId).toBe(first);
      expect(wordOfTheDayOf(reopened.cards[0])).toEqual({ year: 2026, month: 10, day: 11 });
      expect(await unseenNextDay(records)).not.toContain(first);
    });

    it('leaves the Entry unseen in memory, as on disk, when keeping it Seen fails', async () => {
      const records = new Map<string, string>();
      const words = [word('w_one'), word('w_two'), word('w_three')];
      let failing = false;
      const time = fakeClock('2026-10-11T09:00:00+03:00');
      const feed = await run({
        records,
        port: failingPort(records, () => failing),
        words,
        clock: time.clock,
      });
      // Past the Word of the Day, which comes no second time today.
      await look(feed, time, 0, SEEN_DWELL_MS);
      const first = feed.cards[1]?.entryId;
      await feed.show(1);
      time.advance(SEEN_DWELL_MS);

      failing = true;
      await expect(feed.show(undefined)).rejects.toThrow('The disk is full');
      failing = false;
      await look(feed, time, 2, SEEN_DWELL_MS);

      // The other Words are Seen, so the Entry whose Seen mark failed is the
      // only one left: it comes again instead of the end-of-Cycle card.
      expect(feed.cards.at(-1)?.entryId).toBe(first);
      const nextDay = fakeClock('2026-10-12T09:00:00+03:00').clock;
      expect(await walk(await run({ records, words, clock: nextDay }))).toEqual([first]);
    });

    it('marks an Entry Seen at 500 ms on screen, not at 499 ms', async () => {
      for (const [stayed, seen] of [
        [499, false],
        [500, true],
      ] as const) {
        const records = new Map<string, string>();
        const time = fakeClock('2026-10-11T09:00:00+03:00');
        const feed = await run({ records, clock: time.clock });
        await feed.next();

        await look(feed, time, 0, stayed);

        expect((await unseenNextDay(records)).length < liveIds.length).toBe(seen);
      }
    });

    it('leaves an Entry unseen when its card is swiped past quickly', async () => {
      const records = new Map<string, string>();
      const time = fakeClock('2026-10-11T09:00:00+03:00');
      const feed = await run({ records, clock: time.clock });
      await feed.next();

      await look(feed, time, 0, SEEN_DWELL_MS - 1);
      await look(feed, time, 1, 300);

      expect(await unseenNextDay(records)).toHaveLength(liveIds.length);
    });

    it('leaves Seen untouched when the reader swipes back over cards already shown', async () => {
      const records = new Map<string, string>();
      const time = fakeClock('2026-10-11T09:00:00+03:00');
      const feed = await run({ records, clock: time.clock });
      await feed.next();
      await feed.next();
      const [read, skipped, alsoRead] = entryIdsOf(feed.cards);
      await look(feed, time, 0, 4000);
      await look(feed, time, 1, 200);
      await look(feed, time, 2, 4000);

      // Back over the skipped card to the first one, and stay there.
      await look(feed, time, 1, 200);
      await look(feed, time, 0, 60_000);

      const unseen = await unseenNextDay(records);
      expect(unseen).toHaveLength(liveIds.length - 2);
      expect(unseen).toContain(skipped);
      expect(unseen).not.toContain(read);
      expect(unseen).not.toContain(alsoRead);
    });

    it('goes on after the last card shown when the reader comes back from going back', async () => {
      const time = fakeClock('2026-10-11T09:00:00+03:00');
      const feed = await run({ clock: time.clock });
      const expected = await walk(await run());
      await feed.next();
      // The Feed gets card 2 ready while card 1 is on screen.
      await look(feed, time, 1, 200);
      await look(feed, time, 0, 200);

      const card = await feed.next();

      expect(card?.entryId).toBe(expected[3]);
      expect(entryIdsOf(feed.cards)).toEqual(expected.slice(0, 4));
    });

    it('marks a card Seen when the reader goes back to it and stays, as for any card on screen', async () => {
      const records = new Map<string, string>();
      const time = fakeClock('2026-10-11T09:00:00+03:00');
      const feed = await run({ records, clock: time.clock });
      await feed.next();
      await look(feed, time, 0, 200);
      await look(feed, time, 1, 200);

      await look(feed, time, 0, SEEN_DWELL_MS);

      const first = feed.cards[0]?.entryId;
      expect(liveIds).toContain(first);
      expect(await unseenNextDay(records)).not.toContain(first);
    });

    it('offers no Seen Word again after a restart in the same Cycle', async () => {
      const records = new Map<string, string>();
      const time = fakeClock('2026-10-11T09:00:00+03:00');
      const feed = await run({ records, clock: time.clock });
      await feed.next();
      await feed.next();
      for (const position of [0, 1, 2]) await look(feed, time, position, SEEN_DWELL_MS);
      // The card after them is ready, but not read.
      const read = entryIdsOf(feed.cards).slice(0, 3);

      time.advance(60_000);
      const restarted = await run({ records, clock: time.clock });
      const offered = (await walk(restarted)).slice(restarted.startPosition + 1);

      expect(offered).toHaveLength(liveIds.length - read.length);
      for (const id of read) expect(offered).not.toContain(id);
    });
  });

  describe('the card on screen', () => {
    /** Whether the Entry of the first card is Seen, as the next app run a day later tells. */
    async function firstSeen(feed: Feed, records: Map<string, string>) {
      const nextDay = fakeClock('2026-10-12T09:00:00+03:00').clock;
      return !(await walk(await run({ records, clock: nextDay }))).includes(
        feed.cards[0]?.entryId ?? '',
      );
    }

    it('keeps the card after the one on screen ready, and only that one', async () => {
      const feed = await run();

      await feed.show(0);
      expect(feed.cards).toHaveLength(2);

      await feed.show(1);
      expect(feed.cards).toHaveLength(3);

      await feed.show(0);
      await feed.show(undefined);
      expect(feed.cards).toHaveLength(3);
    });

    it('gets nothing ready while no card is on screen', async () => {
      const feed = await run();

      await feed.show(undefined);

      expect(feed.cards).toHaveLength(1);
    });

    it('gets the next card ready once when the card goes off screen and back before it is ready', async () => {
      const feed = await run();

      await Promise.all([feed.show(0), feed.show(undefined), feed.show(0)]);

      expect(feed.cards).toHaveLength(2);
    });

    it('gets the card after the ready one too when the reader turns onto it before that came', async () => {
      const feed = await run();
      await feed.show(0);

      await Promise.all([feed.show(1), feed.show(2)]);

      expect(feed.cards).toHaveLength(4);
    });

    it('gets the next card ready again when the card on screen is reported again after it failed', async () => {
      const content = createMemoryContentPort({ words: pack });
      let failing = false;
      const feed = await run({
        content: {
          ...content,
          getEntries: (ids) =>
            failing ? Promise.reject(new Error('disk')) : content.getEntries(ids),
        },
        correctionsSwitch: false,
      });

      failing = true;
      await expect(feed.show(0)).rejects.toThrow('disk');
      expect(feed.cards).toHaveLength(1);

      failing = false;
      await feed.show(0);
      expect(feed.cards).toHaveLength(2);
    });

    it('keeps counting the dwell time when the card on screen is reported again', async () => {
      const records = new Map<string, string>();
      const time = fakeClock('2026-10-11T09:00:00+03:00');
      const feed = await run({ records, clock: time.clock });

      await feed.show(0);
      time.advance(SEEN_DWELL_MS / 2);
      await feed.show(0);
      time.advance(SEEN_DWELL_MS / 2);
      await feed.show(undefined);

      expect(await firstSeen(feed, records)).toBe(true);
    });

    it('stops counting the dwell time while no card is on screen, as when the app is in the background', async () => {
      const records = new Map<string, string>();
      const time = fakeClock('2026-10-11T09:00:00+03:00');
      const feed = await run({ records, clock: time.clock });

      await feed.show(0);
      time.advance(SEEN_DWELL_MS / 2);
      await feed.show(undefined);
      time.advance(60_000);
      await feed.show(0);
      time.advance(SEEN_DWELL_MS / 2);
      await feed.show(1);

      expect(await firstSeen(feed, records)).toBe(false);
    });

    it('tells its subscribers when the cards change, each time in a new array', async () => {
      const feed = await run();
      const before = feed.cards;
      const told: (readonly FeedCard[])[] = [];
      const stop = feed.subscribe(() => told.push(feed.cards));

      await feed.show(0);

      expect(told).toEqual([feed.cards]);
      expect(feed.cards).not.toBe(before);
      expect(before).toHaveLength(1);

      stop();
      await feed.next();
      expect(told).toHaveLength(1);
    });
  });

  describe('the end of the unseen Words', () => {
    const small = [word('w_one'), word('w_two'), word('w_three'), word('w_old', { retired: true })];

    it('offers the Words swiped past quickly again, in the Cycle order, once every unseen Word was shown', async () => {
      const feed = await run({ words: small });
      const order = await walk(await run({ words: small }));
      await feed.next();
      await feed.next();

      const again = [await feed.next(), await feed.next()];

      // Never the Word of the Day, which opened the day.
      expect(again.map((card) => card?.entryId)).toEqual(order.slice(1, 3));
    });
  });

  describe('the end of the Cycle', () => {
    const small = [word('w_one'), word('w_two'), word('w_three'), word('w_old', { retired: true })];

    /**
     * Reads the last card: it comes on screen, the Feed gets the next card
     * ready, and the reader stays `ms` before swiping on. Returns the card the
     * Feed got ready.
     */
    async function readLastCard(feed: Feed, time: ReturnType<typeof fakeClock>, ms: number) {
      const position = feed.cards.length - 1;
      await feed.show(position);
      time.advance(ms);
      await feed.show(undefined);
      return feed.cards[position + 1];
    }

    /** Reads every Word of the Cycle as the app does, up to the end-of-Cycle card. */
    async function readToTheEnd(feed: Feed, time: ReturnType<typeof fakeClock>) {
      while ((await readLastCard(feed, time, SEEN_DWELL_MS))?.kind !== 'end-of-cycle');
    }

    it('follows the last unseen Word with the end-of-Cycle card, and no Word before it', async () => {
      const time = fakeClock('2026-10-11T09:00:00+03:00');
      const feed = await run({ words: small, clock: time.clock });

      const kinds = [];
      for (let card = 0; card < 3; card++)
        kinds.push((await readLastCard(feed, time, SEEN_DWELL_MS))?.kind);

      expect(kinds).toEqual(['word', 'word', 'end-of-cycle']);
      expect(new Set(entryIdsOf(feed.cards))).toEqual(new Set(['w_one', 'w_two', 'w_three']));
    });

    it('holds the end-of-Cycle card back while a Word swiped past quickly is still unseen', async () => {
      const time = fakeClock('2026-10-11T09:00:00+03:00');
      const feed = await run({ words: small, clock: time.clock });
      await readLastCard(feed, time, SEEN_DWELL_MS);
      await readLastCard(feed, time, 200);
      const skipped = feed.cards[1]?.entryId;

      const again = await readLastCard(feed, time, SEEN_DWELL_MS);
      const end = await readLastCard(feed, time, SEEN_DWELL_MS);

      expect(again?.entryId).toBe(skipped);
      expect(end?.kind).toBe('end-of-cycle');
    });

    it('shows the last unseen Word again in place of the end-of-Cycle card when the reader swipes past it quickly', async () => {
      const time = fakeClock('2026-10-11T09:00:00+03:00');
      const feed = await run({ words: small, clock: time.clock });
      await readLastCard(feed, time, SEEN_DWELL_MS);
      await readLastCard(feed, time, SEEN_DWELL_MS);
      await feed.show(2);
      const last = feed.cards[2]?.entryId;

      // Off the last unseen Word after 200 ms, onto the card the Feed got ready.
      time.advance(200);
      await feed.show(3);

      expect(feed.cards[3]?.entryId).toBe(last);
      // The end-of-Cycle card comes once that Word is Seen.
      expect(feed.cards[4]?.kind).toBe('end-of-cycle');
      time.advance(SEEN_DWELL_MS);
      await feed.show(4);
      expect(entryIdsOf(feed.cards.slice(5))).toHaveLength(1);
    });

    it('starts a new Cycle on the card after it: nothing Seen, in a new order from a new seed', async () => {
      const time = fakeClock('2026-10-11T09:00:00+03:00');
      const feed = await run({ clock: time.clock, random: randomSequence(0.25, 0.75) });
      await readToTheEnd(feed, time);
      const lastCycle = entryIdsOf(feed.cards);
      const today = lastCycle[0];

      const newCycle: string[] = [];
      while (newCycle.length < liveIds.length - 1)
        newCycle.push((await readLastCard(feed, time, SEEN_DWELL_MS))?.entryId ?? 'none');

      expect(lastCycle).toEqual(await walk(await run({ random: randomOf(0.25) })));
      // The order a first Cycle shuffled with the second seed has, without
      // today's Word of the Day.
      const order = await walk(await run({ random: randomOf(0.75) }));
      expect(newCycle).toEqual(order.filter((id) => id !== today));
      expect(newCycle).not.toEqual(lastCycle);
      expect((await readLastCard(feed, time, SEEN_DWELL_MS))?.kind).toBe('end-of-cycle');
    });

    it('keeps the last Cycle in memory, as on disk, when keeping the new Cycle fails, and starts it on the next try', async () => {
      const records = new Map<string, string>();
      let failing = false;
      const time = fakeClock('2026-10-11T09:00:00+03:00');
      const feed = await run({
        records,
        port: failingPort(records, () => failing),
        words: small,
        clock: time.clock,
        random: randomSequence(0.25, 0.75, 0.5),
      });
      await readToTheEnd(feed, time);
      const wordOfTheDay = feed.cards[0]?.entryId;

      failing = true;
      await expect(feed.next()).rejects.toThrow('The disk is full');

      expect(feed.cards.at(-1)?.kind).toBe('end-of-cycle');
      // The next app run reads the last Cycle too: every Word Seen.
      const reopened = await run({ records, words: small, clock: time.clock });
      expect((await reopened.next())?.kind).toBe('end-of-cycle');

      failing = false;
      const card = await feed.next();
      expect(card?.kind).toBe('word');
      const newCycle = await walk(feed, entryIdsOf(card === undefined ? [] : [card]));
      // Nothing Seen, in the order of the seed drawn on the next try, without
      // today's Word of the Day.
      const order = await walk(await run({ words: small, random: randomOf(0.5) }));
      expect(newCycle).toEqual(order.filter((id) => id !== wordOfTheDay));
      // The next app run reads the same new Cycle; its Word of the Day is
      // the first Word of the order other than the day before's.
      const nextDay = fakeClock('2026-10-12T09:00:00+03:00').clock;
      const opening = order.find((id) => id !== wordOfTheDay);
      expect(await walk(await run({ records, words: small, clock: nextDay }))).toEqual([
        opening,
        ...order.filter((id) => id !== opening),
      ]);
    });

    it('keeps the new Cycle across a restart: nothing from the last Cycle Seen, the order of the new seed', async () => {
      const records = new Map<string, string>();
      const time = fakeClock('2026-10-11T09:00:00+03:00');
      const feed = await run({ records, clock: time.clock, random: randomSequence(0.25, 0.75) });
      await readToTheEnd(feed, time);
      await readLastCard(feed, time, SEEN_DWELL_MS);
      await readLastCard(feed, time, SEEN_DWELL_MS);

      time.advance(60_000);
      const restarted = await run({ records, clock: time.clock, random: randomOf(0.5) });

      // It reopens on the new Cycle's first card, after the last Cycle's cards
      // from today's Word of the Day on, and goes on in the new Cycle's order.
      const today = restarted.cards[0]?.entryId;
      expect(wordOfTheDayOf(restarted.cards[0])).toBeDefined();
      const offered = await walk(
        restarted,
        entryIdsOf(restarted.cards.slice(restarted.startPosition)),
      );
      const newOrder = await walk(await run({ random: randomOf(0.75) }));
      expect(offered).toEqual(newOrder.filter((id) => id !== today));
    });

    it('leaves the last position on the last Word, so the app reopens there and the end-of-Cycle card follows again', async () => {
      const records = new Map<string, string>();
      const time = fakeClock('2026-10-11T09:00:00+03:00');
      const feed = await run({ records, words: small, clock: time.clock });
      await readToTheEnd(feed, time);

      time.advance(60_000);
      const restarted = await run({ records, words: small, clock: time.clock });

      expect(restarted.cards[restarted.startPosition]?.entryId).toBe(feed.cards.at(-2)?.entryId);
      expect((await restarted.next())?.kind).toBe('end-of-cycle');
    });

    it('lets a new local day start the new Cycle with its Word of the Day, without a second end-of-Cycle card', async () => {
      const time = fakeClock('2026-10-11T23:00:00+03:00');
      const app = await runApp({ words: small, clock: time.clock });
      const { feed } = app;
      await readToTheEnd(feed, time);

      // The reader is away: the day opens at once, on its Word of the Day.
      time.advance(2 * 60 * 60_000);
      await app.resume();
      const newCycle = [feed.cards[feed.position], await feed.next(), await feed.next()];

      expect(wordOfTheDayOf(newCycle[0])).toEqual({ year: 2026, month: 10, day: 12 });
      // Nothing is Seen in the new Cycle: every Word comes again.
      expect(new Set(newCycle.map((card) => card?.entryId))).toEqual(
        new Set(['w_one', 'w_two', 'w_three']),
      );
    });

    it('counts nothing Seen in the new Cycle when the reader goes back to a card of the last one', async () => {
      const records = new Map<string, string>();
      const time = fakeClock('2026-10-11T09:00:00+03:00');
      const feed = await run({ records, words: small, clock: time.clock });
      await readToTheEnd(feed, time);
      await readLastCard(feed, time, SEEN_DWELL_MS);

      await feed.show(0);
      time.advance(10_000);
      await feed.show(undefined);

      const nextDay = await run({
        records,
        words: small,
        clock: fakeClock('2026-10-12T09:00:00+03:00').clock,
      });
      expect(await walk(nextDay)).toHaveLength(3);
    });

    it('counts nothing Seen in the new Cycle when a card of the last one leaves the screen while the new Cycle is being kept', async () => {
      const time = fakeClock('2026-10-11T23:00:00+03:00');
      const port = createMemoryUserStatePort();
      // Holds the next write until the test lets it through.
      let held: { came: () => void; through: Promise<void> } | undefined;
      const app = await runApp({
        port: {
          ...port,
          async write(changes) {
            const hold = held;
            held = undefined;
            hold?.came();
            await hold?.through;
            return port.write(changes);
          },
        },
        words: small,
        correctionsSwitch: false,
        clock: time.clock,
        random: randomSequence(0.25, 0.75),
      });
      const { feed } = app;
      await readToTheEnd(feed, time);
      const end = feed.cards.length - 1;
      // A new local day starts with a card on screen, and the composition turns to it.
      await feed.show(end - 1);
      time.advance(2 * 60 * 60_000);
      await app.resume();
      await feed.show(undefined);
      let letThrough: () => void = () => undefined;
      const came = new Promise<void>((resolve) => {
        held = { came: resolve, through: new Promise((resolve) => (letThrough = resolve)) };
      });

      // The end-of-Cycle card comes on screen and the new day's Word of the
      // Day starts a new Cycle, whose write is held.
      const shown = [feed.show(end)];
      await came;
      // Meanwhile the reader goes back to a Word of the last Cycle and stays.
      shown.push(feed.show(end - 1));
      time.advance(10_000);
      shown.push(feed.show(undefined));
      letThrough();
      await Promise.all(shown);

      const newCycle = [feed.cards[end + 1], await feed.next(), await feed.next()];
      expect(new Set(newCycle.map((card) => card?.entryId))).toEqual(
        new Set(['w_one', 'w_two', 'w_three']),
      );
    });

    it('never comes when the Language Pack has no live Word', async () => {
      const feed = await run({ words: [word('w_old', { retired: true })] });

      expect(feed.cards).toEqual([]);
      expect(await feed.next()).toBeUndefined();
    });
  });

  describe('last position', () => {
    async function readUntil(records: Map<string, string>, start: string, position: number) {
      const time = fakeClock(start);
      const feed = await run({ records, clock: time.clock });
      while (feed.cards.length <= position) await feed.next();
      await feed.show(position);
      time.advance(500);
      return feed.cards[position]?.entryId;
    }

    it('opens on the card the reader was on when the app reopens the same day', async () => {
      const records = new Map<string, string>();
      const last = await readUntil(records, '2026-10-11T09:00:00+03:00', 3);

      const reopened = await run({
        records,
        clock: fakeClock('2026-10-11T21:00:00+03:00').clock,
      });

      expect(reopened.cards[reopened.startPosition]?.entryId).toBe(last);
    });

    it("opens on the day's Word of the Day on another local day, in the clock time zone", async () => {
      const records = new Map<string, string>();
      const last = await readUntil(records, '2026-10-11T23:30:00+03:00', 3);

      // Still 11 October in UTC, but already 12 October in Kyiv.
      const reopened = await run({
        records,
        clock: fakeClock('2026-10-12T00:10:00+03:00').clock,
      });

      expect(reopened.cards).toHaveLength(1);
      expect(reopened.cards[0]?.entryId).not.toBe(last);
      expect(wordOfTheDayOf(reopened.cards[0])).toEqual({ year: 2026, month: 10, day: 12 });
    });

    it('does not open on a Word that was retired since', async () => {
      const records = new Map<string, string>();
      const last = await readUntil(records, '2026-10-11T09:00:00+03:00', 3);

      const reopened = await run({
        records,
        clock: fakeClock('2026-10-11T10:00:00+03:00').clock,
        words: pack.map((w) => (w.id === last ? { ...w, retired: true } : w)),
      });

      expect(entryIdsOf(reopened.cards)).not.toContain(last);
      expect(reopened.cards).toHaveLength(1);
    });
  });
});

describe('the Word of the Day in the Feed', () => {
  it('opens the first Feed of the local day, marked with that day', async () => {
    const feed = await run({ clock: fakeClock('2026-10-11T09:00:00+03:00').clock });

    expect(feed.cards).toHaveLength(1);
    expect(wordOfTheDayOf(feed.cards[0])).toEqual({ year: 2026, month: 10, day: 11 });
    expect(liveIds).toContain(feed.cards[0]?.entryId);
  });

  it('never comes again as an ordinary card the same local day, even when swiped past before it was Seen', async () => {
    const feed = await run({ clock: fakeClock('2026-10-11T09:00:00+03:00').clock });
    const today = feed.cards[0]?.entryId;
    // Every card swiped past at once: nothing is Seen, so the Cycle offers them again.
    for (let card = 0; card < 2 * liveIds.length; card++) await feed.next();

    expect(entryIdsOf(feed.cards.slice(1))).not.toContain(today);
  });

  it('is left out of a new Cycle that starts the same local day, and comes back the next day', async () => {
    const small = [word('w_one'), word('w_two'), word('w_three')];
    const records = new Map<string, string>();
    const time = fakeClock('2026-10-11T09:00:00+03:00');
    const feed = await run({ records, words: small, clock: time.clock });
    const today = feed.cards[0]?.entryId;
    for (let card = 0; card < 8; card++) {
      await feed.show(feed.cards.length - 1);
      time.advance(SEEN_DWELL_MS);
      await feed.show(undefined);
    }

    expect(feed.cards.some((card) => card.kind === 'end-of-cycle')).toBe(true);
    expect(entryIdsOf(feed.cards.slice(1))).not.toContain(today);

    const nextDay = await run({
      records,
      words: small,
      clock: fakeClock('2026-10-12T09:00:00+03:00').clock,
    });
    expect(await walk(nextDay)).toContain(today);
  });

  it('stays the same, with its mark, when the app reopens later the same local day', async () => {
    const records = new Map<string, string>();
    const morning = fakeClock('2026-10-11T00:05:00+03:00');
    const first = await run({ records, clock: morning.clock });
    await first.show(0);
    morning.advance(300);
    await first.show(undefined);

    const evening = await run({
      records,
      clock: fakeClock('2026-10-11T23:55:00+03:00').clock,
      random: randomOf(0.75),
    });

    expect(
      evening.cards.map((card) => ({ id: card.entryId, wordOfTheDay: wordOfTheDayOf(card) })),
    ).toEqual([{ id: first.cards[0]?.entryId, wordOfTheDay: { year: 2026, month: 10, day: 11 } }]);
  });

  it('can be reached by going back when the app reopens the same local day on another card', async () => {
    const records = new Map<string, string>();
    const time = fakeClock('2026-10-11T09:00:00+03:00');
    const first = await run({ records, clock: time.clock });
    await first.show(0);
    await first.show(1);
    await first.show(2);

    const reopened = await run({ records, clock: fakeClock('2026-10-11T21:00:00+03:00').clock });

    expect(entryIdsOf(reopened.cards)).toEqual(entryIdsOf(first.cards.slice(0, 3)));
    expect(wordOfTheDayOf(reopened.cards[0])).toEqual({ year: 2026, month: 10, day: 11 });
    expect(reopened.startPosition).toBe(2);
  });

  it('is chosen again in the place of the Hidden one, and kept so when the app reopens the same local day', async () => {
    const records = new Map<string, string>();
    const app = await runApp({ records, clock: fakeClock('2026-10-11T09:00:00+03:00').clock });
    const { feed } = app;
    await feed.show(0);
    await feed.show(1);
    const hidden = feed.cards[0]?.entryId ?? '';
    await app.hide({ kind: 'entry', entryId: hidden });

    const reopened = await run({ records, clock: fakeClock('2026-10-11T21:00:00+03:00').clock });
    await reopened.show(reopened.startPosition);

    expect(entryIdsOf(reopened.cards).slice(0, 2)).toEqual(entryIdsOf(feed.cards).slice(0, 2));
    expect(wordOfTheDayOf(reopened.cards[0])).toEqual({ year: 2026, month: 10, day: 11 });
    expect(entryIdsOf(reopened.cards)).not.toContain(hidden);
  });

  it('opens the day with the card of the Word chosen in place of the Hidden one, which never comes again as an ordinary card that day', async () => {
    const app = await runApp({ clock: fakeClock('2026-10-11T09:00:00+03:00').clock });
    const { feed } = app;
    await feed.show(0);
    const hidden = feed.cards[0]?.entryId ?? '';
    await app.hide({ kind: 'entry', entryId: hidden });
    const standIn = feed.cards.find((card) => wordOfTheDayOf(card) !== undefined)?.entryId;
    expect(standIn).toBeDefined();
    expect(standIn).not.toBe(hidden);

    // Every card swiped past at once: nothing is Seen, so the Cycle offers them again.
    for (let card = 0; card < 2 * liveIds.length; card++) await feed.next();

    expect(entryIdsOf(feed.cards).filter((id) => id === standIn)).toHaveLength(1);
  });

  it('starts the new local day in a Feed left open over midnight', async () => {
    const time = fakeClock('2026-10-11T23:58:00+03:00');
    const app = await runApp({ clock: time.clock });
    const { feed } = app;
    await feed.show(0);
    await feed.next();

    // The shell's timer tells the composition when the next local day starts.
    time.advance(5 * 60_000);
    await app.resume();
    const card = await feed.next();

    expect(wordOfTheDayOf(card)).toEqual({ year: 2026, month: 10, day: 12 });
    expect(entryIdsOf(feed.cards.slice(0, 2))).not.toContain(card?.entryId);
    expect(wordOfTheDayOf(await feed.next())).toBeUndefined();
  });

  it('starts the new local day in a Feed left open over midnight when the Dashboard chose its Word of the Day before the composition turned to it', async () => {
    const time = fakeClock('2026-10-11T23:58:00+03:00');
    const app = await runApp({ clock: time.clock });
    const { feed } = app;
    await feed.show(0);
    await feed.next();
    time.advance(5 * 60_000);
    const chosen = await feed.wordOfTheDay();
    // A change of eligibility the Feed follows before the composition turns to the new day.
    const other = liveIds.find(
      (id) => id !== chosen?.wordId && !entryIdsOf(feed.cards).includes(id),
    );
    await app.hide({ kind: 'entry', entryId: other ?? '' });

    await app.resume();
    const card = await feed.next();

    expect(wordOfTheDayOf(card)).toEqual({ year: 2026, month: 10, day: 12 });
    expect(card?.entryId).toBe(chosen?.wordId);
  });

  it('says the local day the composition turned to, tells the subscribers when it turns to the next, and gives its Word of the Day', async () => {
    const time = fakeClock('2026-10-11T23:58:00+03:00');
    const app = await runApp({ clock: time.clock });
    const { feed } = app;
    /** The day each subscriber call finds. */
    const told: unknown[] = [];
    feed.subscribe(() => told.push(feed.today));
    expect(feed.today).toEqual({ year: 2026, month: 10, day: 11 });
    await feed.show(0);

    // Midnight passes, and nothing tells the composition yet: the Feed keeps the day it turned to.
    time.advance(5 * 60_000);
    expect(feed.today).toEqual({ year: 2026, month: 10, day: 11 });

    await app.resume();
    expect(feed.today).toEqual({ year: 2026, month: 10, day: 12 });
    expect(told).toContainEqual({ year: 2026, month: 10, day: 12 });
    expect(wordOfTheDayOf(await feed.next())).toEqual({ year: 2026, month: 10, day: 12 });
  });

  it("chooses the new local day's Word of the Day for the Dashboard before its card comes, past the cards shown, and its card then shows that Word", async () => {
    const time = fakeClock('2026-10-11T23:58:00+03:00');
    const app = await runApp({ clock: time.clock });
    const { feed } = app;
    await feed.show(0);
    await feed.next();
    time.advance(5 * 60_000);
    await app.resume();

    const chosen = await feed.wordOfTheDay();

    expect(chosen?.date).toEqual({ year: 2026, month: 10, day: 12 });
    expect(entryIdsOf(feed.cards)).not.toContain(chosen?.wordId);
    const card = await feed.next();
    expect(wordOfTheDayOf(card)).toEqual({ year: 2026, month: 10, day: 12 });
    expect(card?.entryId).toBe(chosen?.wordId);
  });

  it('opens the new local day on its Word of the Day, in place of the card got ready the day before, when the app comes back from the background on a new local day', async () => {
    const time = fakeClock('2026-10-11T23:58:00+03:00');
    const app = await runApp({ clock: time.clock });
    const { feed } = app;
    await feed.show(0);
    await feed.show(undefined);
    /** The reader's position each subscriber call finds. */
    const told: number[] = [];
    feed.subscribe(() => told.push(feed.position));

    time.advance(8 * 60 * 60_000);
    await app.resume();

    // The reader's place is on it before the shell tells the card on screen.
    expect(feed.cards).toHaveLength(2);
    expect(feed.position).toBe(1);
    expect(wordOfTheDayOf(feed.cards[1])).toEqual({ year: 2026, month: 10, day: 12 });
    expect(feed.cards[1]?.entryId).not.toBe(feed.cards[0]?.entryId);
    expect(told.at(-1)).toBe(1);

    await feed.show(feed.position);
    expect(feed.position).toBe(1);
    expect(feed.cards.filter((card) => wordOfTheDayOf(card)?.day === 12)).toHaveLength(1);
  });

  it('opens the new local day on its Word of the Day when the app comes back to a new local day before the composition turns to it', async () => {
    const records = new Map<string, string>();
    const time = fakeClock('2026-10-11T23:58:00+03:00');
    const app = await runApp({ records, clock: time.clock });
    const { feed } = app;
    await feed.show(0);
    await feed.show(undefined);

    // The card comes back on screen before the composition hears of the foreground.
    time.advance(8 * 60 * 60_000);
    await feed.show(0);
    await app.resume();

    // On screen, it has the next card ready after it.
    expect(feed.cards).toHaveLength(3);
    expect(feed.position).toBe(1);
    expect(wordOfTheDayOf(feed.cards[1])).toEqual({ year: 2026, month: 10, day: 12 });
    expect(wordOfTheDayOf(feed.cards[2])).toBeUndefined();
    // The card that came back for a moment was not read, and the reader's place is kept on the Word of the Day.
    expect(records.has(`feed.seen.${feed.cards[0]?.entryId ?? ''}`)).toBe(false);
    const reopened = await run({ records, clock: time.clock });
    expect(reopened.cards[reopened.startPosition]?.entryId).toBe(feed.cards[1]?.entryId);
  });

  it('opens the new local day on its Word of the Day when the reader comes back to the Feed from another screen on a new local day', async () => {
    const time = fakeClock('2026-10-11T23:58:00+03:00');
    const app = await runApp({ clock: time.clock });
    const { feed } = app;
    await feed.show(0);
    await feed.show(1);
    await feed.show(2);
    // The reader goes back a card, then to another screen, where midnight passes.
    await feed.show(1);
    await feed.show(undefined);
    const before = feed.cards.length;

    time.advance(5 * 60_000);
    await app.resume();

    expect(feed.position).toBe(feed.cards.length - 1);
    expect(wordOfTheDayOf(feed.cards[feed.position])).toEqual({ year: 2026, month: 10, day: 12 });
    // The cards of the day before stay behind it, to go back to.
    expect(feed.cards.length).toBeGreaterThanOrEqual(before);
  });

  it('keeps the reader on the card they swiped to once back on a new local day, and gives the Word of the Day next', async () => {
    const time = fakeClock('2026-10-11T23:58:00+03:00');
    const app = await runApp({ clock: time.clock });
    const { feed } = app;
    await feed.show(0);
    await feed.show(undefined);

    // Back before the composition hears of it, and on to the next card.
    time.advance(8 * 60 * 60_000);
    await feed.show(0);
    await feed.show(1);
    await app.resume();

    expect(feed.position).toBe(1);
    expect(wordOfTheDayOf(feed.cards[1])).toBeUndefined();
    expect(wordOfTheDayOf(feed.cards[2])).toEqual({ year: 2026, month: 10, day: 12 });
  });

  it('keeps the card got ready the day before when a new local day starts with a card on screen, and comes after the next swipe', async () => {
    const time = fakeClock('2026-10-11T23:58:00+03:00');
    const app = await runApp({ clock: time.clock });
    const { feed } = app;
    await feed.show(0);
    const ready = feed.cards[1];

    // The shell's timer tells the composition when the next local day starts.
    time.advance(5 * 60_000);
    await app.resume();

    expect(feed.cards).toHaveLength(2);
    expect(feed.cards[1]).toBe(ready);

    await feed.show(1);

    expect(feed.cards).toHaveLength(3);
    expect(feed.cards[1]).toBe(ready);
    expect(wordOfTheDayOf(feed.cards[2])).toEqual({ year: 2026, month: 10, day: 12 });
  });

  it('comes next, in place of the card got ready the day before, when the card on screen is reported again on a new local day', async () => {
    const time = fakeClock('2026-10-11T23:58:00+03:00');
    const app = await runApp({ clock: time.clock });
    const { feed } = app;
    await feed.show(0);
    time.advance(5 * 60_000);
    await app.resume();

    await feed.show(0);

    expect(feed.cards).toHaveLength(2);
    expect(wordOfTheDayOf(feed.cards[1])).toEqual({ year: 2026, month: 10, day: 12 });
  });
});

describe('Corrections in the Feed', () => {
  const liveCorrections = ['c_live0', 'c_live1', 'c_live2', 'c_live3'].map((id) => correction(id));
  const corrections = [...liveCorrections, correction('c_retired', { retired: true })];
  const liveCorrectionIds = liveCorrections.map(({ id }) => id);

  /** 'W' for a Word card, 'C' for a Correction card. */
  const kindsOf = (ids: readonly string[]) =>
    ids.map((id) => (id.startsWith('c_') ? 'C' : 'W')).join('');

  /** Shows the card at `position` for `ms`, as the UI reports it. */
  async function look(
    feed: Feed,
    time: ReturnType<typeof fakeClock>,
    position: number,
    ms: number,
  ) {
    await feed.show(position);
    time.advance(ms);
    await feed.show(undefined);
  }

  it('mixes a Correction in as every fifth card while unseen Corrections remain', async () => {
    const ids = await walk(await run({ corrections }));

    expect(kindsOf(ids.slice(0, 10))).toBe('WWWWCWWWWC');
  });

  it('offers every live Correction once and never a Retired Correction, after the Words when the Words run out first', async () => {
    const ids = await walk(await run({ corrections }));

    expect(ids).toHaveLength(liveIds.length + liveCorrectionIds.length);
    expect(new Set(ids)).toEqual(new Set([...liveIds, ...liveCorrectionIds]));
    expect(kindsOf(ids)).toBe('WWWWCWWWWCWWCC');
  });

  it('offers Words only once every Correction was shown', async () => {
    const ids = await walk(await run({ corrections: [correction('c_only')] }));

    expect(kindsOf(ids)).toBe('WWWWCWWWWWW');
  });

  it('offers no Correction when the Corrections Feature Switch is off', async () => {
    const ids = await walk(await run({ corrections, correctionsSwitch: false }));

    expect(new Set(ids)).toEqual(new Set(liveIds));
  });

  it('gives a Correction card the Correction card model of its Correction', async () => {
    const feed = await run({ corrections });
    while (feed.cards.length < 5) await feed.next();

    const card = feed.cards[4];

    expect(card?.kind).toBe('correction');
    const name = card?.entryId?.slice(2) ?? '';
    expect(correctionCardOf(card)).toMatchObject({
      kind: 'correction',
      correctionId: card?.entryId,
      nonStandardForm: `not ${name}`,
      mainEquivalent: name,
      otherEquivalents: [`also ${name}`],
      correctionType: 'calque',
    });
  });

  it('marks a Correction Seen after the dwell, never offering it again in the Cycle, and not after a quick swipe', async () => {
    const records = new Map<string, string>();
    const time = fakeClock('2026-10-11T09:00:00+03:00');
    const feed = await run({ records, corrections, clock: time.clock });
    while (feed.cards.length < 10) await feed.next();
    const [read, skipped] = [feed.cards[4]?.entryId, feed.cards[9]?.entryId];

    await look(feed, time, 4, SEEN_DWELL_MS);
    await look(feed, time, 9, 300);

    const nextDay = fakeClock('2026-10-12T09:00:00+03:00').clock;
    const unseen = await walk(await run({ records, corrections, clock: nextDay }));
    expect(unseen).not.toContain(read);
    expect(unseen).toContain(skipped);
  });

  it('goes on offering the unseen Corrections once every Word is Seen, so the Cycle covers them too', async () => {
    const small = [word('w_one'), word('w_two')];
    const time = fakeClock('2026-10-11T09:00:00+03:00');
    const feed = await run({ words: small, corrections: [correction('c_one')], clock: time.clock });
    await feed.next();
    await look(feed, time, 0, SEEN_DWELL_MS);
    await look(feed, time, 1, SEEN_DWELL_MS);

    // The card the Feed got ready while the last Word was on screen.
    expect(feed.cards[2]?.entryId).toBe('c_one');
  });

  it('ends the Cycle only once every live Word and Correction is Seen, and starts the next one with the Corrections unseen again', async () => {
    const small = [word('w_one'), word('w_two')];
    const smallCorrections = [correction('c_one'), correction('c_old', { retired: true })];
    const time = fakeClock('2026-10-11T09:00:00+03:00');
    const feed = await run({ words: small, corrections: smallCorrections, clock: time.clock });

    // The Feed gets the next card ready while the reader looks at each card.
    const offered = [];
    for (let card = 0; card < 6; card++) {
      const position = feed.cards.length - 1;
      await feed.show(position);
      time.advance(SEEN_DWELL_MS);
      await feed.show(undefined);
      const next = feed.cards[position + 1];
      offered.push(next?.kind === 'end-of-cycle' ? 'end' : next?.entryId);
    }

    // After the Word of the Day: the other Word, the Correction, the end, then a new Cycle.
    expect(offered.slice(0, 2)).toEqual([expect.stringMatching(/^w_/), 'c_one']);
    expect(offered[2]).toBe('end');
    // The new Cycle leaves out today's Word of the Day, so it ends sooner.
    expect(new Set(offered.slice(3))).toEqual(new Set([offered[0], 'c_one', 'end']));
  });

  it('ends the Cycle after the Words alone when the Corrections Feature Switch is off', async () => {
    const small = [word('w_one'), word('w_two')];
    const time = fakeClock('2026-10-11T09:00:00+03:00');
    const feed = await run({
      words: small,
      corrections: [correction('c_one')],
      correctionsSwitch: false,
      clock: time.clock,
    });
    await feed.next();
    await look(feed, time, 0, SEEN_DWELL_MS);
    await look(feed, time, 1, SEEN_DWELL_MS);

    // The card the Feed got ready while the last Word was on screen.
    expect(feed.cards[2]?.kind).toBe('end-of-cycle');
  });

  it('opens on the Correction card the reader was on when the app reopens the same day', async () => {
    const records = new Map<string, string>();
    const time = fakeClock('2026-10-11T09:00:00+03:00');
    const feed = await run({ records, corrections, clock: time.clock });
    while (feed.cards.length < 5) await feed.next();
    await feed.show(4);

    const reopened = await run({
      records,
      corrections,
      clock: fakeClock('2026-10-11T21:00:00+03:00').clock,
    });

    const card = reopened.cards[reopened.startPosition];
    expect(card?.entryId).toBe(feed.cards[4]?.entryId);
    expect(correctionCardOf(card)?.correctionId).toBe(feed.cards[4]?.entryId);
  });

  describe('a Word linked to a Correction («Часто кажуть»)', () => {
    const linked = { ...word('w_protiahom'), correctionIds: ['c_protiazi', 'c_retired'] };
    const words = [linked, ...liveIds.map((id) => word(id))];
    const linkedCorrections = [
      correction('c_protiazi'),
      correction('c_retired', { retired: true }),
      ...liveCorrections,
    ];

    /** A Feed whose card at `position` is the linked Word, with the next card ready. */
    async function feedOnLinkedWord(options: Parameters<typeof run>[0] = {}) {
      const feed = await run({ words, corrections: linkedCorrections, ...options });
      while (!feed.cards.some((card) => card.entryId === linked.id)) await feed.next();
      const position = feed.cards.findIndex((card) => card.entryId === linked.id);
      if (feed.cards.length === position + 1) await feed.next();
      return { feed, position };
    }

    it('shows the live Corrections the Word links on its card', async () => {
      const { feed, position } = await feedOnLinkedWord();

      expect(wordCardOf(feed.cards[position])?.linkedCorrections).toEqual([
        { correctionId: 'c_protiazi', nonStandardForm: 'not protiazi' },
      ]);
    });

    it('opens the linked Correction as the card right after the Word, and goes on after it', async () => {
      const { feed, position } = await feedOnLinkedWord();
      const before = feed.cards.map((card) => card.entryId);
      expect(before).not.toContain('c_protiazi');

      const opened = await feed.openLinkedCorrection(position, 'c_protiazi');

      expect(opened).toBe(position + 1);
      const card: FeedCard | undefined = feed.cards[position + 1];
      expect(card?.entryId).toBe('c_protiazi');
      expect(correctionCardOf(card)?.mainEquivalent).toBe('protiazi');
      expect(feed.cards.map((shown) => shown.entryId)).toEqual([
        ...before.slice(0, position + 1),
        'c_protiazi',
        ...before.slice(position + 1),
      ]);
      const next = await feed.next();
      expect(next?.entryId).not.toBe('c_protiazi');
      expect(before).not.toContain(next?.entryId);
    });

    it('opens nothing from a card that is no Word, past the cards, or for a Correction the Word does not link', async () => {
      const { feed, position } = await feedOnLinkedWord();
      while (!feed.cards.some((card) => card.kind === 'correction')) await feed.next();
      const onCorrection = feed.cards.findIndex((card) => card.kind === 'correction');
      const before = feed.cards;
      const unlinked = liveCorrections[0]?.id ?? '';

      expect(await feed.openLinkedCorrection(onCorrection, 'c_protiazi')).toBeUndefined();
      expect(await feed.openLinkedCorrection(feed.cards.length, 'c_protiazi')).toBeUndefined();
      expect(await feed.openLinkedCorrection(position, unlinked)).toBeUndefined();
      expect(feed.cards).toBe(before);
    });

    it('tells the subscribers of the Correction it opens', async () => {
      const { feed, position } = await feedOnLinkedWord();
      const told: (readonly FeedCard[])[] = [];
      feed.subscribe(() => told.push(feed.cards));

      await feed.openLinkedCorrection(position, 'c_protiazi');

      expect(told).toEqual([feed.cards]);
    });

    it('opens the same card again when tapped twice', async () => {
      const { feed, position } = await feedOnLinkedWord();
      await feed.openLinkedCorrection(position, 'c_protiazi');
      const count = feed.cards.length;

      expect(await feed.openLinkedCorrection(position, 'c_protiazi')).toBe(position + 1);
      expect(feed.cards).toHaveLength(count);
    });

    it('marks the opened Correction Seen after the dwell, like any card', async () => {
      const records = new Map<string, string>();
      const time = fakeClock('2026-10-11T09:00:00+03:00');
      const { feed, position } = await feedOnLinkedWord({ records, clock: time.clock });
      const opened = await feed.openLinkedCorrection(position, 'c_protiazi');

      expect(opened).toBe(position + 1);
      await look(feed, time, position + 1, SEEN_DWELL_MS);

      const nextDay = fakeClock('2026-10-12T09:00:00+03:00').clock;
      const unseen = await walk(
        await run({ records, words, corrections: linkedCorrections, clock: nextDay }),
      );
      expect(unseen).not.toContain('c_protiazi');
    });

    it('opens nothing for a Correction the Word does not link, or links but is retired', async () => {
      const { feed, position } = await feedOnLinkedWord();
      const count = feed.cards.length;

      expect(await feed.openLinkedCorrection(position, 'c_retired')).toBeUndefined();
      expect(await feed.openLinkedCorrection(position, 'c_live0')).toBeUndefined();
      expect(feed.cards).toHaveLength(count);
    });

    it('drops the link to a Correction the reader hides, opens none, and links it again once unhidden', async () => {
      const app = await runApp({ words, corrections: linkedCorrections });
      const { feed } = app;
      while (!feed.cards.some((card) => card.entryId === linked.id)) await feed.next();
      const position = feed.cards.findIndex((card) => card.entryId === linked.id);
      const link = { correctionId: 'c_protiazi', nonStandardForm: 'not protiazi' };
      expect(wordCardOf(feed.cards[position])?.linkedCorrections).toEqual([link]);

      await app.hide({ kind: 'entry', entryId: 'c_protiazi' });

      expect(wordCardOf(feed.cards[position])?.linkedCorrections).toEqual([]);
      expect(await feed.openLinkedCorrection(position, 'c_protiazi')).toBeUndefined();
      expect(feed.cards.map((card) => card.entryId)).not.toContain('c_protiazi');

      await app.hiddenEntries.restore('c_protiazi');

      expect(wordCardOf(feed.cards[position])?.linkedCorrections).toEqual([link]);
      expect(await feed.openLinkedCorrection(position, 'c_protiazi')).toBe(position + 1);
    });

    it('marks the Word Seen when the reader swipes on while a hide builds its card again', async () => {
      const pack = createMemoryContentPort({ words, corrections: linkedCorrections });
      let hold: (() => void) | undefined;
      let held: (() => void) | undefined;
      const reached = new Promise<void>((resolve) => (held = resolve));
      let holding = false;
      const content: ContentReadPort = {
        ...pack,
        async getEntries(ids) {
          if (holding && ids.includes(linked.id)) {
            holding = false;
            held?.();
            await new Promise<void>((resolve) => (hold = resolve));
          }
          return pack.getEntries(ids);
        },
      };
      const records = new Map<string, string>();
      const time = fakeClock('2026-10-11T09:00:00+03:00');
      const app = await runApp({ records, clock: time.clock, content });
      const { feed } = app;
      while (!feed.cards.some((card) => card.entryId === linked.id)) await feed.next();
      const position = feed.cards.findIndex((card) => card.entryId === linked.id);
      if (feed.cards.length === position + 1) await feed.next();
      await feed.show(position);
      time.advance(SEEN_DWELL_MS);

      holding = true;
      const hidden = app.hide({ kind: 'entry', entryId: 'c_protiazi' });
      await reached;
      // The swipe waits its turn behind the hide, which builds the Word card again.
      const swiped = feed.show(position + 1);
      hold?.();
      await Promise.all([hidden, swiped]);

      expect(wordCardOf(feed.cards[position])?.linkedCorrections).toEqual([]);
      expect(records.get(`feed.seen.${linked.id}`)).toBeDefined();
    });

    it('builds again only the Word cards whose links a hide changes, and keeps every other card as it was', async () => {
      const app = await runApp({ words, corrections: linkedCorrections });
      const { feed } = app;
      while (!feed.cards.some((card) => card.entryId === linked.id)) await feed.next();
      await feed.next();
      const before = feed.cards;
      const position = before.findIndex((card) => card.entryId === linked.id);

      await app.hide({ kind: 'entry', entryId: 'c_protiazi' });

      expect(feed.cards.map((card) => card.entryId)).toEqual(before.map((card) => card.entryId));
      feed.cards.forEach((card, at) => {
        if (at === position) expect(card).not.toBe(before[at]);
        else expect(card).toBe(before[at]);
      });
    });

    it('reads again only the Words whose links a change of eligibility touches', async () => {
      const pack = createMemoryContentPort({ words, corrections: linkedCorrections });
      const read: string[] = [];
      const content: ContentReadPort = {
        ...pack,
        getEntries(ids) {
          read.push(...ids);
          return pack.getEntries(ids);
        },
      };
      const app = await runApp({ content });
      const { feed } = app;
      while (!feed.cards.some((card) => card.entryId === linked.id)) await feed.next();
      await feed.next();
      const position = feed.cards.findIndex((card) => card.entryId === linked.id);
      const others = new Set(
        feed.cards.flatMap((card) =>
          card.kind === 'word' && card.entryId !== linked.id ? [card.entryId] : [],
        ),
      );
      expect(others.size).toBeGreaterThan(0);
      const othersRead = () => read.filter((id) => others.has(id));

      read.length = 0;
      await app.hide({ kind: 'entry', entryId: 'c_protiazi' });
      expect(wordCardOf(feed.cards[position])?.linkedCorrections).toEqual([]);
      expect(othersRead()).toEqual([]);

      await app.hiddenEntries.restore('c_protiazi');
      expect(wordCardOf(feed.cards[position])?.linkedCorrections).toEqual([
        { correctionId: 'c_protiazi', nonStandardForm: 'not protiazi' },
      ]);
      expect(othersRead()).toEqual([]);

      // A Correction no Word links: no Word is read again.
      const unlinked = liveCorrections[0]?.id ?? '';
      const before = feed.cards.filter((card) => card.kind === 'word');
      read.length = 0;
      await app.hide({ kind: 'entry', entryId: unlinked });
      await app.hiddenEntries.restore(unlinked);
      expect(read.filter((id) => id.startsWith('w_'))).toEqual([]);
      expect(feed.cards.filter((card) => card.kind === 'word')).toEqual(before);
    });

    it('links no Correction the Language Pack lists under no kind, by the one rule the Cycle covers Corrections, and opens none', async () => {
      const pack = createMemoryContentPort({ words, corrections: linkedCorrections });
      const content: ContentReadPort = {
        ...pack,
        async listIds(kind: EntryKind, categoryId?: string) {
          const listed =
            categoryId === undefined || (kind !== 'word' && kind !== 'correction')
              ? await pack.listIds(kind)
              : await pack.listIds(kind, categoryId);
          return listed.filter((id) => id !== 'c_protiazi');
        },
      };
      const { feed, position } = await feedOnLinkedWord({ content });
      expect(wordCardOf(feed.cards[position])?.linkedCorrections).toEqual([]);
      const count = feed.cards.length;

      expect(await feed.openLinkedCorrection(position, 'c_protiazi')).toBeUndefined();
      expect(feed.cards).toHaveLength(count);
    });

    it('links no Correction, and opens none, when the Corrections Feature Switch is off', async () => {
      const { feed, position } = await feedOnLinkedWord({ correctionsSwitch: false });

      expect(wordCardOf(feed.cards[position])?.linkedCorrections).toEqual([]);
      expect(await feed.openLinkedCorrection(position, 'c_protiazi')).toBeUndefined();
    });
  });
});

describe('buildEntryCard', () => {
  const entries = createEntries({
    content: createMemoryContentPort({ words: pack, corrections: [correction('c_calque')] }),
    edition: editionWith(true),
    comparison: testComparison,
    choices: EVERYTHING_IN,
  });

  it('builds the card of a Word, or of a Correction, from the Entries', async () => {
    const wordCard = await buildEntryCard(entries, word('w_live0'));
    const correctionCard = await buildEntryCard(entries, correction('c_calque'));

    expect(wordCardOf(wordCard)?.wordId).toBe('w_live0');
    expect(wordOfTheDayOf(wordCard)).toBeUndefined();
    expect(correctionCardOf(correctionCard)?.correctionId).toBe('c_calque');
  });

  it('marks the card of a Word as the Word of the Day of the day it is given', async () => {
    const day = { year: 2026, month: 10, day: 11 };

    expect(wordOfTheDayOf(await buildEntryCard(entries, word('w_live0'), day))).toEqual(day);
  });
});

describe("today's Word of the Day", () => {
  /** 16 October 2026, 00:30 in Kyiv: still the 15th in UTC. */
  const clock: Clock = {
    now: () => new Date('2026-10-15T21:30:00Z'),
    timeZone: () => 'Europe/Kyiv',
  };
  const card = (wordOfTheDay?: WordFeedCard['wordOfTheDay']) =>
    ({
      kind: 'word',
      entryId: 'w_one',
      model: {} as WordFeedCard['model'],
      ...(wordOfTheDay === undefined ? {} : { wordOfTheDay }),
    }) satisfies WordFeedCard;

  it("is the card of the Word of the Day of the reader's local day", () => {
    expect(isTodaysWordOfTheDay(card({ year: 2026, month: 10, day: 16 }), clock)).toBe(true);
  });

  it("is not the card of an earlier day's Word of the Day, still in the Feed after midnight", () => {
    expect(isTodaysWordOfTheDay(card({ year: 2026, month: 10, day: 15 }), clock)).toBe(false);
  });

  it('is not the card of any other Word', () => {
    expect(isTodaysWordOfTheDay(card(), clock)).toBe(false);
  });
});

describe('Idioms in the Feed', () => {
  const liveIdioms = ['i_live0', 'i_live1', 'i_live2'].map((id) => idiom(id));
  const idioms = [...liveIdioms, idiom('i_retired', { retired: true })];
  const liveIdiomIds = liveIdioms.map(({ id }) => id);
  const corrections = ['c_live0', 'c_live1', 'c_live2', 'c_live3'].map((id) => correction(id));

  /** 'W' for a Word card, 'C' for a Correction card, 'I' for an Idiom card. */
  const kindsOf = (ids: readonly string[]) =>
    ids.map((id) => (id.startsWith('c_') ? 'C' : id.startsWith('i_') ? 'I' : 'W')).join('');

  /** Shows the card at `position` for `ms`, as the UI reports it. */
  async function look(
    feed: Feed,
    time: ReturnType<typeof fakeClock>,
    position: number,
    ms: number,
  ) {
    await feed.show(position);
    time.advance(ms);
    await feed.show(undefined);
  }

  it(`mixes an Idiom in as every ${String(IDIOM_EVERY)}th card of the Cycle while unseen Idioms remain, among the Corrections' turns`, async () => {
    const ids = await walk(await run({ corrections, idioms }));

    expect(kindsOf(ids.slice(0, 14))).toBe('WWWWCWIWWCWWWI');
  });

  it('offers every live Idiom once and never a Retired Idiom, after the Words when the Words run out first', async () => {
    const ids = await walk(await run({ corrections, idioms }));

    expect(ids).toHaveLength(liveIds.length + corrections.length + liveIdiomIds.length);
    expect(new Set(ids)).toEqual(
      new Set([...liveIds, ...corrections.map(({ id }) => id), ...liveIdiomIds]),
    );
    expect(kindsOf(ids)).toBe('WWWWCWIWWCWWWICCI');
  });

  it(`gives the card both turns fall on to the Correction, and the next card to the Idiom`, async () => {
    const collision = CORRECTION_EVERY * IDIOM_EVERY;
    const many = Array.from({ length: 30 }, (_, index) => word(`w_many${String(index)}`));
    const manyCorrections = Array.from({ length: 8 }, (_, index) =>
      correction(`c_many${String(index)}`),
    );
    const manyIdioms = Array.from({ length: 6 }, (_, index) => idiom(`i_many${String(index)}`));

    const ids = await walk(
      await run({ words: many, corrections: manyCorrections, idioms: manyIdioms }),
    );

    const expected = Array.from({ length: collision + 1 }, (_, index) => {
      const card = index + 1;
      if (card % CORRECTION_EVERY === 0) return 'C';
      return card % IDIOM_EVERY === 0 || card === collision + 1 ? 'I' : 'W';
    }).join('');
    expect(kindsOf(ids.slice(0, collision + 1))).toBe(expected);
  });

  it(`counts each turn from its kind's last card, so the Idiom the collision moved sets the next one ${String(IDIOM_EVERY)} cards after it`, async () => {
    const many = Array.from({ length: 30 }, (_, index) => word(`w_many${String(index)}`));
    const manyCorrections = Array.from({ length: 9 }, (_, index) =>
      correction(`c_many${String(index)}`),
    );
    const manyIdioms = Array.from({ length: 7 }, (_, index) => idiom(`i_many${String(index)}`));

    const ids = await walk(
      await run({ words: many, corrections: manyCorrections, idioms: manyIdioms }),
    );

    // Cards 28 to 45. Card 35 is both turns: the Correction takes it, the Idiom
    // card 36, and the next Idiom card 43, not 42.
    expect(kindsOf(ids.slice(27, 45))).toBe('IWCWWWWCIWWWCWWIWC');
  });

  it('ends the Idiom turns once every Idiom of the Cycle was shown, and Words take their cards', async () => {
    const ids = await walk(await run({ idioms: [idiom('i_only')] }));

    expect(kindsOf(ids)).toBe('WWWWWWIWWWW');
  });

  it('offers no Idiom when Idioms are out of the Mix, and mixes them in again once they are back', async () => {
    const app = await runApp({ corrections, idioms });
    await app.mix.setKind('idiom', false);

    const without = await walk(app.feed);

    expect(without.some((id) => id.startsWith('i_'))).toBe(false);
    expect(new Set(without)).toEqual(new Set([...liveIds, ...corrections.map(({ id }) => id)]));

    await app.mix.setKind('idiom', true);
    const after = await walk(app.feed);
    expect(after.filter((id) => id.startsWith('i_'))).toEqual(expect.arrayContaining(liveIdiomIds));
  });

  it('offers no Idiom when the Idioms Feature Switch is off', async () => {
    const ids = await walk(await run({ idioms, idiomsSwitch: false }));

    expect(new Set(ids)).toEqual(new Set(liveIds));
  });

  it('opens every local day on a Word of the Day that is a Word, never an Idiom', async () => {
    const records = new Map<string, string>();
    const few = [word('w_one'), word('w_two')];
    const days = ['2026-10-11', '2026-10-12', '2026-10-13'];

    for (const day of days) {
      const feed = await run({
        records,
        words: few,
        idioms,
        clock: fakeClock(`${day}T09:00:00+03:00`).clock,
      });
      expect(feed.cards[0]?.kind).toBe('word');
      expect(wordOfTheDayOf(feed.cards[0])).toEqual(
        expect.objectContaining({ day: Number(day.slice(-2)) }),
      );
    }
  });

  it('gives an Idiom card the Idiom card model of its Idiom', async () => {
    const feed = await run({ idioms });
    while (feed.cards.length < IDIOM_EVERY) await feed.next();

    const card = feed.cards[IDIOM_EVERY - 1];

    expect(card?.kind).toBe('idiom');
    const id = card?.entryId ?? '';
    expect(card?.kind === 'idiom' ? card.model : undefined).toMatchObject({
      kind: 'idiom',
      idiomId: id,
      expression: `to ${id.slice(2)}`,
      idiomType: 'idiom',
      primaryDefinition: 'A meaning.',
      sourceNames: ['Test source'],
    });
  });

  it('marks an Idiom Seen after the dwell, never offering it again in the Cycle, and not after a quick swipe', async () => {
    const records = new Map<string, string>();
    const time = fakeClock('2026-10-11T09:00:00+03:00');
    const feed = await run({ records, corrections, idioms, clock: time.clock });
    while (feed.cards.length < IDIOM_EVERY * 2) await feed.next();
    const [read, skipped] = [
      feed.cards[IDIOM_EVERY - 1]?.entryId,
      feed.cards[IDIOM_EVERY * 2 - 1]?.entryId,
    ];
    expect(kindsOf([read ?? '', skipped ?? ''])).toBe('II');

    await look(feed, time, IDIOM_EVERY - 1, SEEN_DWELL_MS);
    await look(feed, time, IDIOM_EVERY * 2 - 1, 300);

    const nextDay = fakeClock('2026-10-12T09:00:00+03:00').clock;
    const unseen = await walk(await run({ records, corrections, idioms, clock: nextDay }));
    expect(unseen).not.toContain(read);
    expect(unseen).toContain(skipped);
  });

  it('ends the Cycle only once every live Word, Correction and Idiom is Seen, and starts the next one with the Idioms unseen again', async () => {
    const small = [word('w_one'), word('w_two')];
    const smallIdioms = [idiom('i_one'), idiom('i_old', { retired: true })];
    const time = fakeClock('2026-10-11T09:00:00+03:00');
    const feed = await run({
      words: small,
      corrections: [correction('c_one')],
      idioms: smallIdioms,
      clock: time.clock,
    });

    // The Feed gets the next card ready while the reader looks at each card.
    const offered = [];
    for (let card = 0; card < 8; card++) {
      const position = feed.cards.length - 1;
      await feed.show(position);
      time.advance(SEEN_DWELL_MS);
      await feed.show(undefined);
      const next = feed.cards[position + 1];
      offered.push(next?.kind === 'end-of-cycle' ? 'end' : next?.entryId);
    }

    // After the Word of the Day: the other Word, the Correction, the Idiom, the end, then a new Cycle.
    expect(offered.slice(0, 3)).toEqual([expect.stringMatching(/^w_/), 'c_one', 'i_one']);
    expect(offered[3]).toBe('end');
    // The new Cycle leaves out today's Word of the Day, so it ends sooner.
    expect(new Set(offered.slice(4))).toEqual(new Set([offered[0], 'c_one', 'i_one', 'end']));
  });

  it('opens on the Idiom card the reader was on when the app reopens the same day', async () => {
    const records = new Map<string, string>();
    const time = fakeClock('2026-10-11T09:00:00+03:00');
    const feed = await run({ records, idioms, clock: time.clock });
    while (feed.cards.length < IDIOM_EVERY) await feed.next();
    await feed.show(IDIOM_EVERY - 1);
    const idiomId = feed.cards[IDIOM_EVERY - 1]?.entryId;

    const reopened = await run({ records, idioms, clock: time.clock });

    expect(reopened.cards[reopened.startPosition]?.kind).toBe('idiom');
    expect(reopened.cards[reopened.startPosition]?.entryId).toBe(idiomId);
  });
});

describe('Synonym Rows and Tips in the Feed', () => {
  /** A live Synonym Row of two plain members. */
  const synonymRow = (id: string, overrides: Partial<SynonymRow> = {}): SynonymRow => ({
    kind: 'synonymRow',
    id,
    dominant: { text: 'іти', stress: [2] },
    meaning: 'Рухатися пішки.',
    members: [
      { text: 'простувати', stress: [6] },
      { text: 'чимчикувати', stress: [6] },
    ],
    sources: [{ title: 'Test source' }],
    retired: false,
    ...overrides,
  });
  /** A live Tip with a non-standard form. */
  const tip = (id: string, overrides: Partial<Tip> = {}): Tip => ({
    kind: 'tip',
    id,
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
    ...overrides,
  });

  const many = <Entry>(count: number, prefix: string, make: (id: string) => Entry) =>
    Array.from({ length: count }, (_, index) => make(`${prefix}${String(index)}`));
  const manyWords = many(120, 'w_many', (id) => word(id));
  const manyRows = many(14, 'r_many', (id) => synonymRow(id));
  const manyTips = many(12, 't_many', (id) => tip(id));
  const liveRows = [synonymRow('r_live0'), synonymRow('r_live1')];
  const liveTips = [tip('t_live0'), tip('t_live1')];
  const rows = [...liveRows, synonymRow('r_retired', { retired: true })];
  const tips = [...liveTips, tip('t_retired', { retired: true })];

  /** 'W' for a Word card, 'C', 'I', 'R' and 'T' for a Correction, an Idiom, a Synonym Row and a Tip card. */
  const kindsOf = (ids: readonly string[]) =>
    ids.map((id) => ({ c: 'C', i: 'I', r: 'R', t: 'T' })[id[0] ?? ''] ?? 'W').join('');

  /**
   * The kinds of the cards 1 to `length` when each turn comes every so many
   * cards from the first card, before any two turns fall on one card.
   */
  const everyNth = (length: number, turns: readonly (readonly [string, number])[]) =>
    Array.from({ length }, (_, index) => {
      const card = index + 1;
      return turns.find(([, every]) => card % every === 0)?.[0] ?? 'W';
    }).join('');

  /** Shows the card at `position` for `ms`, as the UI reports it. */
  async function look(
    feed: Feed,
    time: ReturnType<typeof fakeClock>,
    position: number,
    ms: number,
  ) {
    await feed.show(position);
    time.advance(ms);
    await feed.show(undefined);
  }

  it(`gives a Synonym Row every ${String(SYNONYM_ROW_EVERY)}th card and a Tip every ${String(TIP_EVERY)}th over a long Feed, each counted from its kind's last card`, async () => {
    const ids = await walk(await run({ words: manyWords, synonymRows: manyRows, tips: manyTips }));

    const collision = SYNONYM_ROW_EVERY * TIP_EVERY;
    // Card 99 is both turns: the row takes it, the Tip card 100, and the next
    // Tip card 111, not 110, while the next row is card 108.
    const expected =
      everyNth(collision, [
        ['R', SYNONYM_ROW_EVERY],
        ['T', TIP_EVERY],
      ]) + 'TWWWWWWWRWWT';
    expect(kindsOf(ids.slice(0, expected.length))).toBe(expected);
  });

  it.each([
    ['C', 'R', CORRECTION_EVERY, SYNONYM_ROW_EVERY],
    ['I', 'R', IDIOM_EVERY, SYNONYM_ROW_EVERY],
    ['C', 'T', CORRECTION_EVERY, TIP_EVERY],
    ['I', 'T', IDIOM_EVERY, TIP_EVERY],
    ['R', 'T', SYNONYM_ROW_EVERY, TIP_EVERY],
  ] as const)(
    'gives the card the turns of %s and %s fall on to the first, and the next card to the second',
    async (first, second, firstEvery, secondEvery) => {
      const collision = firstEvery * secondEvery;
      const ofKind = {
        C: { corrections: many(12, 'c_many', (id) => correction(id)) },
        I: { idioms: many(12, 'i_many', (id) => idiom(id)) },
        R: { synonymRows: manyRows },
        T: { tips: manyTips },
      };

      const ids = await walk(await run({ words: manyWords, ...ofKind[first], ...ofKind[second] }));

      const expected =
        everyNth(collision, [
          [first, firstEvery],
          [second, secondEvery],
        ]) + second;
      expect(kindsOf(ids.slice(0, collision + 1))).toBe(expected);
    },
  );

  it('gives the card the turns of a Correction, an Idiom and a Synonym Row fall on to the Correction, then the Idiom, then the row', async () => {
    // The Correction's turn comes every fifth card, the Idiom's every seventh
    // and the row's every ninth: card 35 is the Correction's and the Idiom's,
    // so the Idiom takes card 36, which is the row's turn too; the row takes 37.
    // Cards 28 to 38:
    const ids = await walk(
      await run({
        words: manyWords,
        corrections: many(12, 'c_many', (id) => correction(id)),
        idioms: many(12, 'i_many', (id) => idiom(id)),
        synonymRows: manyRows,
      }),
    );

    expect(kindsOf(ids.slice(27, 38))).toBe('IWCWWWWCIRW');
  });

  it('ends the turns of a kind once each of its Entries of the Cycle was shown, and Words take their cards', async () => {
    const ids = await walk(
      await run({ words: manyWords, synonymRows: [synonymRow('r_only')], tips: [tip('t_only')] }),
    );

    expect(kindsOf(ids.slice(0, 30))).toBe(`WWWWWWWWRWT${'W'.repeat(19)}`);
  });

  it('offers every live Synonym Row and Tip once and never a Retired one, after the Words when the Words run out first', async () => {
    const ids = await walk(await run({ synonymRows: rows, tips }));

    expect(new Set(ids)).toEqual(
      new Set([...liveIds, ...liveRows.map(({ id }) => id), ...liveTips.map(({ id }) => id)]),
    );
    expect(ids).toHaveLength(liveIds.length + liveRows.length + liveTips.length);
    expect(kindsOf(ids)).toBe('WWWWWWWWRWTWRT');
  });

  it.each([
    ['synonymRow', 'r_'],
    ['tip', 't_'],
  ] as const)(
    'offers no %s when its kind is out of the Mix, and mixes them in again once it is back',
    async (kind, prefix) => {
      const app = await runApp({ synonymRows: rows, tips });
      await app.mix.setKind(kind, false);

      const without = await walk(app.feed);

      expect(without.some((id) => id.startsWith(prefix))).toBe(false);

      await app.mix.setKind(kind, true);
      const after = await walk(app.feed);
      expect(after.filter((id) => id.startsWith(prefix))).toHaveLength(2);
    },
  );

  it('offers no Synonym Row or Tip when their Feature Switches are off', async () => {
    const ids = await walk(
      await run({ synonymRows: rows, tips, synonymRowsSwitch: false, tipsSwitch: false }),
    );

    expect(new Set(ids)).toEqual(new Set(liveIds));
  });

  it('gives a Synonym Row card the Synonym Row card model of its row, and a Tip card the Tip card model of its Tip', async () => {
    const feed = await run({ words: manyWords, synonymRows: rows, tips });
    while (feed.cards.length < TIP_EVERY) await feed.next();

    const [rowCard, tipCard] = [feed.cards[SYNONYM_ROW_EVERY - 1], feed.cards[TIP_EVERY - 1]];

    expect(rowCard?.entryId).toMatch(/^r_live/);
    expect(rowCard).toMatchObject({
      kind: 'synonymRow',
      model: {
        kind: 'synonymRow',
        synonymRowId: rowCard?.entryId,
        meaning: 'Рухатися пішки.',
        sourceNames: ['Test source'],
      },
    });
    expect(tipCard?.entryId).toMatch(/^t_live/);
    expect(tipCard).toMatchObject({
      kind: 'tip',
      model: { kind: 'tip', tipId: tipCard?.entryId, title: 'Котра година?' },
    });
  });

  it('marks a Synonym Row and a Tip Seen after the dwell, never offering them again in the Cycle, and not after a quick swipe', async () => {
    const records = new Map<string, string>();
    const time = fakeClock('2026-10-11T09:00:00+03:00');
    const options = { records, words: manyWords, synonymRows: rows, tips };
    const feed = await run({ ...options, clock: time.clock });
    while (feed.cards.length < SYNONYM_ROW_EVERY * 2) await feed.next();
    const read = [SYNONYM_ROW_EVERY - 1, TIP_EVERY - 1];
    const skipped = SYNONYM_ROW_EVERY * 2 - 1;
    expect(kindsOf([...read, skipped].map((at) => feed.cards[at]?.entryId ?? ''))).toBe('RTR');

    for (const at of read) await look(feed, time, at, SEEN_DWELL_MS);
    await look(feed, time, skipped, SEEN_DWELL_MS - 1);

    const nextDay = fakeClock('2026-10-12T09:00:00+03:00').clock;
    const unseen = await walk(await run({ ...options, clock: nextDay }));
    for (const at of read) expect(unseen).not.toContain(feed.cards[at]?.entryId);
    expect(unseen).toContain(feed.cards[skipped]?.entryId);
  });

  it('ends the Cycle only once every live Synonym Row and Tip is Seen too', async () => {
    const time = fakeClock('2026-10-11T09:00:00+03:00');
    const feed = await run({
      words: [word('w_one')],
      synonymRows: [synonymRow('r_one')],
      tips: [tip('t_one')],
      clock: time.clock,
    });

    const offered = [];
    for (let card = 0; card < 3; card++) {
      const position = feed.cards.length - 1;
      await look(feed, time, position, SEEN_DWELL_MS);
      const next = feed.cards[position + 1];
      offered.push(next?.kind === 'end-of-cycle' ? 'end' : next?.entryId);
    }

    expect(offered).toEqual(['r_one', 't_one', 'end']);
  });

  it('opens on the Synonym Row card the reader was on when the app reopens the same day', async () => {
    const records = new Map<string, string>();
    const time = fakeClock('2026-10-11T09:00:00+03:00');
    const feed = await run({ records, synonymRows: rows, clock: time.clock });
    while (feed.cards.length < SYNONYM_ROW_EVERY) await feed.next();
    await feed.show(SYNONYM_ROW_EVERY - 1);

    const reopened = await run({ records, synonymRows: rows, clock: time.clock });

    expect(reopened.cards[reopened.startPosition]).toMatchObject({
      kind: 'synonymRow',
      entryId: feed.cards[SYNONYM_ROW_EVERY - 1]?.entryId,
    });
  });
});

describe('the Feed at its edges', () => {
  /** The cards each subscriber call finds, so a call that changed nothing shows as a repeat. */
  function toldOf(feed: Feed): (readonly FeedCard[])[] {
    const told: (readonly FeedCard[])[] = [];
    feed.subscribe(() => told.push(feed.cards));
    return told;
  }

  it('opens on the Word of the Day alone when the Language Pack cannot read the card the reader was on', async () => {
    const records = new Map<string, string>();
    const first = await run({ records });
    await first.next();
    await first.show(0);
    await first.show(1);
    const unreadable = first.cards[1]?.entryId;
    const memory = createMemoryContentPort({ words: pack });
    const content: ContentReadPort = {
      ...memory,
      getEntries: async (ids) =>
        (await memory.getEntries(ids)).filter((entry) => entry.id !== unreadable),
    };

    const reopened = await run({ records, content });

    expect(entryIdsOf(reopened.cards)).toEqual([first.cards[0]?.entryId]);
    expect(wordOfTheDayOf(reopened.cards[0])).toEqual({ year: 2026, month: 10, day: 11 });
  });

  it('leaves out a card before the reader that the Language Pack cannot read when the app reopens the same local day', async () => {
    const records = new Map<string, string>();
    const first = await run({ records });
    await first.next();
    await first.next();
    for (const position of [0, 1, 2]) await first.show(position);
    const unreadable = first.cards[1]?.entryId;
    const memory = createMemoryContentPort({ words: pack });
    const content: ContentReadPort = {
      ...memory,
      getEntries: async (ids) =>
        (await memory.getEntries(ids)).filter((entry) => entry.id !== unreadable),
    };

    const reopened = await run({ records, content });

    expect(entryIdsOf(reopened.cards)).toEqual(
      entryIdsOf([first.cards[0], first.cards[2]].flatMap((card) => card ?? [])),
    );
    expect(reopened.position).toBe(1);
  });

  it.each([
    ['the cards before it', true],
    ['no cards before it, as kept before the Feed kept them', false],
  ])(
    'makes the Word of the Day Seen when the reader goes back to it after a reopen on a place kept with %s',
    async (_, keptBefore) => {
      const records = new Map<string, string>();
      const time = fakeClock('2026-10-11T09:00:00+03:00');
      const first = await run({ records, clock: time.clock });
      await first.next();
      await first.show(1);
      const today = first.cards[0]?.entryId ?? '';
      if (!keptBefore) {
        const { before: _, ...kept } = JSON.parse(records.get('feed.position') ?? '{}') as {
          before?: unknown;
        };
        records.set('feed.position', JSON.stringify(kept));
      }

      const reopened = await run({ records, clock: time.clock });
      expect(entryIdsOf(reopened.cards)).toEqual(entryIdsOf(first.cards.slice(0, 2)));
      await reopened.show(0);
      time.advance(SEEN_DWELL_MS);
      await reopened.show(1);

      expect(records.has(`feed.seen.${today}`)).toBe(true);
    },
  );

  it('keeps the reader on the card they were on when the app reopens the same local day', async () => {
    const records = new Map<string, string>();
    const first = await run({ records });
    await first.next();
    await first.show(0);
    await first.show(1);

    const reopened = await run({ records });

    expect(reopened.position).toBe(1);
    expect(reopened.cards[reopened.position]?.entryId).toBe(first.cards[1]?.entryId);
  });

  it('keeps the dwell time of a card reported on screen again', async () => {
    const records = new Map<string, string>();
    const time = fakeClock('2026-10-11T09:00:00+03:00');
    const feed = await run({ records, clock: time.clock });
    await feed.show(0);
    time.advance(SEEN_DWELL_MS / 2);
    await feed.show(0);
    time.advance(SEEN_DWELL_MS / 2);
    await feed.show(undefined);

    expect(records.has(`feed.seen.${feed.cards[0]?.entryId ?? ''}`)).toBe(true);
  });

  it('keeps no place of the day before when the card left the screen after midnight', async () => {
    const records = new Map<string, string>();
    const time = fakeClock('2026-10-11T23:58:00+03:00');
    const feed = await run({ records, clock: time.clock });
    await feed.next();
    await feed.show(1);
    time.advance(5 * 60_000);
    await feed.show(undefined);

    const reopened = await run({ records, clock: time.clock });

    expect(reopened.cards).toHaveLength(1);
    expect(wordOfTheDayOf(reopened.cards[0])).toEqual({ year: 2026, month: 10, day: 12 });
  });

  it('puts the Word of the Day in place of the card got ready the day before, never of the card on screen', async () => {
    const time = fakeClock('2026-10-11T23:58:00+03:00');
    const app = await runApp({ clock: time.clock });
    const { feed } = app;
    await feed.show(0);
    await feed.show(1);
    const onScreen = feed.cards[1];
    expect(feed.cards).toHaveLength(3);

    time.advance(5 * 60_000);
    await app.resume();
    await feed.show(1);

    expect(feed.cards).toHaveLength(3);
    expect(feed.cards[1]).toBe(onScreen);
    expect(wordOfTheDayOf(feed.cards[2])).toEqual({ year: 2026, month: 10, day: 12 });
  });

  it('tells the subscribers nothing when the reader hides an Entry no card shows or links', async () => {
    const app = await runApp();
    const { feed } = app;
    await feed.next();
    const hidden = liveIds.find((id) => !entryIdsOf(feed.cards).includes(id)) ?? '';
    const told = toldOf(feed);

    await app.hide({ kind: 'entry', entryId: hidden });

    expect(told).toEqual([]);
  });

  it('drops the link to a Synonym Row the reader hides', async () => {
    const row = synonymRowOf(
      'r_linked',
      liveIds.map((id) => ({ text: id, stress: [0], wordId: id })),
    );
    const app = await runApp({ synonymRows: [row] });
    const { feed } = app;
    expect(wordCardOf(feed.cards[0])?.synonymRow?.synonymRowId).toBe(row.id);

    await app.hide({ kind: 'entry', entryId: row.id });

    expect(wordCardOf(feed.cards[0])?.synonymRow).toBeUndefined();
  });

  it("tells the subscribers once when the reader's card is dropped and no card comes after it", async () => {
    const app = await runApp({ words: [word('w_only')] });
    const { feed } = app;
    const told = toldOf(feed);

    await app.hide({ kind: 'entry', entryId: 'w_only' });

    expect(feed.cards).toEqual([]);
    expect(told).toEqual([[]]);
  });

  it("tells the subscribers once when the reader's card is dropped and the next card comes in its place", async () => {
    const app = await runApp({ words: [word('w_one'), word('w_two')] });
    const { feed } = app;
    const told = toldOf(feed);

    await app.hide({ kind: 'entry', entryId: feed.cards[0]?.entryId ?? '' });

    expect(entryIdsOf(feed.cards)).toHaveLength(1);
    expect(told).toEqual([feed.cards]);
  });

  it("opens on no card when the Language Pack cannot read today's Word of the Day, and goes on with the other Words", async () => {
    const unreadable = (await run()).cards[0]?.entryId;
    const memory = createMemoryContentPort({ words: pack });
    const content: ContentReadPort = {
      ...memory,
      getEntries: async (ids) =>
        (await memory.getEntries(ids)).filter((entry) => entry.id !== unreadable),
    };

    const feed = await run({ content });

    expect(feed.cards).toEqual([]);
    expect(feed.startPosition).toBe(0);
    const next = await feed.next();
    expect(next?.kind).toBe('word');
    expect(next?.entryId).not.toBe(unreadable);
  });

  describe('a Language Pack without Words', () => {
    const corrections = ['c_one', 'c_two'].map((id) => correction(id));

    it('opens on no card and gives the Entries of the other kinds', async () => {
      const app = await runApp({ words: [], corrections });
      const { feed } = app;

      expect(feed.cards).toEqual([]);
      await app.feed.seeWordOfTheDay();
      expect((await feed.next())?.kind).toBe('correction');
    });

    it('gives a Feed Notice only from the second card on', async () => {
      const time = fakeClock('2026-10-26T09:00:00+02:00');
      const records = new Map([['activeDays.2026-10-24', 'true']]);
      const feed = (
        await openComposition({
          content: createMemoryContentPort({ words: [], corrections }),
          edition: testEdition({
            isFeatureEnabled: (feature) =>
              feature === 'corrections' || feature === 'weeklyRecap' || feature === 'knowledge',
          }),
          userState: await openUserState({ port: createMemoryUserStatePort(records) }),
          clock: time.clock,
          random: randomOf(0.25),
        })
      ).feed;

      expect((await feed.next())?.kind).toBe('correction');
      expect(await feed.next()).toMatchObject({ kind: 'notice', notice: 'weeklyRecap' });
    });
  });

  /** A live Synonym Row of the given members. */
  const synonymRowOf = (id: string, members: SynonymRow['members'] = []): SynonymRow => ({
    kind: 'synonymRow',
    id,
    dominant: { text: 'іти', stress: [2] },
    meaning: 'Рухатися пішки.',
    members: [
      { text: 'простувати', stress: [6] },
      { text: 'чимчикувати', stress: [6] },
      ...members,
    ],
    sources: [{ title: 'Test source' }],
    retired: false,
  });
  /** A live Tip. */
  const tipOf = (id: string): Tip => ({
    kind: 'tip',
    id,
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
  });

  it.each([
    { kind: 'Correction', corrections: ['c_one', 'c_two'].map((id) => correction(id)) },
    { kind: 'Idiom', idioms: ['i_one', 'i_two'].map((id) => idiom(id)) },
    { kind: 'Synonym Row', synonymRows: ['r_one', 'r_two'].map((id) => synonymRowOf(id)) },
    { kind: 'Tip', tips: ['t_one', 't_two'].map((id) => tipOf(id)) },
  ])('moves past an eligible $kind the Language Pack cannot read', async (entries) => {
    const memory = createMemoryContentPort({
      words: pack,
      corrections: entries.corrections ?? [],
      idioms: entries.idioms ?? [],
      synonymRows: entries.synonymRows ?? [],
      tips: entries.tips ?? [],
    });
    const content: ContentReadPort = {
      ...memory,
      getEntries: async (ids) =>
        (await memory.getEntries(ids)).filter((entry) => !entry.id.endsWith('_one')),
    };

    const ids = await walk(await run({ content }));

    expect(ids.filter((id) => id.endsWith('_one'))).toEqual([]);
    expect(ids.filter((id) => id.endsWith('_two'))).toHaveLength(1);
  });
});

describe('the Feed Notices in the Feed', () => {
  // Spec #1842: a Monday whose week before has an Active Day and whose day before archived `w_live3`.
  const yesterdays = 'w_live3';
  const words = liveIds.map((id) => sharedWord(id));
  const records = ({ recap = true, yesterday = true } = {}) =>
    new Map([
      ...(recap ? ([['activeDays.2026-10-24', 'true']] as const) : []),
      ...(yesterday
        ? ([['wordOfTheDayArchive.2026-10-25', JSON.stringify(yesterdays)]] as const)
        : []),
    ]);

  /** The Core composition of one app run at 09:00 in Kyiv on Monday 2026-10-26, over the records. */
  async function runOn(
    kept: Map<string, string>,
    clock = fakeClock('2026-10-26T09:00:00+02:00').clock,
  ) {
    return openComposition({
      content: createMemoryContentPort({ words }),
      edition: testEdition({
        isFeatureEnabled: (feature) =>
          ['knowledge', 'weeklyRecap', 'yesterday', 'wordOfTheDayArchive'].includes(feature),
        userSettingDefaults: {
          mix: { kinds: { correction: false, idiom: false, synonymRow: false, tip: false } },
        },
      }),
      userState: await openUserState({ port: createMemoryUserStatePort(kept) }),
      clock,
      random: randomOf(0.25),
    });
  }

  /** The Feed with its first three cards: the Word of the Day, the day's Feed Notice page and a Word. */
  async function feedOn(kept: Map<string, string>): Promise<Feed> {
    const { feed } = await runOn(kept);
    while (feed.cards.length < 3) if ((await feed.next()) === undefined) break;
    return feed;
  }

  /** The Feed Notice page, the second card. */
  const pageOf = (feed: Feed) => {
    const card = feed.cards[1];
    return card?.kind === 'notice' ? card : undefined;
  };

  /** The Yesterday quiz on the page, alone or under the Weekly Recap. */
  const quizOf = (feed: Feed) => {
    const page = pageOf(feed);
    const yesterday = page?.notice === 'weeklyRecap' ? page.yesterday : page;
    if (yesterday?.notice !== 'yesterday') throw new Error('No quiz');
    return yesterday.quiz;
  };

  /** The cards each subscriber call finds. */
  function toldOf(feed: Feed): (readonly FeedCard[])[] {
    const told: (readonly FeedCard[])[] = [];
    feed.subscribe(() => told.push(feed.cards));
    return told;
  }

  it('tells the subscribers of the Feed Notice it adds', async () => {
    const { feed } = await runOn(records());
    const told = toldOf(feed);

    const notice = await feed.next();

    expect(notice?.kind).toBe('notice');
    expect(told).toEqual([feed.cards]);
  });

  it("gives the next day's Feed Notice in a Feed left open over midnight that showed the day before's", async () => {
    const time = fakeClock('2026-10-26T23:50:00+02:00');
    const app = await runOn(records({ recap: false }), time.clock);
    const { feed } = app;
    await feed.next();
    expect(pageOf(feed)).toMatchObject({ notice: 'yesterday' });
    // The reader reads the Word of the Day, so it is the next day's Yesterday.
    await feed.show(0);
    time.advance(SEEN_DWELL_MS);
    await feed.show(1);

    time.advance(9 * 60 * 60_000);
    await app.resume();
    while (feed.cards.length < 6) if ((await feed.next()) === undefined) break;

    expect(
      feed.cards.filter((card) => card.kind === 'notice' && card.notice === 'yesterday'),
    ).toMatchObject([{ day: { day: 26 } }, { day: { day: 27 } }]);
  });

  it('keeps the Feed Notice page the reader leaves the screen on, and comes back to, for the day', async () => {
    const kept = records();
    const feed = await feedOn(kept);
    await feed.show(0);
    await feed.show(1);
    await feed.show(undefined);
    await feed.show(1);

    expect(pageOf(await feedOn(kept))).toMatchObject({ notice: 'weeklyRecap' });
  });

  it('answers nothing past the cards, or on a Weekly Recap with no Yesterday under it', async () => {
    const recapAlone = await feedOn(records({ yesterday: false }));
    expect(pageOf(recapAlone)).toMatchObject({ notice: 'weeklyRecap', yesterday: undefined });

    expect(await recapAlone.answerYesterday(1, 0)).toBeUndefined();
    expect(await recapAlone.answerYesterday(recapAlone.cards.length, 0)).toBeUndefined();
  });

  it('answers nothing with an option the quiz lacks, and takes the first one', async () => {
    const feed = await feedOn(records({ recap: false }));
    const { meanings, right } = quizOf(feed);

    const lacking = [-1, 0.5, meanings.length, meanings.length + 1];
    for (const option of lacking) expect(await feed.answerYesterday(1, option)).toBeUndefined();

    expect(await feed.answerYesterday(1, 0)).toBe(right === 0 ? 'known' : 'unknown');
    expect(quizOf(feed)).toMatchObject({ answered: 0 });
  });

  it('answered under the Weekly Recap, keeps the page the Weekly Recap and every other card as it was', async () => {
    const feed = await feedOn(records());
    const before = feed.cards;
    const told = toldOf(feed);

    await feed.answerYesterday(1, quizOf(feed).right);

    expect(pageOf(feed)).toMatchObject({ notice: 'weeklyRecap', folded: false });
    expect(quizOf(feed)).toMatchObject({ answered: quizOf(feed).right });
    expect(feed.cards[0]).toBe(before[0]);
    expect(feed.cards[2]).toBe(before[2]);
    expect(told).toEqual([feed.cards]);
  });

  it('folds no page that is no Weekly Recap', async () => {
    const feed = await feedOn(records({ recap: false }));
    const before = feed.cards;

    expect(await feed.foldWeeklyRecap(1)).toBe(false);

    expect(feed.cards).toBe(before);
  });

  it('tells the subscribers of the Weekly Recap folded, and brings it back from among later cards', async () => {
    const feed = await feedOn(records());
    const told = toldOf(feed);

    expect(await feed.foldWeeklyRecap(1)).toBe(true);

    expect(told).toEqual([feed.cards]);
    expect(pageOf(feed)).toMatchObject({ folded: true });

    await feed.next();
    await feed.next();
    expect(await feed.restoreWeeklyRecap()).toBe(true);
    expect(pageOf(feed)).toMatchObject({ folded: false });
  });
});

// ADR 0066: the Quick Question in the Feed.
describe('the Quick Question in the Feed', () => {
  const words = Array.from({ length: 14 }, (_, index) =>
    sharedWord(`w_${String(index).padStart(2, '0')}`),
  );
  const questionSwitches = ['xpLog', 'game', 'quickQuestion', 'gameGuessWord', 'knowledge'];

  /** The Feed of one app run over the Words, with the Quick Question every 6th card. */
  async function feedOf({
    of = words,
    records = new Map<string, string>(),
    switches = questionSwitches,
    random = seededRandom(7),
  }: {
    of?: readonly Word[];
    records?: Map<string, string>;
    switches?: readonly string[];
    random?: Random;
  } = {}): Promise<Feed> {
    const app = await openComposition({
      content: createMemoryContentPort({ words: of }),
      edition: testEdition({ isFeatureEnabled: (feature) => switches.includes(feature) }),
      userState: await openUserState({ port: createMemoryUserStatePort(records) }),
      clock: fakeClock('2026-10-26T09:00:00+02:00').clock,
      random,
    });
    await app.mix.setQuickQuestionEvery(6);
    return app.feed;
  }

  /** The Feed with its cards up to the first Quick Question, which it returns with its place. */
  async function untilQuestion(feed: Feed) {
    while (feed.cards.length < 20) {
      const card = await feed.next();
      if (card?.kind === 'quick-question') return { card, position: feed.cards.length - 1 };
    }
    throw new Error('No Quick Question');
  }

  /**
   * The right option of the first Quick Question of `feedOf()`, which its card
   * keeps out until the pick: told by a twin Feed answering it.
   */
  async function rightOfFirst(): Promise<number> {
    const twin = await feedOf();
    const { position } = await untilQuestion(twin);
    await twin.answerQuickQuestion(position, 0);
    const card = twin.cards[position];
    if (card?.kind !== 'quick-question' || card.answer === undefined)
      throw new Error('Not answered');
    return card.answer.correct;
  }

  /** The kinds of the cards, a Feed Notice by its own. */
  const kindsOf = (cards: readonly FeedCard[]) =>
    cards.map((card) => (card.kind === 'notice' ? card.notice : card.kind));

  it('comes as the next card itself, and tells the subscribers of it', async () => {
    const feed = await feedOf();
    const told: (readonly FeedCard[])[] = [];
    feed.subscribe(() => told.push(feed.cards));

    const { card, position } = await untilQuestion(feed);

    expect(position).toBe(5);
    expect(feed.cards).toHaveLength(6);
    expect(feed.cards[5]).toBe(card);
    expect(told.at(-1)).toBe(feed.cards);
  });

  it('counts no Feed Notice in its turn', async () => {
    const records = new Map([['wordOfTheDayArchive.2026-10-25', JSON.stringify('w_03')]]);
    const feed = await feedOf({
      records,
      switches: [...questionSwitches, 'yesterday', 'wordOfTheDayArchive'],
    });

    const { position } = await untilQuestion(feed);

    expect(kindsOf(feed.cards).slice(0, 2)).toEqual(['word', 'yesterday']);
    expect(position).toBe(6);
  });

  it('never asks the Entry of the card right before it', async () => {
    const asked = [];
    for (let seed = 1; seed <= 30; seed++) {
      const feed = await feedOf({ of: words.slice(0, 7), random: seededRandom(seed) });
      const { position } = await untilQuestion(feed);
      await feed.answerQuickQuestion(position, 0);
      const card = feed.cards[position];
      if (card?.kind !== 'quick-question' || card.answer === undefined)
        throw new Error('Not answered');
      asked.push(card.answer.entry.id === feed.cards[position - 1]?.entryId);
    }

    expect(asked).not.toContain(true);
  });

  it('answers nothing on a card that is no Quick Question, or past the cards', async () => {
    const feed = await feedOf();
    await untilQuestion(feed);
    const before = feed.cards;

    expect(await feed.answerQuickQuestion(0, 0)).toBeUndefined();
    expect(await feed.answerQuickQuestion(feed.cards.length, 0)).toBeUndefined();
    expect(feed.cards).toBe(before);
  });

  it('answered, keeps the option on its card, every other card as it was, and tells the subscribers', async () => {
    const correct = await rightOfFirst();
    const feed = await feedOf();
    const { position } = await untilQuestion(feed);
    const before = feed.cards;
    const told: (readonly FeedCard[])[] = [];
    feed.subscribe(() => told.push(feed.cards));

    expect(await feed.answerQuickQuestion(position, correct)).toBe(true);

    expect(feed.cards[position]).toMatchObject({
      kind: 'quick-question',
      answer: { chosen: correct, correct, right: true },
    });
    feed.cards.forEach((each, at) => {
      if (at !== position) expect(each).toBe(before[at]);
    });
    expect(told).toEqual([feed.cards]);
  });
});

describe('landing on the Word of the Day', () => {
  /** A Feed whose reader read on to the card at `to`, past today's Word of the Day, which stays on screen. */
  async function readOn(to: number) {
    const time = fakeClock('2026-10-11T09:00:00+03:00');
    const feed = await run({ clock: time.clock });
    for (let position = 0; position <= to; position++) {
      await feed.show(position);
      time.advance(SEEN_DWELL_MS);
    }
    return feed;
  }

  /** How many cards of today's Word of the Day the Feed holds. */
  const wordOfTheDayCards = (feed: Feed) =>
    feed.cards.filter((card) => wordOfTheDayOf(card) !== undefined).length;

  it("puts its card right before the reader's card, and the next swipe goes on from the reader's card", async () => {
    const feed = await readOn(4);
    const read = entryIdsOf(feed.cards.slice(0, 5));
    const today = read[0];

    expect(feed.landOnWordOfTheDay()).toBe(4);

    expect(wordOfTheDayOf(feed.cards[4])).toEqual({ year: 2026, month: 10, day: 11 });
    expect(entryIdsOf(feed.cards.slice(0, 6))).toEqual([...read.slice(0, 4), today, read[4]]);
    // The reader stays on their card until the page landed on is reported.
    expect(feed.cards[feed.position]?.entryId).toBe(read[4]);
    await feed.show(4);
    expect(feed.position).toBe(4);
    await feed.show(5);
    expect(feed.cards[feed.position]?.entryId).toBe(read[4]);
  });

  it('takes its card away once the reader leaves it, so the Feed holds no second one', async () => {
    const feed = await readOn(4);
    const read = entryIdsOf(feed.cards.slice(0, 5));
    await feed.show(feed.landOnWordOfTheDay());

    await feed.show(5);

    expect(wordOfTheDayCards(feed)).toBe(1);
    expect(feed.position).toBe(4);
    expect(entryIdsOf(feed.cards.slice(0, 5))).toEqual(read);
    // The swipe after the reader's card brings a card they haven't read.
    await feed.show(5);
    expect(read).not.toContain(feed.cards[5]?.entryId);
  });

  it('takes its card away when the reader swipes back from it too', async () => {
    const feed = await readOn(4);
    const read = entryIdsOf(feed.cards.slice(0, 5));
    await feed.show(feed.landOnWordOfTheDay());

    await feed.show(3);

    expect(wordOfTheDayCards(feed)).toBe(1);
    expect(feed.position).toBe(3);
    expect(entryIdsOf(feed.cards.slice(0, 5))).toEqual(read);
  });

  it('keeps its card while the Feed is out of sight, with the reader on it', async () => {
    const feed = await readOn(4);
    const read = entryIdsOf(feed.cards.slice(0, 5));
    await feed.show(undefined);

    expect(feed.landOnWordOfTheDay()).toBe(4);
    expect(feed.position).toBe(4);

    await feed.show(4);
    expect(wordOfTheDayCards(feed)).toBe(2);
    await feed.show(5);
    expect(wordOfTheDayCards(feed)).toBe(1);
    expect(feed.cards[feed.position]?.entryId).toBe(read[4]);
  });

  it('lands on the card it put there when asked again on it', async () => {
    const feed = await readOn(4);
    await feed.show(feed.landOnWordOfTheDay());
    const cards = feed.cards;

    expect(feed.landOnWordOfTheDay()).toBe(4);
    expect(feed.cards).toBe(cards);
  });

  it('tells the position at once, while a change of the cards is still under way', async () => {
    const feed = await readOn(4);
    const read = entryIdsOf(feed.cards.slice(0, 5));
    await feed.show(undefined);
    // The next card is being got ready: the landing never waits for it.
    const next = feed.next();

    expect(feed.landOnWordOfTheDay()).toBe(4);
    expect(feed.position).toBe(4);
    expect(wordOfTheDayOf(feed.cards[4])).toEqual({ year: 2026, month: 10, day: 11 });

    const added = await next;
    expect(feed.cards.at(-1)).toBe(added);
    expect(feed.position).toBe(4);
    expect(entryIdsOf(feed.cards.slice(0, 4))).toEqual(read.slice(0, 4));
    expect(feed.cards[5]?.entryId).toBe(read[4]);
  });

  it('lands on its own card when the reader is on it or on the card right after it', async () => {
    const feed = await readOn(0);
    expect(feed.landOnWordOfTheDay()).toBe(0);
    expect(feed.position).toBe(0);

    await feed.show(1);
    const cards = feed.cards;
    expect(feed.landOnWordOfTheDay()).toBe(0);
    await feed.show(0);

    expect(feed.position).toBe(0);
    expect(feed.cards).toBe(cards);
  });
});

describe("the reader's place after the app reopens", () => {
  /** The Words of a pack large enough to swipe 50 cards. */
  const many = Array.from({ length: 80 }, (_, index) => word(`w_many${String(index)}`));

  /** A Feed whose reader swiped on to the card at `to`, each card Seen. */
  async function swipeTo(to: number, records: Map<string, string>) {
    const time = fakeClock('2026-10-11T09:00:00+03:00');
    const feed = await run({ records, words: many, clock: time.clock });
    for (let position = 0; position <= to; position++) {
      await feed.show(position);
      time.advance(SEEN_DWELL_MS);
    }
    return feed;
  }

  it('opens on the card the reader stopped on, with the cards before it as they were', async () => {
    const records = new Map<string, string>();
    const first = await swipeTo(50, records);
    const shown = entryIdsOf(first.cards);

    const reopened = await run({
      records,
      words: many,
      clock: fakeClock('2026-10-11T21:00:00+03:00').clock,
    });

    expect(reopened.startPosition).toBe(50);
    expect(entryIdsOf(reopened.cards)).toEqual(shown.slice(0, 51));
    expect(wordOfTheDayOf(reopened.cards[0])).toEqual({ year: 2026, month: 10, day: 11 });
    // The swipes after it go on with cards the reader hasn't seen.
    await reopened.show(50);
    await reopened.show(51);
    await reopened.show(52);
    expect(shown).not.toContain(reopened.cards[52]?.entryId);
  });

  it("opens on the card the reader stopped on before a landing's card the app was closed on", async () => {
    const records = new Map<string, string>();
    const first = await swipeTo(10, records);
    const shown = entryIdsOf(first.cards);
    await first.show(first.landOnWordOfTheDay());

    const reopened = await run({
      records,
      words: many,
      clock: fakeClock('2026-10-11T21:00:00+03:00').clock,
    });

    expect(reopened.startPosition).toBe(10);
    expect(entryIdsOf(reopened.cards)).toEqual(shown.slice(0, 11));
    expect(reopened.cards.filter((card) => wordOfTheDayOf(card) !== undefined)).toHaveLength(1);
  });

  it("opens on the new local day's Word of the Day the next day", async () => {
    const records = new Map<string, string>();
    const first = await swipeTo(10, records);

    const nextDay = await run({
      records,
      words: many,
      clock: fakeClock('2026-10-12T09:00:00+03:00').clock,
    });

    expect(nextDay.startPosition).toBe(0);
    expect(nextDay.cards).toHaveLength(1);
    expect(wordOfTheDayOf(nextDay.cards[0])).toEqual({ year: 2026, month: 10, day: 12 });
    // Not one the reader saw: the card they stopped on was never left, so it is not Seen.
    expect(entryIdsOf(first.cards.slice(0, 10))).not.toContain(nextDay.cards[0]?.entryId);
  });
});
