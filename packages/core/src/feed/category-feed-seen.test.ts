import { describe, expect, it } from 'vitest';

import { openComposition, type FeatureSwitch, type UserStatePort } from '../index';
import { type UserStateChanges } from '../ports';
import { createMemoryContentPort } from '../testing';
import { fakeClock, settle, steppingRandom, testEdition, word } from '../test-support';
import { createMemoryUserStatePort, openUserState } from '../user-state/user-state';
import { SEEN_DWELL_MS } from './feed';

// A Category's Feed makes an Entry never Seen before Seen after the Feed's dwell.

const content = createMemoryContentPort({
  words: Array.from({ length: 6 }, (_, index) => word(`w_${String(index)}`)),
});

const ON: readonly FeatureSwitch[] = ['xpLog', 'seenWordXp', 'dailyGoal', 'levels', 'knowledge'];

/** The Core composition of one app run with a Daily Goal of 5, with every write it makes kept. */
async function run(records = new Map<string, string>()) {
  const time = fakeClock('2026-10-14T08:00:00+03:00');
  const memory = createMemoryUserStatePort(records);
  const writes: UserStateChanges[] = [];
  const port: UserStatePort = {
    ...memory,
    write(changes) {
      writes.push(changes);
      return memory.write(changes);
    },
  };
  const app = await openComposition({
    content,
    edition: testEdition({ isFeatureEnabled: (feature) => ON.includes(feature) }),
    userState: await openUserState({ port }),
    clock: time.clock,
    random: steppingRandom(),
  });
  await app.xpLog.setDailyGoal(5);
  await settle();
  return { app, time, writes };
}

type Run = Awaited<ReturnType<typeof run>>;

/** Keeps the Entry's card of a Category's Feed on screen for `ms`, then leaves the Category's Feed. */
async function dwell({ app, time }: Run, entryId: string, ms = SEEN_DWELL_MS) {
  await app.feed.showInCategoryFeed(entryId);
  time.advance(ms);
  await app.feed.showInCategoryFeed(undefined);
  await settle();
}

/** A Word the Feed's own cards don't hold, so only the Category's Feed shows it. */
function wordOutOfTheFeed({ app }: Run): string {
  const inFeed = new Set(app.feed.cards.map((card) => card.entryId));
  const id = ['w_0', 'w_1', 'w_2', 'w_3', 'w_4', 'w_5'].find((entryId) => !inFeed.has(entryId));
  if (id === undefined) throw new Error('every Word is on a Feed card');
  return id;
}

const historyIds = ({ app }: Run) => app.history.list.map(({ entryId }) => entryId);
const seenKeysOf = (writes: readonly UserStateChanges[]) =>
  writes.flatMap((changes) => [...changes.keys()]).filter((key) => key.startsWith('feed.seen.'));

describe("a Category's Feed and Seen", () => {
  it('makes a Word never Seen before Seen after the dwell: History, the Daily Goal and its XP', async () => {
    const opened = await run();
    const id = wordOutOfTheFeed(opened);

    await dwell(opened, id);

    expect(historyIds(opened)).toEqual([id]);
    expect(seenKeysOf(opened.writes)).toEqual([`feed.seen.${id}`]);
    expect(opened.app.xpLog.state.dailyGoal?.seen).toBe(1);
    expect(opened.app.xpLog.state.today).toBe(1);
  });

  it('makes nothing Seen when the card left before the dwell', async () => {
    const opened = await run();
    const id = wordOutOfTheFeed(opened);

    await dwell(opened, id, SEEN_DWELL_MS - 1);

    expect(historyIds(opened)).toEqual([]);
    expect(seenKeysOf(opened.writes)).toEqual([]);
    expect(opened.app.xpLog.state.today).toBe(0);
  });

  it('makes the card that left Seen when the reader swipes to the next one', async () => {
    const opened = await run();
    const one = wordOutOfTheFeed(opened);

    await opened.app.feed.showInCategoryFeed(one);
    opened.time.advance(SEEN_DWELL_MS);
    await opened.app.feed.showInCategoryFeed('w_never_on_screen_long');
    await settle();

    expect(historyIds(opened)).toEqual([one]);
  });

  it('makes nothing Seen and earns nothing for an Entry Seen before, such as in the Feed', async () => {
    const opened = await run();
    await opened.app.feed.show(0);
    opened.time.advance(SEEN_DWELL_MS);
    await opened.app.feed.show(undefined);
    await settle();
    const seenId = historyIds(opened)[0];
    if (seenId === undefined) throw new Error('the Feed made nothing Seen');
    const before = { history: opened.app.history.list, xp: opened.app.xpLog.state.today };
    const writesBefore = opened.writes.length;

    await dwell(opened, seenId);

    expect(opened.app.history.list).toBe(before.history);
    expect(opened.app.xpLog.state.today).toBe(before.xp);
    expect(opened.writes.length).toBe(writesBefore);
  });

  it('makes nothing Seen for an Entry Seen in an earlier Cycle: in History, not Seen in this one', async () => {
    // History survives a new Cycle, which clears every Seen mark.
    const records = new Map([
      ['history.w_5', JSON.stringify({ seenAt: '2026-10-01T09:00:00.000Z', wordOfTheDay: false })],
    ]);
    const opened = await run(records);
    const history = opened.app.history.list;
    const writesBefore = opened.writes.length;

    await dwell(opened, 'w_5');

    expect(opened.app.history.list).toBe(history);
    expect(opened.writes.length).toBe(writesBefore);
  });

  it('makes nothing Seen for a Hidden Entry', async () => {
    const opened = await run();
    const id = wordOutOfTheFeed(opened);
    await opened.app.hide({ kind: 'entry', entryId: id });
    await settle();

    await dwell(opened, id);

    expect(historyIds(opened)).toEqual([]);
    expect(seenKeysOf(opened.writes)).toEqual([]);
  });
});
