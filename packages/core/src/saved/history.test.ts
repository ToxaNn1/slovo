import { describe, expect, it } from 'vitest';

import type { Word } from '@slovo/contracts';

import {
  HISTORY_CAP,
  openComposition,
  type Clock,
  type Composition,
  type UserStatePort,
} from '../index';
import { SEEN_DWELL_MS } from '../feed/feed';
import { type UserStateChanges } from '../ports';
import { createMemoryContentPort } from '../testing';
import { correction, fakeClock, settle, testEdition, word } from '../test-support';
import { createMemoryUserStatePort, openUserState } from '../user-state/user-state';

/** The Edition's one Category, the test Words' own, and its default Mix of every Category. */
/** A small pack: three live Words, a Retired Word and a Correction. */
const words = [word('w_one'), word('w_two'), word('w_three'), word('w_old', { retired: true })];
const corrections = [correction('c_one')];

/** The Core composition of one app run over the records, so the user state survives between runs. */
async function run({
  records = new Map<string, string>(),
  port = createMemoryUserStatePort(records),
  clock = fakeClock().clock,
  pack = words,
}: {
  records?: Map<string, string>;
  port?: UserStatePort;
  clock?: Clock;
  pack?: readonly Word[];
} = {}): Promise<Composition> {
  return openComposition({
    content: createMemoryContentPort({ words: pack, corrections }),
    edition: testEdition({ isFeatureEnabled: (feature) => feature === 'corrections' }),
    userState: await openUserState({ port }),
    clock,
    random: { next: () => 0.25 },
    // A refused write is reported; these tests look at what it leaves.
    reportError: () => undefined,
  });
}

/** Shows the card at `position` for `ms` and takes it off screen, as the UI reports it. */
async function look(
  app: Composition,
  time: ReturnType<typeof fakeClock>,
  position: number,
  ms = SEEN_DWELL_MS,
) {
  await app.feed.show(position);
  time.advance(ms);
  await app.feed.show(undefined);
}

/** Reads the last card for the dwell time; returns the card the Feed got ready after it. */
async function readLastCard(app: Composition, time: ReturnType<typeof fakeClock>) {
  const position = app.feed.cards.length - 1;
  await look(app, time, position);
  return app.feed.cards[position + 1];
}

/** The Entry the card at `position` shows. */
function idAt(app: Composition, position: number): string {
  const id = app.feed.cards[position]?.entryId;
  if (id === undefined) throw new Error(`No Entry card at ${String(position)}`);
  return id;
}

/** The ids in History, newest first. */
const idsOf = ({ history }: Composition) => history.list.map((entry) => entry.entryId);

/** The ids that have a record under the prefix, sorted. */
const idsUnder = (records: Map<string, string>, prefix: string) =>
  [...records.keys()]
    .filter((key) => key.startsWith(prefix))
    .map((key) => key.slice(prefix.length))
    .sort();

describe('History', () => {
  it('starts empty, also over Seen marks kept before it existed', async () => {
    const records = new Map<string, string>();
    const first = await run({ records });
    records.set('feed.seen.w_two', JSON.stringify(1));

    const app = await run({ records });

    expect(first.history.list).toEqual([]);
    expect(app.history.list).toEqual([]);
  });

  it('records an Entry when the Feed marks it Seen, with the time it was Seen and its row', async () => {
    const time = fakeClock();
    const app = await run({ clock: time.clock });
    await readLastCard(app, time);
    const second = idAt(app, 1);

    await look(app, time, 1);

    expect(app.history.list[0]).toEqual({
      entryId: second,
      seenAt: new Date(time.clock.now()),
      wordOfTheDay: false,
      row: await app.entryRow(second),
    });
  });

  it("marks the Word of the Day's card, and no other", async () => {
    const time = fakeClock();
    const app = await run({ clock: time.clock });

    await readLastCard(app, time);
    await readLastCard(app, time);

    expect(app.history.list.map((entry) => [entry.entryId, entry.wordOfTheDay])).toEqual([
      [idAt(app, 1), false],
      [idAt(app, 0), true],
    ]);
  });

  it('records nothing for a card swiped past before it was Seen', async () => {
    const time = fakeClock();
    const app = await run({ clock: time.clock });

    await look(app, time, 0, SEEN_DWELL_MS - 1);

    expect(app.history.list).toEqual([]);
  });

  it('records nothing for an Entry opened from a list', async () => {
    const records = new Map<string, string>();
    const app = await run({ records });
    await app.favorites.add('w_three');

    await app.entryCard('w_three');
    await app.entryRow('w_three');

    expect(app.history.list).toEqual([]);
    expect(idsUnder(records, 'history.')).toEqual([]);
  });

  it('leaves History as it is when the reader goes back to a card already Seen in the Cycle', async () => {
    const time = fakeClock();
    const app = await run({ clock: time.clock });
    await readLastCard(app, time);
    await readLastCard(app, time);
    const before = app.history.list;

    time.advance(60_000);
    await look(app, time, 0);

    expect(app.history.list).toBe(before);
  });

  it('keeps one entry per Entry, moving an Entry Seen again in a new Cycle to the top with the new time', async () => {
    const records = new Map<string, string>();
    const time = fakeClock();
    const app = await run({ records, clock: time.clock });
    while ((await readLastCard(app, time))?.kind !== 'end-of-cycle');
    const lastCycle = idsOf(app);

    // On the end-of-Cycle card, then the first card of the new Cycle.
    await app.feed.show(app.feed.cards.length - 1);
    await readLastCard(app, time);
    const again = idAt(app, app.feed.cards.length - 2);

    expect(idsOf(app)).toEqual([again, ...lastCycle.filter((id) => id !== again)]);
    expect(app.history.list[0]?.seenAt).toEqual(new Date(time.clock.now()));
    expect(idsUnder(records, 'history.')).toHaveLength(lastCycle.length);
  });

  it('keeps the newest Seen first when the clock goes back, as reopening reads it', async () => {
    const records = new Map<string, string>();
    const time = fakeClock();
    const app = await run({ records, clock: time.clock });
    await readLastCard(app, time);
    const first = idAt(app, 0);

    // The device clock is set back an hour, as by a manual change.
    time.advance(-60 * 60_000);
    await look(app, time, 1);
    const second = idAt(app, 1);

    expect(idsOf(app)).toEqual([first, second]);
    expect(idsOf(await run({ records, clock: time.clock }))).toEqual([first, second]);
  });

  it(`keeps the last ${String(HISTORY_CAP)} Entries, evicting the oldest in the same write`, async () => {
    const records = new Map<string, string>();
    const port = createMemoryUserStatePort(records);
    const writes: UserStateChanges[] = [];
    const time = fakeClock();
    const pack = Array.from({ length: HISTORY_CAP + 2 }, (_, index) => word(`w_${String(index)}`));
    const app = await run({
      clock: time.clock,
      pack,
      port: {
        ...port,
        write(changes) {
          writes.push(changes);
          return port.write(changes);
        },
      },
    });
    for (let seen = 0; seen < HISTORY_CAP; seen++) await readLastCard(app, time);
    const oldest = idAt(app, 0);
    expect(app.history.list).toHaveLength(HISTORY_CAP);

    writes.length = 0;
    await readLastCard(app, time);
    const newest = idAt(app, HISTORY_CAP);

    expect(app.history.list).toHaveLength(HISTORY_CAP);
    expect(idsOf(app)[0]).toBe(newest);
    expect(idsOf(app)).not.toContain(oldest);
    expect(idsUnder(records, 'history.')).toHaveLength(HISTORY_CAP);
    const write = writes.find((changes) => changes.has(`history.${newest}`));
    expect(write?.has(`feed.seen.${newest}`)).toBe(true);
    expect(write?.has(`history.${oldest}`)).toBe(true);
    expect(write?.get(`history.${oldest}`)).toBeUndefined();
  });

  it('survives a new Cycle and reopening, with the times and the Word of the Day flag', async () => {
    const records = new Map<string, string>();
    const time = fakeClock();
    const app = await run({ records, clock: time.clock });
    while ((await readLastCard(app, time))?.kind !== 'end-of-cycle');
    const lastCycle = app.history.list;

    // The card after the end-of-Cycle card starts the new Cycle.
    await app.feed.show(app.feed.cards.length - 1);
    expect(idsUnder(records, 'feed.seen.')).toEqual([]);

    expect(app.history.list).toBe(lastCycle);
    expect(lastCycle).toHaveLength(words.length - 1 + corrections.length);
    expect((await run({ records, clock: time.clock })).history.list).toEqual(lastCycle);
  });

  it('sees the same Seen marks as the Feed, also after reopening', async () => {
    const records = new Map<string, string>();
    const time = fakeClock();
    const app = await run({ records, clock: time.clock });
    await readLastCard(app, time);
    await readLastCard(app, time);
    await look(app, time, 2, 200);

    const seen = idsUnder(records, 'feed.seen.');
    expect(seen).toEqual([idAt(app, 0), idAt(app, 1)].sort());
    expect([...idsOf(app)].sort()).toEqual(seen);
    const reopened = await run({ records, clock: time.clock });
    expect([...idsOf(reopened)].sort()).toEqual(seen);
  });

  it('keeps one `history.` record per Entry', async () => {
    const records = new Map<string, string>();
    const time = fakeClock();
    const app = await run({ records, clock: time.clock });

    await readLastCard(app, time);
    await readLastCard(app, time);

    expect(idsUnder(records, 'history.')).toEqual([idAt(app, 0), idAt(app, 1)].sort());
  });

  it('keeps Retired Entries and skips an id the Language Pack does not have', async () => {
    const records = new Map<string, string>([
      ['history.w_old', JSON.stringify({ seenAt: '2026-10-10T07:00:00.000Z', wordOfTheDay: true })],
      [
        'history.w_gone',
        JSON.stringify({ seenAt: '2026-10-10T08:00:00.000Z', wordOfTheDay: false }),
      ],
    ]);

    const app = await run({ records });

    expect(app.history.list).toEqual([
      {
        entryId: 'w_old',
        seenAt: new Date('2026-10-10T07:00:00.000Z'),
        wordOfTheDay: true,
        row: await app.entryRow('w_old'),
      },
    ]);
  });

  it('records the Entry for the run when keeping the Seen mark fails, and nothing on disk', async () => {
    const records = new Map<string, string>();
    let failing = false;
    const port = createMemoryUserStatePort(records);
    const time = fakeClock();
    const app = await run({
      clock: time.clock,
      port: {
        ...port,
        write: (changes) =>
          failing ? Promise.reject(new Error('The disk is full')) : port.write(changes),
      },
    });
    failing = true;

    await look(app, time, 0);

    expect(idsOf(app)).toEqual([idAt(app, 0)]);
    expect(idsUnder(records, 'history.')).toEqual([]);
    expect(idsUnder(records, 'feed.seen.')).toEqual([]);
  });

  describe('clear', () => {
    it('keeps the counts of the last week only, by local date, and adds a later clear to them', async () => {
      const seenAt = (at: string) => JSON.stringify({ seenAt: at, wordOfTheDay: false });
      const records = new Map([
        // 2026-10-11 in Kyiv, and eight days before it.
        ['history.w_one', seenAt('2026-10-10T21:30:00.000Z')],
        ['history.c_one', seenAt('2026-10-11T05:00:00.000Z')],
        ['history.w_two', seenAt('2026-10-03T12:00:00.000Z')],
        ['historyCleared.2026-10-11', JSON.stringify({ entries: 4, words: 3 })],
        ['historyCleared.2026-10-02', JSON.stringify({ entries: 9, words: 9 })],
      ]);
      const time = fakeClock('2026-10-11T12:00:00+03:00');
      const app = await run({ records, clock: time.clock });
      expect(app.history.cleared('2026-10-11')).toEqual({ entries: 4, words: 3 });

      await app.history.clear();

      expect(app.history.cleared('2026-10-11')).toEqual({ entries: 6, words: 4 });
      expect(app.history.cleared('2026-10-03')).toEqual({ entries: 0, words: 0 });
      expect(app.history.cleared('2026-10-02')).toEqual({ entries: 0, words: 0 });
      expect([...records].filter(([key]) => key.startsWith('history'))).toEqual([
        ['historyCleared.2026-10-11', JSON.stringify({ entries: 6, words: 4 })],
      ]);
    });

    it('keeps the counts of the day a week before today, the oldest the weekly recap reads', async () => {
      const seenAt = (at: string) => JSON.stringify({ seenAt: at, wordOfTheDay: false });
      const records = new Map([
        // 2026-10-04 in Kyiv, a week before 2026-10-11.
        ['history.w_one', seenAt('2026-10-04T09:00:00.000Z')],
        ['historyCleared.2026-10-04', JSON.stringify({ entries: 2, words: 1 })],
      ]);
      const time = fakeClock('2026-10-11T12:00:00+03:00');
      const app = await run({ records, clock: time.clock });

      await app.history.clear();

      expect(app.history.cleared('2026-10-04')).toEqual({ entries: 3, words: 2 });
    });

    it('deletes every History record at once and nothing else', async () => {
      const records = new Map<string, string>();
      const time = fakeClock();
      const app = await run({ records, clock: time.clock });
      await app.favorites.add('w_three');
      await readLastCard(app, time);
      await readLastCard(app, time);
      // A record this app run never read, as sync may keep.
      records.set(
        'history.w_three',
        JSON.stringify({ seenAt: '2026-10-10T08:00:00.000Z', wordOfTheDay: false }),
      );
      const others = new Map([...records].filter(([key]) => !key.startsWith('history.')));

      await app.history.clear();

      expect(app.history.list).toEqual([]);
      // Beside the deletions, the write keeps how many Entries of the list were Seen that day.
      const day = '2026-10-11';
      expect(records).toEqual(
        new Map([...others, [`historyCleared.${day}`, JSON.stringify({ entries: 2, words: 2 })]]),
      );
      expect(app.history.cleared(day)).toEqual({ entries: 2, words: 2 });
      expect(app.favorites.has('w_three')).toBe(true);
      expect((await run({ records, clock: time.clock })).history.list).toEqual([]);
    });

    it('keeps memory as the user state when the Feed records an Entry while it runs', async () => {
      const records = new Map<string, string>();
      const port = createMemoryUserStatePort(records);
      const time = fakeClock();
      // The clear's write is kept on disk at once but reported done only when released.
      let release: (() => void) | undefined;
      let holding = false;
      const app = await run({
        records,
        clock: time.clock,
        port: {
          ...port,
          async write(changes) {
            await port.write(changes);
            if (holding && [...changes.values()].every((value) => value === undefined))
              await new Promise<void>((resolve) => {
                release = resolve;
              });
          },
        },
      });
      // A record this app run never read, as sync may keep, of the Entry the Feed marks Seen next.
      const next = idAt(app, app.feed.cards.length - 1);
      records.set(
        `history.${next}`,
        JSON.stringify({ seenAt: '2026-10-10T08:00:00.000Z', wordOfTheDay: false }),
      );
      holding = true;

      const clearing = app.history.clear();
      const looking = readLastCard(app, time);
      await settle();
      release?.();
      await Promise.all([clearing, looking]);

      expect(idsOf(app)).toEqual(idsUnder(records, 'history.'));
      expect(idsOf(app)).toEqual([next]);
      expect(idsOf(await run({ records, clock: time.clock }))).toEqual(idsOf(app));
    });

    it('lets the Feed record again after it', async () => {
      const time = fakeClock();
      const app = await run({ clock: time.clock });
      await readLastCard(app, time);

      await app.history.clear();
      await readLastCard(app, time);

      expect(idsOf(app)).toEqual([idAt(app, 1)]);
    });
  });

  describe('the snapshot', () => {
    it('is a new object after each change, telling the subscribers, and the same one otherwise', async () => {
      const time = fakeClock();
      const app = await run({ clock: time.clock });
      let told = 0;
      app.history.subscribe(() => {
        told += 1;
      });
      const empty = app.history.list;

      await app.history.clear();
      await look(app, time, 0, 200);
      expect(app.history.list).toBe(empty);
      expect(told).toBe(0);

      await look(app, time, 0);
      const recorded = app.history.list;
      expect(recorded).not.toBe(empty);
      expect(told).toBe(1);

      await app.history.clear();
      expect(app.history.list).not.toBe(recorded);
      expect(told).toBe(2);
    });

    it('stops telling a subscriber that unsubscribed', async () => {
      const time = fakeClock();
      const app = await run({ clock: time.clock });
      let told = 0;
      const stop = app.history.subscribe(() => {
        told += 1;
      });

      stop();
      await look(app, time, 0);

      expect(told).toBe(0);
    });
  });
});
