import { createAdminAccess, systemClock } from '@slovo/server-core';
import { describe, expect, it, onTestFinished } from 'vitest';

import { runAdminCommand } from '../admin/admin-command';
import { createAdminStore, hashToken } from '../admin/admin-store';
import { createDatabase } from '../database/database';
import { systemRandom } from '../random';
import { createCiRunStore } from './ci-run-store';
import {
  adminCommandDeps,
  TEST_CI_TOKEN,
  createTestDatabase,
  passTime,
  signedInAdmin,
  silentLogger,
  testApp,
  testDatabaseUrl,
} from '../test-support';

const DAY_MS = 24 * 60 * 60 * 1000;
const MINUTE_MS = 60 * 1000;

/** The backend on a database of the test's own, with a Власник signed in. */
async function backendWithOwner() {
  const own = await createTestDatabase(testDatabaseUrl());
  onTestFinished(() => own.drop());
  const database = createDatabase(own.url, silentLogger);
  onTestFinished(() => database.close());
  const backend = testApp({ database });
  const owner = await signedInAdmin(backend, 'owner');
  return { ...backend, owner, database };
}

/** A CI run on `main` as CI pushes it. */
const runOf = (
  runId: number,
  daysAgo: number,
  failedTests: string[],
  sha = `${String(runId)}abcdef0`,
) => ({
  runId,
  at: new Date(Date.now() - daysAgo * DAY_MS).toISOString(),
  sha,
  tests: 120,
  failedTests,
  coverage: [{ package: '@slovo/core', lines: 90 + runId, branches: 80 + runId }],
  jobs: [
    {
      name: 'checks',
      seconds: 300 + runId,
      span: { startedAt: '2026-11-13T13:37:03.000Z', completedAt: '2026-11-13T13:40:55.000Z' },
    },
  ],
});

const push = (backend: ReturnType<typeof testApp>, run: unknown, headers: Record<string, string>) =>
  backend.request('/v1/admin/ci-runs', {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...headers },
    body: JSON.stringify(run),
  });

const ci = { authorization: `Bearer ${TEST_CI_TOKEN}` };

describe('the CI history', () => {
  it('keeps each run CI pushes once and answers coverage, flaky tests and durations over time', async () => {
    const backend = await backendWithOwner();
    const failed = ['core > draws a card', 'core > breaks'];
    expect((await push(backend, runOf(2, 1, []), ci)).status).toBe(200);
    expect((await push(backend, runOf(1, 2, failed), ci)).status).toBe(200);
    expect((await push(backend, runOf(1, 2, ['another']), ci)).status).toBe(200);
    expect((await push(backend, runOf(3, 40, ['core > draws a card']), ci)).status).toBe(200);
    // A re-run of run 1's commit passes one of its failed tests: that one is flaky.
    const rerun = runOf(4, 1.5, ['core > breaks'], '1abcdef0');
    expect((await push(backend, rerun, ci)).status).toBe(200);

    const { runs } = await backend.owner.client.admin.ciHistory({ period: '7d' });

    expect(runs.map((run) => run.runId)).toEqual([1, 4, 2]);
    expect(runs[0]).toMatchObject({
      failedTests: failed,
      flakyTests: ['core > draws a card'],
      coverage: [{ package: '@slovo/core', lines: 91, branches: 81 }],
      jobs: [
        {
          name: 'checks',
          seconds: 301,
          span: { startedAt: '2026-11-13T13:37:03.000Z', completedAt: '2026-11-13T13:40:55.000Z' },
        },
      ],
    });
    expect(runs[1]).toMatchObject({ flakyTests: [] });
    expect(runs[2]).toMatchObject({ flakyTests: [], jobs: [{ name: 'checks', seconds: 302 }] });
  });

  it('answers the newest runs that fit when a period holds too much to read', async () => {
    const { database } = await backendWithOwner();
    const run = (runId: number, daysAgo: number) => ({
      ...runOf(runId, daysAgo, ['a failed test'.repeat(30)]),
      at: new Date(Date.now() - daysAgo * DAY_MS),
    });
    // Two runs fit in 1500 characters: each has over 390 in its failed test alone.
    const store = createCiRunStore(database, { readLength: 1500 });
    await store.add(run(1, 3));
    await store.add(run(3, 1));
    await store.add(run(2, 2));

    const runs = await store.between(new Date(Date.now() - 7 * DAY_MS), new Date());

    expect(runs).toEqual([run(2, 2), run(3, 1)]);
  });

  it('takes 60 runs in an hour, and more once it has passed', async () => {
    const backend = await backendWithOwner();
    const bare = (runId: number) => ({ ...runOf(runId, 1, []), coverage: [] });
    for (let runId = 1; runId <= 60; runId += 1) {
      expect((await push(backend, bare(runId), ci)).status).toBe(200);
    }

    const refused = await push(backend, bare(61), ci);

    expect(refused.status).toBe(429);
    expect(await refused.json()).toMatchObject({ code: 'TOO_MANY_REQUESTS' });
    const { runs } = await backend.owner.client.admin.ciHistory({ period: '7d' });
    expect(runs).toHaveLength(60);
    passTime(61 * MINUTE_MS);
    expect((await push(backend, bare(61), ci)).status).toBe(200);
  });

  it('drops a run no period shows, but keeps the newest coverage of a package for a year', async () => {
    const backend = await backendWithOwner();
    const store = createCiRunStore(backend.database);
    const of = (runId: number, daysAgo: number, name: string) => ({
      ...runOf(runId, daysAgo, []),
      at: new Date(Date.now() - daysAgo * DAY_MS),
      coverage: [{ package: name, lines: 90, branches: 80 }],
    });
    await store.add(of(1, 400, '@slovo/gone'));
    await store.add(of(2, 120, '@slovo/core'));
    await store.add(of(3, 110, '@slovo/ui'));
    await store.add(of(4, 89, '@slovo/core'));

    expect((await push(backend, runOf(5, 0, []), ci)).status).toBe(200);

    const kept = await store.between(new Date(0), new Date());
    expect(kept.map(({ runId }) => runId)).toEqual([3, 4, 5]);
  });

  it('keeps a run dated ahead of its push as one of now', async () => {
    const backend = await backendWithOwner();

    expect((await push(backend, runOf(1, -400, []), ci)).status).toBe(200);

    const { runs } = await backend.owner.client.admin.ciHistory({ period: '1d' });
    expect(runs.map(({ runId }) => runId)).toEqual([1]);
  });

  it("answers each package's coverage from its newest run that measured it, whatever the period", async () => {
    const backend = await backendWithOwner();
    const measured = (runId: number, daysAgo: number, coverage: object[]) => ({
      ...runOf(runId, daysAgo, []),
      coverage,
    });
    await push(backend, measured(1, 40, [{ package: '@slovo/ui', lines: 70, branches: 60 }]), ci);
    await push(backend, measured(2, 3, [{ package: '@slovo/core', lines: 88, branches: 77 }]), ci);
    await push(
      backend,
      measured(3, 2, [
        { package: '@slovo/core', lines: 91, branches: 80 },
        { package: '@slovo/admin', lines: 85, branches: 70 },
      ]),
      ci,
    );
    // The newest run touched only the docs: it measured no package.
    await push(backend, measured(4, 0.5, []), ci);

    const { coverage } = await backend.owner.client.admin.ciHistory({ period: '1d' });

    const at = (daysAgo: number) => new Date(Date.now() - daysAgo * DAY_MS).toISOString();
    expect(coverage).toEqual([
      { package: '@slovo/admin', lines: 85, branches: 70, at: at(2) },
      { package: '@slovo/core', lines: 91, branches: 80, at: at(2) },
      { package: '@slovo/ui', lines: 70, branches: 60, at: at(40) },
    ]);
  });

  it('refuses a push without the CI token, with an Агент token or an admin session', async () => {
    const backend = await backendWithOwner();
    const admin = createAdminAccess({
      store: createAdminStore(backend.database),
      clock: systemClock,
      random: systemRandom,
      hash: hashToken,
    });
    const out: string[] = [];
    await runAdminCommand(
      ['agent', 'add', 'claude-content'],
      adminCommandDeps(admin, backend.database),
      {
        out: (line) => out.push(line),
        err: () => undefined,
      },
    );
    const agent = out.find((line) => line.startsWith('slovo_agent_')) ?? '';
    expect(agent).not.toBe('');

    for (const headers of [
      {},
      { authorization: 'Bearer a-wrong-token' },
      { authorization: `Bearer ${agent}` },
      { cookie: backend.owner.cookie, 'x-slovo-admin': '1' },
    ]) {
      expect((await push(backend, runOf(9, 0, []), headers)).status).toBe(401);
    }
    expect((await backend.owner.client.admin.ciHistory({ period: '1d' })).runs).toEqual([]);
  });
});

describe('the Sentry numbers of Якість', () => {
  it("answers the period's numbers with the day before's and when they were read", async () => {
    const backend = await backendWithOwner();
    backend.sentry.set('crashFree', 99.5);
    backend.sentry.set('crashFree', 98, 'yesterday');
    backend.sentry.set('crashFreeUsers', 99.8);
    backend.sentry.set('newIssues', 0);
    const now = new Date();

    const answer = await backend.owner.client.admin.quality({ period: '7d' });

    expect(answer.capped).toBe(false);
    expect(new Date(answer.to).getTime() - new Date(answer.from).getTime()).toBe(7 * DAY_MS);
    expect(answer.kpis.crashFree).toEqual({
      state: 'ok',
      value: 99.5,
      yesterday: 98,
      atLeast: false,
      fetchedAt: now.toISOString(),
      stale: false,
    });
    expect(answer.kpis.crashFreeUsers).toMatchObject({ state: 'ok', value: 99.8 });
    expect(answer.kpis.newIssues).toMatchObject({ state: 'ok', value: 0 });
    expect(answer.kpis.backendP95).toMatchObject({ state: 'ok', value: null });
  });

  it('says the new issues are at least the count when Sentry had more pages than it reads', async () => {
    const backend = await backendWithOwner();
    backend.sentry.set('newIssues', { atLeast: 1000 });
    backend.sentry.set('newIssues', 12, 'yesterday');

    const answer = await backend.owner.client.admin.quality({ period: '1d' });

    expect(answer.kpis.newIssues).toMatchObject({
      state: 'ok',
      value: 1000,
      yesterday: 12,
      atLeast: true,
    });
  });

  it('cuts a period over 30 days to 30 and says so', async () => {
    const backend = await backendWithOwner();

    const answer = await backend.owner.client.admin.quality({ period: '90d' });

    expect(answer.capped).toBe(true);
    expect(new Date(answer.to).getTime() - new Date(answer.from).getTime()).toBe(30 * DAY_MS);
    const oldest = Math.min(...backend.sentry.asked.map((window) => window.from.getTime()));
    expect(Date.now() - oldest).toBe(31 * DAY_MS);
  });

  it('serves the kept numbers, marked stale, while Sentry limits the reads and asks again only once it allows', async () => {
    const backend = await backendWithOwner();
    backend.sentry.set('crashes', 4);
    const read = () => backend.owner.client.admin.quality({ period: '1d' });
    const first = await read();
    passTime(6 * MINUTE_MS);
    backend.sentry.limit(new Date(Date.now() + 10 * MINUTE_MS));

    const kept = { ...first.kpis.crashes, stale: true };
    expect((await read()).kpis.crashes).toEqual(kept);
    const asked = backend.sentry.asked.length;
    passTime(5 * MINUTE_MS);
    expect((await read()).kpis.crashes).toEqual(kept);
    expect(backend.sentry.asked).toHaveLength(asked);

    passTime(6 * MINUTE_MS);
    backend.sentry.limit(undefined);
    const fresh = await read();
    expect(fresh.kpis.crashes).toEqual({
      state: 'ok',
      value: 4,
      yesterday: null,
      atLeast: false,
      fetchedAt: new Date().toISOString(),
      stale: false,
    });
  });

  it('answers unavailable while Sentry has never been read', async () => {
    const backend = await backendWithOwner();
    backend.sentry.limit(new Date(Date.now() + MINUTE_MS));

    const answer = await backend.owner.client.admin.quality({ period: '1d' });

    expect(answer.kpis.errors).toEqual({ state: 'unavailable' });
  });
});
