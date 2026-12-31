import { describe, expect, it, vi } from 'vitest';

import { openComposition, type ContentReadPort, type FeatureSwitch } from './index';
import { createFakeNotificationScheduler, createMemoryContentPort } from './testing';
import { fakeClock, seededRandom, settle, testEdition, word } from './test-support';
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
    { pack = content, off = [] }: { pack?: ContentReadPort; off?: readonly FeatureSwitch[] } = {},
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
