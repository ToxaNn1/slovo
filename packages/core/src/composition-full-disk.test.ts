import { describe, expect, it, vi } from 'vitest';

import { openComposition, type Backend, type ContentReadPort, type FeatureSwitch } from './index';
import {
  createFakeBackend,
  createFakeNotificationScheduler,
  createMemoryContentPort,
} from './testing';
import { fakeClock, seededRandom, settle, testEdition, word } from './test-support';
import { createSyncExchange } from './sync/exchange';
import { userStateRecords } from './user-state-schema';
import { openTrackedUserState } from './user-state/tracked-user-state';
import { createMemoryUserStatePort } from './user-state/user-state';

const FULL = 'database or disk is full';
const DAY_ONE = '2026-10-14T08:00:00+03:00';
const DAY_TWO = '2026-10-15T08:00:00+03:00';

const categories = [
  { id: 'test', displayName: 'Test', description: 'Test.', tone: 'loud' },
] as const;
const words = Array.from({ length: 20 }, (_, index) => word(`w_${String(index).padStart(2, '0')}`));
const content = createMemoryContentPort({ categories: [...categories], words });

/** A phone whose records outlive its app runs, and whose every write fails while its disk is full. */
function phone() {
  const records = new Map<string, string>();
  const memory = createMemoryUserStatePort(records);
  const disk = { full: false, readsFail: false };
  let launches = 0;
  const port: typeof memory = {
    get: (key) => (disk.readsFail ? Promise.reject(new Error('disk I/O error')) : memory.get(key)),
    list: (prefix) =>
      disk.readsFail ? Promise.reject(new Error('disk I/O error')) : memory.list(prefix),
    write: (changes) => (disk.full ? Promise.reject(new Error(FULL)) : memory.write(changes)),
  };

  /** One app run at `at`: its one user state, over which the composition opens and reopens. */
  async function launch(
    at: string,
    {
      pack = content,
      off = [],
      backend,
    }: { pack?: ContentReadPort; off?: readonly FeatureSwitch[]; backend?: Backend } = {},
  ) {
    const time = fakeClock(at);
    // Each run draws other numbers, as on a device, so a choice made twice shows.
    const random = seededRandom((launches += 1));
    const userState = await openTrackedUserState({ port, clock: time.clock });
    const scheduler = createFakeNotificationScheduler();
    const reportError = vi.fn();
    const open = () =>
      openComposition({
        content: pack,
        ...(backend === undefined ? {} : { backend }),
        edition: testEdition({
          isFeatureEnabled: (feature) => !off.includes(feature),
          userSettingDefaults: { notificationTimes: ['09:00'], mix: { categoryIds: ['test'] } },
        }),
        userState,
        clock: time.clock,
        random,
        reportError,
        scheduling: {
          scheduler,
          ellipsis: '…',
          titles: ['{word}'],
          farewell: 'Farewell',
          streakWarning: 'Streak warning',
          goalNotMet: 'Goal not met',
          noWordToday: 'No word today',
        },
      });
    return { time, userState, scheduler, reportError, open };
  }

  return { records, disk, launch };
}

type App = Awaited<ReturnType<typeof openComposition>>;

/** The Word of the Day as the Feed opens with it. */
function wordOfTheDayIn(app: App): string {
  const [first] = app.feed.cards;
  if (first?.kind !== 'word' || first.wordOfTheDay === undefined) {
    throw new Error('No Word of the Day first');
  }
  return first.entryId;
}

/** The Entry of the card first in the Feed is Seen. */
async function seeFirstCard(app: App, time: ReturnType<typeof fakeClock>) {
  await app.feed.show(0);
  time.advance(3000);
  await app.feed.show(undefined);
}

/** A phone used on day one, its disk full by the morning of day two. */
async function fullOnDayTwo() {
  const used = phone();
  const first = await used.launch(DAY_ONE);
  const app = await first.open();
  await seeFirstCard(app, first.time);
  await app.close();
  used.disk.full = true;
  return { ...used, yesterday: wordOfTheDayIn(app) };
}

describe('the composition opened on a full disk', () => {
  it('opens a new day with a new Word of the Day, reports each write and leaves what was kept as it was', async () => {
    const { records, launch, yesterday } = await fullOnDayTwo();
    const before = new Map(records);
    const { open, reportError } = await launch(DAY_TWO);

    const app = await open();

    expect(wordOfTheDayIn(app)).not.toBe(yesterday);
    expect(reportError).toHaveBeenCalledWith(expect.objectContaining({ message: FULL }));
    expect(records).toEqual(before);
  });

  it('opens with no Cycle kept yet, reopens on the same first Word and keeps both once there is room', async () => {
    const { records, disk, launch } = phone();
    const { open } = await launch(DAY_ONE);
    disk.full = true;

    const app = await open();
    const chosen = wordOfTheDayIn(app);
    const reopened = await open();
    await app.close();
    expect(wordOfTheDayIn(reopened)).toBe(chosen);

    disk.full = false;
    await reopened.favorites.add('w_03');
    expect(records.has('feed.cycle')).toBe(true);
    expect(wordOfTheDayIn(await (await launch(DAY_ONE)).open())).toBe(chosen);
  });

  it('opens when today cannot be kept as an Active Day, and counts it for this run', async () => {
    const { records, launch } = await fullOnDayTwo();
    const { open } = await launch(DAY_TWO, { off: ['xpLog'] });

    const app = await open();

    expect(app.progress.state.streak).toBe(1);
    expect(records.has('activeDays.2026-10-15')).toBe(false);
  });

  it('keeps the same Word of the Day for the whole run, also once reopened', async () => {
    const { launch } = await fullOnDayTwo();
    const { open, time } = await launch(DAY_TWO);
    const app = await open();
    const chosen = wordOfTheDayIn(app);

    await app.resume();
    await seeFirstCard(app, time).catch(() => undefined);
    expect(wordOfTheDayIn(app)).toBe(chosen);

    const reopened = await open();
    await app.close();
    expect(wordOfTheDayIn(reopened)).toBe(chosen);
  });

  it('keeps the same Word of the Day on the next launch that day, which has room', async () => {
    const { records, disk, launch } = await fullOnDayTwo();
    const chosen = wordOfTheDayIn(await (await launch(DAY_TWO)).open());
    disk.full = false;

    const { open, reportError } = await launch(DAY_TWO);

    expect(wordOfTheDayIn(await open())).toBe(chosen);
    expect(records.get('feed.wordOfTheDay')).toContain(chosen);
    expect(reportError).not.toHaveBeenCalled();
  });

  it('keeps what it held with the next write once there is room, so a Word of the Day Seen stays the day’s', async () => {
    const { records, disk, launch } = await fullOnDayTwo();
    const run = await launch(DAY_TWO);
    const app = await run.open();
    const chosen = wordOfTheDayIn(app);
    disk.full = false;

    await seeFirstCard(app, run.time);
    await app.close();

    expect(records.get('feed.wordOfTheDay')).toContain(chosen);
    expect(records.has(`feed.seen.${chosen}`)).toBe(true);
    const next = await (await launch(DAY_TWO)).open();
    expect(wordOfTheDayIn(next)).toBe(chosen);
  });

  it('moves the records of a Retired Word for this run, and never writes over a later change of them', async () => {
    const { records, disk, launch } = await fullOnDayTwo();
    records.set('favorites.w_old', '"2026-10-01T08:00:00.000Z"');
    records.set('hidden.w_old', '"2026-10-01T08:00:00.000Z"');
    const pack = createMemoryContentPort({
      categories: [...categories],
      words: [...words, word('w_old', { retired: true, replacedBy: 'w_19' })],
    });
    const run = await launch(DAY_TWO, { pack });

    const app = await run.open();
    expect(app.favorites.has('w_19')).toBe(true);
    expect(records.has('favorites.w_old')).toBe(true);

    disk.full = false;
    // Such as Sync, which writes the user state apart from the composition.
    await run.userState.write(new Map([['favorites.w_19', '"2026-09-09T08:00:00.000Z"']]));
    await app.favorites.add('w_03');

    expect(records.get('favorites.w_19')).toBe('"2026-09-09T08:00:00.000Z"');
    expect(records.has('favorites.w_old')).toBe(false);
    expect(records.has('hidden.w_19')).toBe(true);
  });

  it('never writes over a change Sync is writing as there is room again', async () => {
    const { records, disk, launch } = await fullOnDayTwo();
    records.set('favorites.w_old', '"2026-10-01T08:00:00.000Z"');
    const pack = createMemoryContentPort({
      categories: [...categories],
      words: [...words, word('w_old', { retired: true, replacedBy: 'w_19' })],
    });
    const run = await launch(DAY_TWO, { pack });
    const app = await run.open();
    disk.full = false;

    let answer = (): void => undefined;
    const answered = new Promise<void>((resolve) => {
      answer = resolve;
    });
    const pulled = run.userState.merge(async () => {
      await answered;
      return {
        untracked: new Map([['favorites.w_19', '"2026-09-09T08:00:00.000Z"']]),
        tracked: new Map(),
      };
    });
    const added = app.favorites.add('w_03');
    // The write of what is held waits its turn behind the pull by now.
    await settle();
    answer();
    await Promise.all([pulled, added]);

    expect(records.get('favorites.w_19')).toBe('"2026-09-09T08:00:00.000Z"');
    expect((await run.userState.pendingChanges()).has('favorites.w_19')).toBe(false);
    expect(records.has('favorites.w_03')).toBe(true);
  });

  it('hands the device no notification plan it could not keep, and hands it once there is room', async () => {
    const { disk, launch } = await fullOnDayTwo();
    const { open, scheduler, reportError } = await launch(DAY_TWO);
    const untouched = scheduler.plan;

    const app = await open();
    expect(scheduler.plan).toBe(untouched);
    expect(reportError).toHaveBeenCalled();

    disk.full = false;
    await app.resume();
    expect(scheduler.plan).not.toHaveLength(0);
  });

  it('still rejects a write that fails once it is open', async () => {
    const { launch } = await fullOnDayTwo();
    const app = await (await launch(DAY_TWO)).open();

    await expect(app.favorites.add('w_03')).rejects.toThrow(FULL);
    expect(app.favorites.has('w_03')).toBe(false);
  });

  it('still fails to open when the user state cannot be read', async () => {
    const { disk, launch } = await fullOnDayTwo();
    disk.full = false;
    const { open } = await launch(DAY_TWO);
    disk.readsFail = true;

    await expect(open()).rejects.toThrow('disk I/O error');
  });
});

/** The hero of the Dashboard's Word of the Day. */
function heroOf(app: App) {
  const block = app.dashboard.blocks.find((each) => each.kind === 'wordOfTheDay');
  if (block?.kind !== 'wordOfTheDay') throw new Error('No Word of the Day on the Dashboard');
  return block.hero;
}

/** The reader swipes through the Feed as the pager lets them: only to a card that is there. */
async function swipe(app: App, time: ReturnType<typeof fakeClock>, times: number) {
  await app.feed.show(app.feed.position);
  for (let swiped = 0; swiped < times; swiped += 1) {
    time.advance(3000);
    const next = app.feed.position + 1;
    if (next < app.feed.cards.length) await app.feed.show(next);
  }
}

const seenAt = (at: string) => JSON.stringify({ seenAt: at, wordOfTheDay: false });

describe('the Feed read on a full disk', () => {
  it('reveals the Word of the Day', async () => {
    const { launch, records } = await fullOnDayTwo();
    const { open } = await launch(DAY_TWO);
    const app = await open();
    const before = new Map(records);

    await app.dashboard.reveal();

    expect(heroOf(app)).toMatchObject({ state: 'revealed', wordId: wordOfTheDayIn(app) });
    expect(app.history.list[0]?.entryId).toBe(wordOfTheDayIn(app));
    expect(records).toEqual(before);
  });

  it('goes on past the first card on a day whose later question was not offered yet', async () => {
    const { records, launch } = await fullOnDayTwo();
    for (const [key, value] of userStateRecords.onboardingFinished.change(
      '2026-10-01T09:00:00.000Z',
    ))
      if (value !== undefined) records.set(key, value);
    const { open, time } = await launch(DAY_TWO);
    const app = await open();

    await swipe(app, time, 5);

    expect(app.feed.position).toBe(5);
    expect(app.feed.cards.filter((card) => card.kind === 'notice').length).toBeGreaterThan(0);
  });

  it('goes on past the first card on a Monday that reads the Community Word', async () => {
    const { disk, launch } = phone();
    const api = createFakeBackend();
    api.counters.answerCommunityWord({ entryId: 'w_07', adds: 12 });
    const { open, time } = await launch('2026-10-19T08:00:00+03:00', { backend: api.backend });
    disk.full = true;
    const app = await open();

    await swipe(app, time, 5);

    expect(app.feed.position).toBe(5);
    expect(
      app.feed.cards.filter((card) => card.kind === 'notice' && card.notice === 'communityWord'),
    ).toHaveLength(1);
  });

  it('goes on into a new Cycle once every Word is Seen', async () => {
    const { disk, launch } = phone();
    const few = createMemoryContentPort({ categories: [...categories], words: words.slice(0, 3) });
    const { open, time } = await launch(DAY_ONE, { pack: few });
    disk.full = true;
    const app = await open();

    await swipe(app, time, 5);

    expect(app.feed.position).toBe(5);
    expect(app.feed.cards.map(({ kind }) => kind)).toContain('end-of-cycle');
  });

  it('opens the next local day in the same run on its own Word of the Day, which can be revealed', async () => {
    const { disk, launch } = phone();
    const { open, time } = await launch(DAY_ONE, { off: ['xpLog'] });
    const app = await open();
    await seeFirstCard(app, time);
    const yesterday = wordOfTheDayIn(app);
    disk.full = true;

    time.set(DAY_TWO);
    await app.resume();
    await app.dashboard.reveal();

    const hero = heroOf(app);
    expect(hero).toMatchObject({ state: 'revealed', date: { day: 15 } });
    expect(hero.wordId).not.toBe(yesterday);
    expect(app.feed.cards[app.feed.position]?.entryId).toBe(hero.wordId);
    expect(app.progress.state.streak).toBe(2);
  });

  it('keeps what was read once there is room, and goes on with no relaunch', async () => {
    const { records, disk, launch } = await fullOnDayTwo();
    const { open, time } = await launch(DAY_TWO);
    const app = await open();
    await swipe(app, time, 3);
    const read = app.feed.cards.slice(0, 3).flatMap(({ entryId }) => entryId ?? []);
    expect(read.length).toBeGreaterThan(1);
    expect(records.has(`history.${String(read.at(-1))}`)).toBe(false);

    disk.full = false;
    await swipe(app, time, 1);

    expect(app.feed.position).toBe(4);
    for (const id of read) {
      expect(records.has(`history.${id}`)).toBe(true);
      expect(records.has(`feed.seen.${id}`)).toBe(true);
    }
    const next = await (await launch(DAY_TWO)).open();
    expect(next.feed.cards[next.feed.position]?.entryId).toBe(
      app.feed.cards[app.feed.position]?.entryId,
    );
  });

  it('keeps what it read with the time it was read at, so a later change of another device wins', async () => {
    const { records, disk, launch } = await fullOnDayTwo();
    const run = await launch(DAY_TWO);
    const app = await run.open();
    const chosen = wordOfTheDayIn(app);
    await seeFirstCard(app, run.time);
    const readAt = run.time.clock.now();

    run.time.advance(60 * 60 * 1000);
    disk.full = false;
    await app.favorites.add('w_03');

    const pending = await run.userState.pendingChanges();
    expect(pending.get(`history.${chosen}`)?.changedAt).toEqual(readAt);
    expect(pending.get('favorites.w_03')?.changedAt).toEqual(run.time.clock.now());
    expect(records.has(`history.${chosen}`)).toBe(true);
  });

  /** Another device's change of the Entry's History record, made at `at`, meets one read and held here at 08:00. */
  async function syncedAfter(at: string, value: string | null) {
    const { records, disk, launch } = await fullOnDayTwo();
    const run = await launch(DAY_TWO);
    const app = await run.open();
    const key = `history.${wordOfTheDayIn(app)}`;
    await seeFirstCard(app, run.time);
    run.time.set('2026-10-15T12:00:00+03:00');
    const pushed: string[] = [];
    const backend: Pick<Backend, 'sync'> = {
      sync: {
        pull: () =>
          Promise.resolve({
            records: [{ key, value, changedAt: new Date(at).getTime() }],
            cursor: 1,
            more: false,
          }),
        push: ({ changes }) => {
          pushed.push(...changes.map((change) => change.key));
          return Promise.resolve({});
        },
      },
    };
    const exchange = createSyncExchange({ userState: run.userState, backend, editionId: 'test' });
    const sync = () => exchange.sync('token', 'reader@example.com');
    return { records, disk, key, pushed, sync, app };
  }

  it('lets a later deletion of another device win over what it held', async () => {
    const { records, disk, key, pushed, sync, app } = await syncedAfter(
      '2026-10-15T11:00:00+03:00',
      null,
    );
    disk.full = false;
    await sync();
    await app.favorites.add('w_03');

    expect(records.has(key)).toBe(false);
    expect(pushed).not.toContain(key);
  });

  it('keeps what it held over an earlier record of another device', async () => {
    const { records, disk, key, pushed, sync } = await syncedAfter(
      '2026-10-14T11:00:00+03:00',
      seenAt('2026-10-14T08:00:00.000Z'),
    );
    disk.full = false;
    await sync();

    expect(records.get(key)).toContain('2026-10-15');
    expect(pushed).toContain(key);
  });

  it('does not sync while what it held cannot be kept', async () => {
    const { pushed, sync } = await syncedAfter('2026-10-15T11:00:00+03:00', null);

    await expect(sync()).rejects.toThrow(FULL);
    expect(pushed).toEqual([]);
  });

  it('never writes what it read over a record Sync wrote since', async () => {
    const { records, disk, launch } = await fullOnDayTwo();
    const run = await launch(DAY_TWO);
    const app = await run.open();
    const chosen = wordOfTheDayIn(app);
    await seeFirstCard(app, run.time);
    disk.full = false;

    const pulled = seenAt('2026-10-15T09:00:00.000Z');
    await run.userState.merge(() =>
      Promise.resolve({
        untracked: new Map([[`history.${chosen}`, pulled]]),
        tracked: new Map(),
      }),
    );
    await app.favorites.add('w_03');

    expect(records.get(`history.${chosen}`)).toBe(pulled);
    expect(records.has(`feed.seen.${chosen}`)).toBe(true);
  });

  it('keeps each of the writes refused together', async () => {
    const { records, disk, launch } = await fullOnDayTwo();
    const { open, time } = await launch(DAY_TWO);
    const app = await open();
    await app.feed.show(0);
    time.advance(3000);
    // The Day's Active Day, the Feed and a choice of the reader at once.
    await Promise.all([
      app.resume(),
      app.feed.show(undefined),
      app.favorites.add('w_03').catch(() => undefined),
    ]);

    disk.full = false;
    await app.favorites.add('w_04');

    expect(records.has(`history.${wordOfTheDayIn(app)}`)).toBe(true);
    expect(records.has('favorites.w_03')).toBe(false);
  });

  it('still rejects clearing History, which stays as it was', async () => {
    const { launch } = await fullOnDayTwo();
    const { open } = await launch(DAY_TWO);
    const app = await open();
    const before = app.history.list;

    await expect(app.history.clear()).rejects.toThrow(FULL);

    expect(before).not.toHaveLength(0);
    expect(app.history.list).toBe(before);
  });
});
