import { describe, expect, it, onTestFinished } from 'vitest';

import { createDatabase } from '../../database/database';
import { studioOwnerAlerts } from '../../database/schema';
import { silentLogger, testDatabaseUrl } from '../../test-support';
import { createFakeMessenger } from '../studio-fakes';
import { createStudioOwnerAlerts, type StudioProblem } from './owner-alerts';

const PROBLEMS: readonly StudioProblem[] = [
  { kind: 'month-budget', spentUsd: 30.4, capUsd: 30 },
  { kind: 'day-cap', generations: 30 },
  { kind: 'render-failed', word: 'гамування', error: 'chromium crashed' },
  { kind: 'server-render-locked', failuresInRow: 3 },
  { kind: 'server-minutes-cap', minutes: 600, capMinutes: 600 },
];

/** The test file's database with no alert told yet. */
async function database() {
  const database = createDatabase(testDatabaseUrl(), silentLogger);
  onTestFinished(() => database.close());
  await database.db.delete(studioOwnerAlerts);
  return database;
}

async function alerts(start = '2026-11-29T10:00:00Z') {
  let at = new Date(start);
  const messenger = createFakeMessenger();
  const db = await database();
  const owner = createStudioOwnerAlerts({ database: db, messenger, now: () => at });
  return {
    owner,
    messenger,
    moveTo: (next: string) => {
      at = new Date(next);
    },
    /** The same alerts after a restart: what was told is in the database, not in memory. */
    restarted: () => createStudioOwnerAlerts({ database: db, messenger, now: () => at }),
  };
}

describe("the studio's owner alerts", () => {
  it('tells the owner of each problem once a day', async () => {
    const { owner, messenger } = await alerts();
    for (const problem of PROBLEMS) expect(await owner.report(problem)).toBe(true);
    for (const problem of PROBLEMS) expect(await owner.report(problem)).toBe(false);
    expect(messenger.ownerMessages).toEqual([
      'Студія: місячний бюджет вичерпано ($30.40 з $30.00). Нові генерації стоять до наступного місяця або до нового ліміту в адмінці.',
      'Студія: денний ліміт генерацій досягнуто (30). Нові генерації — завтра або після зміни ліміту в адмінці.',
      'Студія: серверний рендер не вдався («гамування»): chromium crashed',
      'Студія: серверний рендер вимкнено після 3 збоїв поспіль. Відео робляться в браузері, доки ти не ввімкнеш його в адмінці.',
      'Студія: місячний ліміт хвилин серверного рендеру вичерпано (600 з 600 хв). До кінця місяця відео робляться в браузері.',
    ]);
  });

  it('tells again on the next Kyiv day, not before', async () => {
    const { owner, messenger, moveTo } = await alerts('2026-11-29T10:00:00Z');
    const failed = PROBLEMS[2];
    if (failed === undefined) throw new Error('no problem');
    await owner.report(failed);
    moveTo('2026-11-29T21:59:00Z'); // 23:59 in Kyiv
    expect(await owner.report(failed)).toBe(false);
    moveTo('2026-11-29T22:00:00Z'); // midnight in Kyiv
    expect(await owner.report(failed)).toBe(true);
    expect(messenger.ownerMessages).toHaveLength(2);
  });

  it('tries again when Telegram did not take the message', async () => {
    const sent: string[] = [];
    let up = false;
    const owner = createStudioOwnerAlerts({
      database: await database(),
      messenger: {
        tellOwner: (text) => {
          if (up) sent.push(text);
          return up ? Promise.resolve(true) : Promise.reject(new Error('offline'));
        },
      },
      now: () => new Date('2026-11-29T10:00:00Z'),
    });
    const capped = { kind: 'day-cap', generations: 30 } as const;
    expect(await owner.report(capped)).toBe(false);
    up = true;
    expect(await owner.report(capped)).toBe(true);
    expect(await owner.report(capped)).toBe(false);
    expect(sent).toHaveLength(1);
  });

  it('does not tell again after a restart the same day', async () => {
    const { owner, messenger, restarted } = await alerts();
    await owner.report({ kind: 'server-render-locked', failuresInRow: 3 });
    expect(await restarted().report({ kind: 'server-render-locked', failuresInRow: 3 })).toBe(
      false,
    );
    expect(messenger.ownerMessages).toHaveLength(1);
  });

  it('keeps each kind of problem apart, and never posts to the group', async () => {
    const { owner, messenger } = await alerts();
    await owner.report({ kind: 'day-cap', generations: 30 });
    expect(await owner.report({ kind: 'month-budget', spentUsd: 31, capUsd: 30 })).toBe(true);
    expect(messenger.ownerMessages).toHaveLength(2);
    expect(messenger.posts).toEqual([]);
  });
});
