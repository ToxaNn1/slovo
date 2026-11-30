import { EAS_TTL_MS, GITHUB_TTL_MS } from '@slovo/server-core';
import { describe, expect, it, vi } from 'vitest';

import {
  createFakeEas,
  createFakeGitHub,
  EAS_FIXTURE,
  GITHUB_FIXTURE,
  passTime,
  signedInAdmin,
  testApp,
} from '../test-support';

/** A backend with a Власник, so the admin API is on, and fakes of GitHub and EAS. */
async function backendWithFakes() {
  const github = createFakeGitHub();
  const eas = createFakeEas();
  const backend = testApp({ github, eas });
  await signedInAdmin(backend, 'owner');
  return { backend, github, eas };
}

/** GitHub names a version milestone with its version first (`0.9 Beta`); the rest are left out. */
const versions = ['0.1', '0.9 Beta', '0.10 Later', '1.0 Release'].map((title) =>
  GITHUB_FIXTURE.milestones.find((milestone) => milestone.title === title),
);

describe('Розробка at /v1/admin/development', () => {
  it('answers what GitHub and EAS hold, read once within the ttl', async () => {
    const { backend, github, eas } = await backendWithFakes();
    const { client } = await signedInAdmin(backend, 'admin');
    const readAt = new Date().toISOString();

    const first = await client.admin.development();

    expect(first).toEqual({
      github: {
        state: 'ok',
        fetchedAt: readAt,
        stale: false,
        pullRequests: GITHUB_FIXTURE.pullRequests,
        mainCi: GITHUB_FIXTURE.recentCi[0],
        recentCi: GITHUB_FIXTURE.recentCi,
        milestones: versions,
        releases: GITHUB_FIXTURE.releases,
      },
      eas: {
        state: 'ok',
        fetchedAt: readAt,
        stale: false,
        builds: EAS_FIXTURE,
        buildsPerDay: expect.any(Array) as unknown,
      },
    });
    const [githubCalls, easCalls] = [github.calls, eas.calls];
    expect([githubCalls, easCalls]).toEqual([4, 1]);

    passTime(GITHUB_TTL_MS - 1);
    expect(await client.admin.development()).toEqual(first);
    expect([github.calls, eas.calls]).toEqual([githubCalls, easCalls]);

    passTime(1);
    const later = await client.admin.development();
    expect(later.github).toMatchObject({ state: 'ok', fetchedAt: new Date().toISOString() });
    expect(later.eas).toEqual(first.eas);
    expect([github.calls, eas.calls]).toEqual([8, 1]);

    passTime(EAS_TTL_MS - GITHUB_TTL_MS);
    expect((await client.admin.development()).eas).toMatchObject({
      fetchedAt: new Date().toISOString(),
    });
    expect(eas.calls).toBe(2);
  });

  it('answers a failing GitHub or EAS as unavailable, not as an error', async () => {
    const { backend, github } = await backendWithFakes();
    const { client } = await signedInAdmin(backend, 'admin');
    github.fail();

    const answer = await client.admin.development();

    expect(answer.github).toEqual({ state: 'unavailable' });
    expect(answer.eas).toMatchObject({ state: 'ok', builds: EAS_FIXTURE });
    expect(backend.reports).toEqual([]);

    const failingEas = createFakeEas();
    failingEas.fail();
    const other = testApp({ eas: failingEas });
    const owner = await signedInAdmin(other, 'owner');
    const fromOther = await owner.client.admin.development();
    expect(fromOther.eas).toEqual({ state: 'unavailable' });
    expect(fromOther.github).toMatchObject({ state: 'ok' });
  });

  it('answers no CI on main while main has no run yet', async () => {
    const github = {
      ...createFakeGitHub(),
      recentCi: () => Promise.resolve({ ok: true as const, value: [] }),
    };
    const backend = testApp({ github });
    const { client } = await signedInAdmin(backend, 'owner');

    expect((await client.admin.development()).github).toMatchObject({
      state: 'ok',
      mainCi: { state: 'none' },
      recentCi: [],
    });
  });

  it('shows the 10 newest builds and counts the builds of each of the last 6 Kyiv days', async () => {
    // 23:30 in Kyiv on 9 November: the Kyiv day is already the 10th.
    vi.setSystemTime(new Date('2026-11-09T22:30:00.000Z'));
    const builtAt = [
      '2026-11-09T22:10:00.000Z', // the 10th in Kyiv
      ...Array.from({ length: 11 }, () => '2026-11-08T12:00:00.000Z'),
      '2026-11-05T21:59:00.000Z', // 23:59 on the 5th in Kyiv: the oldest day shown
      '2026-11-04T12:00:00.000Z', // older than the last 6 days
    ];
    const [build] = EAS_FIXTURE;
    if (build === undefined) throw new Error('the fixture holds a build');
    const builds = builtAt.map((createdAt, index) => ({
      ...build,
      id: `b${String(index)}`,
      createdAt,
    }));
    const eas = {
      ...createFakeEas(),
      latestBuilds: () => Promise.resolve({ ok: true as const, value: builds }),
    };
    const backend = testApp({ eas });
    const { client } = await signedInAdmin(backend, 'owner');

    const answer = (await client.admin.development()).eas;

    expect(answer).toMatchObject({ state: 'ok', builds: builds.slice(0, 10) });
    expect(answer.state === 'ok' && answer.buildsPerDay).toEqual([
      { date: '2026-11-05', count: 1 },
      { date: '2026-11-06', count: 0 },
      { date: '2026-11-07', count: 0 },
      { date: '2026-11-08', count: 11 },
      { date: '2026-11-09', count: 0 },
      { date: '2026-11-10', count: 1 },
    ]);
  });

  it('keeps the last good read, with its time, marked stale, when a later read fails', async () => {
    const { backend, github } = await backendWithFakes();
    const { client } = await signedInAdmin(backend, 'admin');
    const first = await client.admin.development();
    expect(first.github).toMatchObject({ state: 'ok', stale: false });
    github.fail();
    passTime(GITHUB_TTL_MS);

    expect((await client.admin.development()).github).toEqual({ ...first.github, stale: true });
  });

  it('refuses a caller with no session', async () => {
    const { backend } = await backendWithFakes();

    expect((await backend.request('/v1/admin/development')).status).toBe(401);
  });
});
