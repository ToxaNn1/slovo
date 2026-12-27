import {
  ALERT_THRESHOLD_DEFAULTS,
  createMonitor,
  createServiceUsage,
  runTold,
  type CiRun,
  type LimitUsage,
  type OpenBatch,
  type OwnerMessage,
  type SentryAlertRead,
  type SentryRead,
} from '@slovo/server-core';
import { randomUUID } from 'node:crypto';

import { sql } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';

import { createFakePostHog } from '../analytics/fake-posthog';
import { createDatabase } from '../database/database';
import { silentLogger, testDatabaseUrl } from '../test-support';
import { createAlertStore } from './alert-store';
import { growthOf, openBatchesOf } from './cron-command';
import { alertText } from './owner-chat';

/**
 * A Cron service over this file's database, with fake Sentry, PostHog, CI,
 * health and content queue, and a chat that keeps every message. Each test
 * runs on days of its own, so the alerts other tests kept are older than the
 * 24 hours a run sends.
 */
function cron(start: string) {
  const database = createDatabase(testDatabaseUrl(), silentLogger);
  let now = new Date(start);
  const numbers = new Map<SentryRead | SentryAlertRead, number>();
  const periods = new Map<SentryRead | SentryAlertRead, { from: Date; to: Date }>();
  const runs: CiRun[] = [];
  const batches: OpenBatch[] = [];
  const sent: OwnerMessage[] = [];
  const posthog = createFakePostHog();
  const failures: string[] = [];
  let batchesFail = false;
  let newAccounts = 0;
  let databaseBytes = 0;
  const newAccountsSince: Date[] = [];
  let healthFails = false;
  let runFails = false;
  let chatTakes = true;
  const clock = { now: () => now };
  const limits = new Map<string, { usage: LimitUsage[]; cycleStart?: Date }>();
  let usageReads = 0;
  const usage = createServiceUsage({
    ports: Object.fromEntries(
      ['Sentry', 'Neon', 'alerts'].map((name) => [
        name,
        {
          read: () => {
            usageReads += 1;
            if (name === 'alerts') {
              return Promise.resolve({
                ok: true as const,
                value: { kind: 'cron' as const, lastRun: null, nextRunAt: null },
              });
            }
            const read = limits.get(name);
            return Promise.resolve(
              read === undefined
                ? { ok: false as const, reason: 'unavailable' as const }
                : { ok: true as const, value: { kind: 'metered' as const, ...read } },
            );
          },
        },
      ]),
    ),
    clock,
  });
  const store = createAlertStore(database);
  const chat = {
    send: (message: OwnerMessage) => {
      if (chatTakes) sent.push(message);
      return Promise.resolve(chatTakes);
    },
  };
  const logFailure = (message: string) => failures.push(message);
  const monitor = createMonitor({
    settings: {
      thresholds: () =>
        runFails
          ? Promise.reject(new Error('connection refused'))
          : Promise.resolve(ALERT_THRESHOLD_DEFAULTS),
    },
    store,
    chat,
    sentry: {
      read: (read, period) => {
        periods.set(read, period);
        return Promise.resolve({ ok: true, value: numbers.get(read) ?? null });
      },
    },
    posthog,
    ciRuns: {
      between: (from, to) => Promise.resolve(runs.filter(({ at }) => at >= from && at <= to)),
    },
    health: {
      up: () => (healthFails ? Promise.reject(new Error('no answer')) : Promise.resolve(true)),
    },
    batches: {
      open: () =>
        batchesFail ? Promise.reject(new Error('connection reset')) : Promise.resolve(batches),
    },
    usage,
    growth: {
      newAccounts: (since) => {
        newAccountsSince.push(since);
        return Promise.resolve(newAccounts);
      },
      databaseBytes: () => Promise.resolve(databaseBytes),
    },
    editionIds: ['uk'],
    logFailure,
    clock,
  });
  return {
    sent,
    posthog,
    batches,
    runs,
    sentry: (read: SentryRead | SentryAlertRead, value: number) => numbers.set(read, value),
    periodOf: (read: SentryRead | SentryAlertRead) => periods.get(read),
    at: (time: string) => (now = new Date(time)),
    run: () => monitor.run(),
    /** The run as the Cron command makes it: the owner is told when it fails whole. */
    runTold: () => runTold({ monitor, store, chat, clock, logFailure }),
    failBatches: () => (batchesFail = true),
    newAccounts: (count: number) => (newAccounts = count),
    newAccountsSince,
    databaseBytes: (bytes: number) => (databaseBytes = bytes),
    failHealth: () => (healthFails = true),
    /** Whether the whole run fails, as with the thresholds out of reach. */
    failRun: (fails: boolean) => (runFails = fails),
    /** Whether the chat takes a message, or answers that it did not leave. */
    chatTakes: (takes: boolean) => (chatTakes = takes),
    failures,
    /** The Service's usage, counted from `cycleStart` when it has a billing day of its own. */
    usage: (name: string, usage: LimitUsage[], cycleStart?: string) =>
      limits.set(name, {
        usage,
        ...(cycleStart === undefined ? {} : { cycleStart: new Date(cycleStart) }),
      }),
    usageReads: () => usageReads,
    alerts: () => sent.flatMap((message) => (message.kind === 'alert' ? [message.alert] : [])),
  };
}

const ciRun = (runId: number, at: string, failedTests: string[]): CiRun => ({
  runId,
  at: new Date(at),
  sha: `${String(runId).padStart(7, '0')}abcdef`,
  tests: 100,
  failedTests,
  coverage: [],
  jobs: [],
});

describe('the Cron service', () => {
  it('sends the digest of yesterday from 09:00 Kyiv, once, with its numbers', async () => {
    // 07:00 UTC is 09:00 in Kyiv in winter (UTC+2).
    const c = cron('2026-11-10T06:59:00Z');
    c.posthog.answer('activeByDay', [{ key: '2026-11-09', count: 42 }]);
    c.posthog.answer('visitsByDay', [{ key: '2026-11-09', count: 120 }]);
    c.sentry('crashes', 3);
    c.runs.push(ciRun(1, '2026-11-09T12:00:00Z', []));
    c.batches.push({ id: 'b-digest', editionId: 'uk', records: 7 });

    await c.run();
    expect(c.sent.filter(({ kind }) => kind === 'digest')).toEqual([]);

    c.at('2026-11-10T07:00:00Z');
    await c.run();
    // The Cron service runs hourly at :00 (.railway/railway.ts).
    c.at('2026-11-10T08:00:00Z');
    await c.run();
    expect(c.sent.filter(({ kind }) => kind === 'digest')).toEqual([
      {
        kind: 'digest',
        digest: {
          day: '2026-11-09',
          active: 42,
          visits: 120,
          crashes: 3,
          lastCi: { sha: '0000001abcdef', at: new Date('2026-11-09T12:00:00Z'), failedTests: 0 },
          openBatches: 1,
          openRecords: 7,
        },
      },
    ]);
  });

  it('reads the API errors of the hour before the run, and fires once an hour above 2 %', async () => {
    const c = cron('2026-11-18T05:00:00Z');
    c.sentry('backendErrorRate', 2.5);

    await c.run();
    expect(c.periodOf('backendErrorRate')).toEqual({
      from: new Date('2026-11-18T04:00:00Z'),
      to: new Date('2026-11-18T05:00:00Z'),
    });
    c.at('2026-11-18T05:30:00Z');
    await c.run();
    c.at('2026-11-18T06:00:00Z');
    await c.run();
    expect(c.alerts()).toEqual([
      { kind: 'api-errors', percent: 2.5, threshold: 2 },
      { kind: 'api-errors', percent: 2.5, threshold: 2 },
    ]);
  });

  it('fires the crash-free alert below 99.5 %, not above it', async () => {
    const above = cron('2026-11-12T03:00:00Z');
    above.sentry('crashFree', 99.6);
    await above.run();
    expect(above.alerts()).toEqual([]);

    const below = cron('2026-11-14T03:00:00Z');
    below.sentry('crashFree', 99.4);
    await below.run();
    await below.run();
    expect(below.alerts()).toEqual([{ kind: 'crash-free', percent: 99.4, threshold: 99.5 }]);
  });

  it('averages the activity over the days PostHog has, for an Edition younger than a week', async () => {
    const c = cron('2026-11-26T03:00:00Z');
    c.posthog.answer('activeByDay', [
      { key: '2026-11-23', count: 100 },
      { key: '2026-11-24', count: 100 },
      { key: '2026-11-25', count: 40 },
    ]);
    await c.run();
    expect(c.alerts()).toContainEqual({
      kind: 'activity-drop',
      day: '2026-11-25',
      active: 40,
      average: 100,
      threshold: 50,
    });
  });

  it('counts a quiet day PostHog has no row for as no one active', async () => {
    const c = cron('2026-12-06T03:00:00Z');
    c.posthog.answer('activeByDay', [
      { key: '2026-11-28', count: 100 },
      { key: '2026-12-04', count: 100 },
      { key: '2026-12-05', count: 10 },
    ]);
    await c.run();
    expect(c.alerts()).toContainEqual({
      kind: 'activity-drop',
      day: '2026-12-05',
      active: 10,
      average: 200 / 7,
      threshold: 50,
    });
  });

  it('keeps the alerts of the other checks when one check throws, and logs it', async () => {
    const run = cron('2026-11-22T03:00:00Z');
    run.sentry('crashFree', 99.4);
    run.failBatches();
    await run.run();
    expect(run.alerts()).toEqual([
      { kind: 'crash-free', percent: 99.4, threshold: 99.5 },
      { kind: 'checks-failed', checks: ['batch-size'] },
    ]);
    expect(run.failures).toEqual(['alert check batch-size failed']);
  });

  it('tells the owner of checks that throw once a Kyiv day, whichever throw later that day', async () => {
    const run = cron('2026-11-23T03:00:00Z');
    run.failBatches();
    await run.run();
    run.at('2026-11-23T04:00:00Z');
    await run.run();
    // Review 10.12: another check starts to throw the same day, as a flaky one does.
    run.at('2026-11-23T05:00:00Z');
    run.failHealth();
    await run.run();
    expect(run.alerts()).toEqual([{ kind: 'checks-failed', checks: ['batch-size'] }]);
    expect(alertText({ kind: 'checks-failed', checks: ['batch-size', 'ci-red'] })).toBe(
      '🛠️ Перевірки сповіщень не спрацювали: batch-size, ci-red. Поки вони не працюють, про ці проблеми сповіщень не буде. Пишу про це раз на день, тож перевірок, які впадуть сьогодні пізніше, тут немає.',
    );

    run.at('2026-11-24T03:00:00Z');
    await run.run();
    expect(run.alerts()).toEqual([
      { kind: 'checks-failed', checks: ['batch-size'] },
      { kind: 'checks-failed', checks: ['backend-down', 'batch-size'] },
    ]);
  });

  // Bug hunt 25.12, finding 6: the digest reads the content queue too.
  it('still sends the alerts when the digest cannot be read, and tries the digest again', async () => {
    // 07:00 UTC is 10:00 in Kyiv in summer (UTC+3).
    const run = cron('2027-08-10T07:00:00Z');
    run.failBatches();
    run.failHealth();
    await run.run();
    run.at('2027-08-10T14:00:00Z');
    run.sentry('crashFree', 99.4);
    await run.run();

    expect(run.alerts()).toEqual([
      { kind: 'checks-failed', checks: ['backend-down', 'batch-size'] },
      { kind: 'crash-free', percent: 99.4, threshold: 99.5 },
    ]);
    expect(run.sent.filter(({ kind }) => kind === 'digest')).toEqual([]);
    expect(run.failures).toContain('daily digest failed');
  });

  it('tells the owner once a Kyiv day when the whole run fails, and still fails', async () => {
    const run = cron('2027-04-05T03:00:00Z');
    run.failRun(true);
    await expect(run.runTold()).rejects.toThrow('connection refused');
    run.at('2027-04-05T04:00:00Z');
    await expect(run.runTold()).rejects.toThrow('connection refused');
    expect(run.alerts()).toEqual([{ kind: 'run-failed', kept: true }]);
    expect(run.failures).toEqual([]);

    run.at('2027-04-06T03:00:00Z');
    await expect(run.runTold()).rejects.toThrow('connection refused');
    expect(run.alerts()).toHaveLength(2);

    // The run that works again tells of no failure a second time.
    run.at('2027-04-06T04:00:00Z');
    run.failRun(false);
    await run.runTold();
    expect(run.alerts()).toHaveLength(2);
    expect(alertText({ kind: 'run-failed', kept: true })).toBe(
      '🛠️ Запуск перевірок сповіщень упав. Сповіщення, які він устиг зберегти, надійдуть після наступного вдалого запуску, якщо він буде впродовж доби; решти перевірок цього разу не було. Про такі падіння пишу раз на день.',
    );
  });

  it('tells of a failed run with the next run that works, when the chat did not take it', async () => {
    const run = cron('2027-04-12T03:00:00Z');
    run.failRun(true);
    run.chatTakes(false);
    await expect(run.runTold()).rejects.toThrow('connection refused');
    expect(run.alerts()).toEqual([]);

    run.at('2027-04-12T04:00:00Z');
    run.failRun(false);
    run.chatTakes(true);
    await run.runTold();
    expect(run.alerts()).toEqual([{ kind: 'run-failed', kept: true }]);
  });

  it('tells of every failed run while the alerts can’t be kept either, in words that say so', async () => {
    const sent: OwnerMessage[] = [];
    const failures: string[] = [];
    const failedRun = () =>
      runTold({
        monitor: { run: () => Promise.reject(new Error('connection refused')) },
        store: {
          keep: () => Promise.reject(new Error('connection refused')),
          markSent: () => Promise.resolve(),
        },
        chat: {
          send: (message) => {
            sent.push(message);
            return Promise.resolve(true);
          },
        },
        clock: { now: () => new Date('2027-04-19T03:00:00Z') },
        logFailure: (message) => failures.push(message),
      });

    await expect(failedRun()).rejects.toThrow('connection refused');
    await expect(failedRun()).rejects.toThrow('connection refused');

    const alert = { kind: 'run-failed', kept: false } as const;
    expect(sent).toEqual([
      { kind: 'alert', alert },
      { kind: 'alert', alert },
    ]);
    expect(failures).toEqual(['the failed run was not kept', 'the failed run was not kept']);
    expect(alertText(alert)).toBe(
      '🛠️ Запуск перевірок сповіщень упав, і зберегти це сповіщення не вдалося: схоже, база даних недосяжна. Сповіщень і зведення не буде, доки вона не відповість. Писатиму про це з кожним невдалим запуском, тобто щогодини.',
    );
  });

  it('fails with the run’s own error when the chat fails too', async () => {
    const failures: string[] = [];
    const failed = runTold({
      monitor: { run: () => Promise.reject(new Error('connection refused')) },
      store: { keep: () => Promise.resolve(1), markSent: () => Promise.resolve() },
      chat: { send: () => Promise.reject(new Error('no network')) },
      clock: { now: () => new Date('2027-04-19T03:00:00Z') },
      logFailure: (message) => failures.push(message),
    });

    await expect(failed).rejects.toThrow('connection refused');
    expect(failures).toEqual(['the owner was not told of the failed run']);
  });

  it('fires the batch alert once for a batch of 201 records, not for 200', async () => {
    const c = cron('2026-11-16T03:00:00Z');
    c.batches.push(
      { id: 'b-200', editionId: 'uk', records: 200 },
      { id: 'b-201', editionId: 'uk', records: 201 },
    );
    await c.run();
    c.at('2026-11-16T03:15:00Z');
    await c.run();
    expect(c.alerts()).toEqual([
      { kind: 'batch-size', batchId: 'b-201', editionId: 'uk', records: 201, threshold: 200 },
    ]);
  });

  it('fires the new-Accounts alert above 300 in the 24 hours before the run, once a Kyiv day', async () => {
    const run = cron('2027-03-02T10:00:00Z');
    run.newAccounts(300);
    await run.run();
    expect(run.alerts()).toEqual([]);
    expect(run.newAccountsSince.at(-1)).toEqual(new Date('2027-03-01T10:00:00Z'));

    run.newAccounts(301);
    await run.run();
    run.at('2027-03-02T11:00:00Z');
    run.newAccounts(400);
    await run.run();

    expect(run.alerts()).toEqual([{ kind: 'new-accounts', accounts: 301, threshold: 300 }]);
    expect(alertText({ kind: 'new-accounts', accounts: 1301, threshold: 300 })).toBe(
      '👥 За добу з’явилося 1\u00a0301 нових акаунтів (поріг 300). Можливо, реєструються масово, наприклад з однієї поштової адреси.',
    );
  });

  it('fires the database-size alert above 1000 MB, once a Kyiv day', async () => {
    const run = cron('2027-03-04T10:00:00Z');
    const MB = 1024 * 1024;
    run.databaseBytes(1000 * MB);
    await run.run();
    expect(run.alerts()).toEqual([]);

    run.databaseBytes(1000 * MB + 1);
    await run.run();
    run.at('2027-03-04T11:00:00Z');
    run.databaseBytes(1100 * MB);
    await run.run();

    expect(run.alerts()).toEqual([{ kind: 'database-size', megabytes: 1001, threshold: 1000 }]);
    expect(alertText({ kind: 'database-size', megabytes: 1234, threshold: 1000 })).toBe(
      '🗄️ База займає 1\u00a0234 МБ (поріг 1\u00a0000 МБ). Подивіться, що в ній росте.',
    );
  });

  it('counts the Accounts made since a time, and reads the size of the database', async () => {
    const database = createDatabase(testDatabaseUrl(), silentLogger);
    await database.db.execute(sql`
      insert into accounts (email, name, email_verified, created_at, updated_at) values
        (${`old-${randomUUID()}@mail.com`}, '', true, '2031-05-01T09:59:59Z', now()),
        (${`new-${randomUUID()}@mail.com`}, '', true, '2031-05-01T10:00:00Z', now()),
        (${`newer-${randomUUID()}@mail.com`}, '', true, '2031-05-02T09:00:00Z', now())`);
    const growth = growthOf(database);

    await expect(growth.newAccounts(new Date('2031-05-01T10:00:00Z'))).resolves.toBe(2);
    await expect(growth.databaseBytes()).resolves.toBeGreaterThan(1024 * 1024);
  });

  it('fires the CI alert for a red push to main, once', async () => {
    const c = cron('2026-11-18T03:00:00Z');
    c.runs.push(
      ciRun(10, '2026-11-18T01:00:00Z', []),
      ciRun(11, '2026-11-18T02:00:00Z', ['words › finds a rare word']),
    );
    await c.run();
    await c.run();
    expect(c.alerts()).toEqual([
      {
        kind: 'ci-red',
        runId: 11,
        sha: '0000011abcdef',
        failedTests: ['words › finds a rare word'],
      },
    ]);
  });

  it('fires the limit alert at 90 %, once per Service, limit and month, none below', async () => {
    // A month of its own: the alerts other tests kept have other keys.
    const c = cron('2027-01-05T10:00:00Z');
    c.usage('Sentry', [
      { name: 'errors', unit: 'errors', used: 4500, limit: 5000 },
      { name: 'replays', unit: 'replays', used: 49, limit: 50 },
    ]);
    c.usage('Neon', [{ name: 'storage', unit: 'GB', used: 0.449, limit: 0.5 }]);
    await c.run();
    c.at('2027-01-05T11:00:00Z');
    c.usage('Sentry', [
      { name: 'errors', unit: 'errors', used: 4900, limit: 5000 },
      { name: 'replays', unit: 'replays', used: 50, limit: 50 },
    ]);
    await c.run();
    expect(c.alerts()).toEqual([
      {
        kind: 'service-limit',
        service: 'Sentry',
        period: '2027-01',
        usage: { name: 'errors', unit: 'errors', used: 4500, limit: 5000 },
      },
      {
        kind: 'service-limit',
        service: 'Sentry',
        period: '2027-01',
        usage: { name: 'replays', unit: 'replays', used: 49, limit: 50 },
      },
    ]);

    expect(alertText(c.alerts()[0] ?? { kind: 'backend-down' })).toBe(
      '🟡 Sentry: ліміт «errors» використано на 90 % — 4\u00a0500 з 5\u00a0000 errors за 2027-01.',
    );

    c.at('2027-02-01T00:05:00Z');
    await c.run();
    expect(c.alerts().map((alert) => (alert.kind === 'service-limit' ? alert.period : ''))).toEqual(
      ['2027-01', '2027-01', '2027-02', '2027-02'],
    );
  });

  // Bug hunt 25.12, finding 5.
  it('fires the limit alert once per billing cycle when the Service has a billing day', async () => {
    // Months of their own: the alerts other tests kept have other keys.
    const c = cron('2027-06-28T10:00:00Z');
    const errors = (used: number) => [{ name: 'errors', unit: 'errors', used, limit: 5000 }];
    c.usage('Sentry', errors(4800), '2027-06-20T00:00:00Z');
    await c.run();
    c.at('2027-07-01T10:00:00Z');
    await c.run();
    expect(c.alerts()).toHaveLength(1);
    expect(alertText(c.alerts()[0] ?? { kind: 'backend-down' })).toBe(
      '🟡 Sentry: ліміт «errors» використано на 96 % — 4\u00a0800 з 5\u00a0000 errors з 2027-06-20.',
    );

    c.at('2027-07-25T10:00:00Z');
    c.usage('Sentry', errors(4700), '2027-07-20T00:00:00Z');
    await c.run();
    expect(c.alerts().map((alert) => (alert.kind === 'service-limit' ? alert.period : ''))).toEqual(
      ['2027-06-20', '2027-07-20'],
    );
  });

  it('reads the usage once an hour, in the first run of the hour', async () => {
    const c = cron('2027-03-05T10:00:00Z');
    c.usage('Sentry', [{ name: 'errors', unit: 'errors', used: 4600, limit: 5000 }]);
    await c.run();
    expect(c.usageReads()).toBe(3);
    for (const minutes of ['15', '30', '45']) {
      c.at(`2027-03-05T10:${minutes}:00Z`);
      await c.run();
    }
    expect(c.usageReads()).toBe(3);
    expect(c.alerts()).toHaveLength(1);
  });

  it('counts the added and changed records of an open batch', async () => {
    const batches = openBatchesOf({
      batches: () =>
        Promise.resolve([
          {
            id: 'b-1',
            editionId: 'uk',
            author: 'agent-a',
            createdAt: '2026-11-01T00:00:00.000Z',
            description: null,
            added: 150,
            changed: 51,
            overLimit: true,
            revision: 'r1',
          },
        ]),
    });
    expect(await batches.open()).toEqual([{ id: 'b-1', editionId: 'uk', records: 201 }]);
  });
});
