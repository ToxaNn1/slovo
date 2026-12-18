import { FreestyleRequestSchema, MONTHLY_SERVER_MINUTES } from '@slovo/contracts/studio';
import { beforeEach, describe, expect, it, onTestFinished } from 'vitest';

import { createDatabase, type Database } from '../../database/database';
import {
  studioFreestyles,
  studioModelCalls,
  studioOwnerAlerts,
  studioRenders,
  studioSettings,
} from '../../database/schema';
import { silentLogger, testDatabaseUrl } from '../../test-support';
import { createFakeMessenger } from '../studio-fakes';
import type { StudioMessenger } from '../studio-ports';
import {
  createLimitSettings,
  createStudioLimits,
  FAILURES_TO_LOCK,
  type ServerRenderLimits,
  type StudioProblem,
} from './studio-limits';

const MINUTE = 60_000;

const PROBLEMS: readonly StudioProblem[] = [
  { kind: 'month-budget', spentUsd: 30.4, capUsd: 30 },
  { kind: 'day-cap', generations: 30, cap: 30 },
  { kind: 'render-failed', word: 'гамування', error: 'chromium crashed' },
  { kind: 'server-render-locked', failuresInRow: 3 },
  { kind: 'server-minutes-cap', minutes: 300, capMinutes: 300 },
];

/** The test file's database with no spend, no setting and no alert yet. */
function database(): Database {
  const database = createDatabase(testDatabaseUrl(), silentLogger);
  onTestFinished(() => database.close());
  return database;
}

beforeEach(async () => {
  const cleaned = createDatabase(testDatabaseUrl(), silentLogger);
  const { db } = cleaned;
  await db.delete(studioRenders);
  await db.delete(studioFreestyles);
  await db.delete(studioModelCalls);
  await db.delete(studioOwnerAlerts);
  await db.delete(studioSettings);
  await cleaned.close();
});

/** The studio's limits at a moment the test moves, telling a fake owner. */
function limitsAt(
  start: string,
  messenger: Pick<StudioMessenger, 'tellOwner'> = createFakeMessenger(),
) {
  let at = new Date(start);
  const db = database();
  const clock = { now: () => at };
  const limits = createStudioLimits({ database: db, clock, messenger });
  let freestyleId: string | undefined;

  /** A server Render that took `minutes` and finished at `finishedAt`. */
  async function rendered(
    minutes: number,
    finishedAt: string | null,
    renderer: 'server' | 'browser' | null = 'server',
  ) {
    if (freestyleId === undefined) {
      const [row] = await db.db
        .insert(studioFreestyles)
        .values({
          createdAt: at,
          request: FreestyleRequestSchema.parse({ prompt: 'коло', seconds: 8 }),
          status: 'ready',
        })
        .returning({ id: studioFreestyles.id });
      freestyleId = row?.id;
    }
    await db.db.insert(studioRenders).values({
      freestyleId,
      size: '9:16',
      createdAt: at,
      status: finishedAt === null ? 'failed' : 'done',
      renderer,
      finishedAt: finishedAt === null ? null : new Date(finishedAt),
      durationMs: minutes * MINUTE,
    });
  }

  /** One logged model call. */
  const called = (kind: 'post-pick' | 'caption', costUsd: number) =>
    db.db.insert(studioModelCalls).values({
      at,
      kind,
      inputTokens: 1,
      outputTokens: 1,
      cacheReadTokens: 0,
      cacheWriteTokens: 0,
      costUsd,
    });

  return {
    db,
    limits,
    settings: createLimitSettings(db),
    rendered,
    called,
    moveTo: (next: string) => {
      at = new Date(next);
    },
    restarted: () => createStudioLimits({ database: db, clock, messenger }),
    /** The server render's limits in one transaction, as the render queue holds them. */
    serverRender: <T>(work: (render: ServerRenderLimits) => Promise<T>) =>
      db.db.transaction((tx) => work(limits.serverRender(tx))),
  };
}

describe("the studio's spend", () => {
  it('counts the Kyiv day’s generations and the Kyiv month’s dollars against the caps', async () => {
    const s = limitsAt('2026-11-30T21:30:00Z'); // 23:30 in Kyiv, the 30th
    await s.called('post-pick', 0.5);
    await s.called('caption', 0.25);
    s.moveTo('2026-11-30T22:30:00Z'); // 00:30 in Kyiv, the 1st of December
    await s.called('post-pick', 1);
    expect(await s.limits.spend()).toEqual({
      monthUsd: 1,
      monthCapUsd: 30,
      generationsToday: 1,
      dailyCap: 30,
      serverMinutesMonth: 0,
      serverMinutesCap: MONTHLY_SERVER_MINUTES,
    });
  });

  it('counts the server minutes of the Kyiv month by when a server render finished', async () => {
    const s = limitsAt('2026-12-05T10:00:00Z');
    await s.rendered(10, '2026-11-30T22:30:00Z'); // the 1st of December in Kyiv
    await s.rendered(20, '2026-11-30T21:30:00Z'); // still November in Kyiv
    await s.rendered(30, '2026-12-02T10:00:00Z', 'browser');
    await s.rendered(40, null, null); // a Render waiting for its second attempt
    await s.rendered(5, '2026-12-04T10:00:00Z');
    expect((await s.limits.spend()).serverMinutesMonth).toBe(15);
  });
});

describe('admitting a model call', () => {
  it('refuses past the day cap and tells the owner once that Kyiv day', async () => {
    const messenger = createFakeMessenger();
    const s = limitsAt('2026-11-29T10:00:00Z', messenger);
    await s.db.db.insert(studioSettings).values({ id: 1, dailyGenerations: 1 });
    expect(await s.limits.admitModelCall('day-and-month')).toBeUndefined();
    await s.called('post-pick', 0.01);
    expect(await s.limits.admitModelCall('day-and-month')).toBe('DAILY_LIMIT');
    expect(await s.limits.admitModelCall('day-and-month')).toBe('DAILY_LIMIT');
    expect(messenger.ownerMessages).toEqual([
      'Студія: ліміт дня вичерпано — 1 з 1 генерацій. Завтра лічильник почнеться знову.',
    ]);
    s.moveTo('2026-11-29T22:00:00Z'); // midnight in Kyiv
    expect(await s.limits.admitModelCall('day-and-month')).toBeUndefined();
  });

  it('admits a call the month alone guards past the day cap, not past the month budget', async () => {
    const s = limitsAt('2026-11-29T10:00:00Z');
    await s.db.db.insert(studioSettings).values({ id: 1, dailyGenerations: 1, monthlyUsd: 0.05 });
    await s.called('post-pick', 0.01);
    expect(await s.limits.admitModelCall('month')).toBeUndefined();
    await s.called('post-pick', 0.05);
    expect(await s.limits.admitModelCall('month')).toBe('MONTHLY_BUDGET');
  });

  it('refuses past the month budget and tells the owner once that Kyiv month', async () => {
    const messenger = createFakeMessenger();
    const s = limitsAt('2026-11-02T10:00:00Z', messenger);
    await s.db.db.insert(studioSettings).values({ id: 1, monthlyUsd: 0.05 });
    await s.called('post-pick', 0.06);
    expect(await s.limits.admitModelCall('day-and-month')).toBe('MONTHLY_BUDGET');
    s.moveTo('2026-11-20T10:00:00Z');
    expect(await s.limits.admitModelCall('day-and-month')).toBe('MONTHLY_BUDGET');
    expect(messenger.ownerMessages).toEqual([
      'Студія: бюджет місяця вичерпано — $0.06 з $0.05. Нові генерації стануть доступні наступного місяця або коли ти піднімеш ліміт в адмінці.',
    ]);
    s.moveTo('2026-11-30T22:00:00Z'); // the 1st of December in Kyiv
    expect(await s.limits.admitModelCall('day-and-month')).toBeUndefined();
  });
});

describe('the server render', () => {
  it('closes once the minutes the owner sees reach the cap, and not before', async () => {
    const s = limitsAt('2026-12-05T10:00:00Z');
    await s.rendered(MONTHLY_SERVER_MINUTES - 1, '2026-12-04T10:00:00Z');
    await s.rendered(MONTHLY_SERVER_MINUTES, '2026-11-30T21:00:00Z'); // November in Kyiv
    expect((await s.limits.spend()).serverMinutesMonth).toBe(MONTHLY_SERVER_MINUTES - 1);
    expect(await s.serverRender((render) => render.closed())).toBeUndefined();

    await s.rendered(1, '2026-12-05T09:00:00Z');
    expect((await s.limits.spend()).serverMinutesMonth).toBe(MONTHLY_SERVER_MINUTES);
    expect(await s.serverRender((render) => render.closed())).toBe('cap');
  });

  it('names the problem once a done render spends the month’s last minutes', async () => {
    const s = limitsAt('2026-12-05T10:00:00Z');
    await s.rendered(MONTHLY_SERVER_MINUTES - 2, '2026-12-04T10:00:00Z');
    await s.rendered(1, '2026-12-05T10:00:00Z');
    expect(
      await s.serverRender((render) => render.done(MINUTE, new Date('2026-12-05T10:00:00Z'))),
    ).toEqual([]);
    await s.rendered(1, '2026-12-05T10:00:00Z');
    expect(
      await s.serverRender((render) => render.done(MINUTE, new Date('2026-12-05T10:00:00Z'))),
    ).toEqual([{ kind: 'server-minutes-cap', minutes: 300, capMinutes: 300 }]);
    await s.rendered(1, '2026-12-05T10:00:00Z');
    expect(
      await s.serverRender((render) => render.done(MINUTE, new Date('2026-12-05T10:00:00Z'))),
    ).toEqual([]);
  });

  it('names the problem for the month the render finished in, though the clock reads the next', async () => {
    const s = limitsAt('2026-12-31T22:00:01Z'); // the 1st of January in Kyiv
    await s.rendered(MONTHLY_SERVER_MINUTES - 1, '2026-12-30T10:00:00Z');
    await s.rendered(1, '2026-12-31T21:59:59Z'); // the 31st of December in Kyiv
    expect(
      await s.serverRender((render) => render.done(MINUTE, new Date('2026-12-31T21:59:59Z'))),
    ).toEqual([{ kind: 'server-minutes-cap', minutes: 300, capMinutes: 300 }]);
  });

  it('locks after 3 failed Renders in a row, until the admin turns it on', async () => {
    const s = limitsAt('2026-12-05T10:00:00Z');
    for (let failed = 1; failed < FAILURES_TO_LOCK; failed += 1) {
      expect(await s.serverRender((render) => render.failed())).toEqual([]);
    }
    expect(await s.serverRender((render) => render.failed())).toEqual([
      { kind: 'server-render-locked', failuresInRow: 3 },
    ]);
    expect(await s.serverRender((render) => render.closed())).toBe('off');
    expect(await s.serverRender((render) => render.failed())).toEqual([]);
    expect(await s.settings.state()).toEqual({
      serverRender: false,
      failuresInRow: 4,
      monthlyUsd: 30,
    });

    await s.settings.enableServerRender();
    expect(await s.settings.state()).toMatchObject({ serverRender: true, failuresInRow: 0 });
    expect(await s.serverRender((render) => render.closed())).toBeUndefined();
  });

  it('counts only failures in a row', async () => {
    const s = limitsAt('2026-12-05T10:00:00Z');
    await s.serverRender((render) => render.failed());
    await s.serverRender((render) => render.failed());
    expect(await s.settings.state()).toMatchObject({ failuresInRow: 2 });
    await s.serverRender((render) => render.done(MINUTE, new Date('2026-12-05T10:00:00Z')));
    expect(await s.settings.state()).toMatchObject({ serverRender: true, failuresInRow: 0 });
  });

  it('keeps the monthly cap the owner set', async () => {
    const s = limitsAt('2026-12-05T10:00:00Z');
    await s.settings.setMonthlyUsd(45);
    expect((await s.limits.spend()).monthCapUsd).toBe(45);
    expect((await s.settings.state()).monthlyUsd).toBe(45);
  });
});

describe("the owner's alerts", () => {
  it('tells the owner of each problem once a period', async () => {
    const messenger = createFakeMessenger();
    const { limits } = limitsAt('2026-11-29T10:00:00Z', messenger);
    for (const problem of PROBLEMS) expect(await limits.tell(problem)).toBe(true);
    for (const problem of PROBLEMS) expect(await limits.tell(problem)).toBe(false);
    expect(messenger.ownerMessages).toEqual([
      'Студія: бюджет місяця вичерпано — $30.40 з $30. Нові генерації стануть доступні наступного місяця або коли ти піднімеш ліміт в адмінці.',
      'Студія: ліміт дня вичерпано — 30 з 30 генерацій. Завтра лічильник почнеться знову.',
      'Студія: серверний рендер не вдався («гамування»): chromium crashed',
      'Студія: серверний рендер вимкнено після 3 збоїв поспіль. Відео робляться в браузері, доки ти не ввімкнеш його в адмінці.',
      'Студія: місячний ліміт хвилин серверного рендеру вичерпано (300 з 300 хв). До кінця місяця відео робляться в браузері.',
    ]);
  });

  it('tells again on the next Kyiv day, not before', async () => {
    const messenger = createFakeMessenger();
    const { limits, moveTo } = limitsAt('2026-11-29T10:00:00Z', messenger);
    const failed = { kind: 'render-failed', word: '', error: 'chromium crashed' } as const;
    await limits.tell(failed);
    moveTo('2026-11-29T21:59:00Z'); // 23:59 in Kyiv
    expect(await limits.tell(failed)).toBe(false);
    moveTo('2026-11-29T22:00:00Z'); // midnight in Kyiv
    expect(await limits.tell(failed)).toBe(true);
    expect(messenger.ownerMessages).toHaveLength(2);
  });

  it('tries again when Telegram did not take the message', async () => {
    const sent: string[] = [];
    let up = false;
    const { limits } = limitsAt('2026-11-29T10:00:00Z', {
      tellOwner: (text) => {
        if (up) sent.push(text);
        return up ? Promise.resolve(true) : Promise.reject(new Error('offline'));
      },
    });
    const capped = { kind: 'day-cap', generations: 30, cap: 30 } as const;
    expect(await limits.tell(capped)).toBe(false);
    up = true;
    expect(await limits.tell(capped)).toBe(true);
    expect(await limits.tell(capped)).toBe(false);
    expect(sent).toHaveLength(1);
  });

  it('does not tell again after a restart the same day', async () => {
    const messenger = createFakeMessenger();
    const { limits, restarted } = limitsAt('2026-11-29T10:00:00Z', messenger);
    await limits.tell({ kind: 'server-render-locked', failuresInRow: 3 });
    expect(await restarted().tell({ kind: 'server-render-locked', failuresInRow: 3 })).toBe(false);
    expect(messenger.ownerMessages).toHaveLength(1);
  });

  it('keeps each kind of problem apart, and never posts to the group', async () => {
    const messenger = createFakeMessenger();
    const { limits } = limitsAt('2026-11-29T10:00:00Z', messenger);
    await limits.tell({ kind: 'day-cap', generations: 30, cap: 30 });
    expect(await limits.tell({ kind: 'month-budget', spentUsd: 31, capUsd: 30 })).toBe(true);
    expect(messenger.posts).toEqual([]);
  });
});
