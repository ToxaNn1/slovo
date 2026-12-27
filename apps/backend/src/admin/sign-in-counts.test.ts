import { randomUUID } from 'node:crypto';

import { sql } from 'drizzle-orm';
import { describe, expect, it, onTestFinished } from 'vitest';

import { createDatabase } from '../database/database';
import {
  createTestDatabase,
  newIp,
  passTime,
  signedInAdmin,
  silentLogger,
  testApp,
  testDatabaseUrl,
} from '../test-support';

const MINUTE = 60 * 1000;
const DAY = 24 * 60 * MINUTE;
const newEmail = () => `reader-${randomUUID()}@example.com`;
/** The Kyiv day `YYYY-MM-DD` of the time `daysAgo` whole days before now. */
const kyivDate = (daysAgo: number) =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Kyiv' }).format(
    new Date(Date.now() - daysAgo * DAY),
  );
/** The `count` of each of the last `days` Kyiv days, oldest first, from a count per days ago. */
const perDay = (days: number, counts: Readonly<Record<number, number>>) =>
  Array.from({ length: days }, (_, index) => {
    const daysAgo = days - 1 - index;
    return { date: kyivDate(daysAgo), count: counts[daysAgo] ?? 0 };
  });

/** A backend on a database of the test's own, so the counts are this test's alone. */
async function ownBackend() {
  const own = await createTestDatabase(testDatabaseUrl());
  onTestFinished(() => own.drop());
  const database = createDatabase(own.url, silentLogger);
  onTestFinished(() => database.close());
  return testApp({ database });
}

describe('the Sign-in counts of Безпека', () => {
  it('count each Sign-in code sent on its day and each refusal on its limit and day', async () => {
    const backend = await ownBackend();
    const email = newEmail();
    const { account } = backend.clientFrom(newIp());
    const requestCode = () => account.requestCode({ email, editionId: 'uk' });
    // The hour takes 5 codes for an email from one IP address, a minute apart so none is a repeat.
    for (let sent = 0; sent < 5; sent += 1) {
      await requestCode();
      passTime(MINUTE);
    }
    await expect(requestCode()).rejects.toMatchObject({ code: 'TOO_MANY_REQUESTS' });
    passTime(2 * DAY);
    await requestCode();

    const owner = await signedInAdmin(backend, 'owner');
    const counts = await owner.client.admin.signInCounts({ period: '7d' });

    expect(counts.codesSent).toEqual(perDay(7, { 0: 1, 2: 5 }));
    expect(counts.refusals).toContainEqual({
      limit: 'codesPerEmail',
      perDay: perDay(7, { 2: 1 }),
    });
    expect(counts.refusals.find(({ limit }) => limit === 'codeRequestsPerIp')?.perDay).toEqual(
      perDay(7, {}),
    );
  });

  it('count a refusal of the IP address before the email is counted', async () => {
    const backend = await ownBackend();
    const client = backend.clientFrom(newIp());
    // The IP address's limit takes 20 code requests in 10 minutes.
    for (let sent = 0; sent < 20; sent += 1) {
      await client.account.requestCode({ email: newEmail(), editionId: 'uk' });
    }
    await expect(
      client.account.requestCode({ email: newEmail(), editionId: 'uk' }),
    ).rejects.toMatchObject({ code: 'TOO_MANY_REQUESTS' });

    const owner = await signedInAdmin(backend, 'owner');
    const counts = await owner.client.admin.signInCounts({ period: '1d' });

    expect(counts.codesSent).toEqual(perDay(1, { 0: 20 }));
    expect(counts.refusals).toEqual(
      [
        'codeRequestsPerIp',
        'codesPerEmail',
        'codesPerEmailPerDay',
        'codeChecksPerIp',
        'codeChecksPerEmailPerDay',
        'googleSignInsPerIp',
        'appleSignInsPerIp',
      ].map((limit) => ({
        limit,
        perDay: perDay(1, limit === 'codeRequestsPerIp' ? { 0: 1 } : {}),
      })),
    );
  });

  it('count a refusal of the Words not found by Search from one IP address', async () => {
    const backend = await ownBackend();
    const client = backend.clientFrom(newIp());
    // The IP address's limit takes 100 Words not found in a day.
    for (let sent = 0; sent < 100; sent += 1)
      await client.counters.searchNotFound({ editionId: 'uk', query: 'жмут' });
    await expect(
      client.counters.searchNotFound({ editionId: 'uk', query: 'жмут' }),
    ).rejects.toMatchObject({ code: 'TOO_MANY_REQUESTS' });

    const owner = await signedInAdmin(backend, 'owner');
    const counts = await owner.client.admin.signInCounts({ period: '1d' });

    expect(counts.counterRefusals).toEqual({ searchNotFoundPerIp: perDay(1, { 0: 1 }) });
    expect(
      counts.refusals.every(({ perDay: days }) => days.every(({ count }) => count === 0)),
    ).toBe(true);
  });

  it('leave a request standing when its count fails to be written', async () => {
    const backend = await ownBackend();
    await backend.database.db.execute(sql`drop table sign_in_counts`);

    await expect(
      backend.clientFrom(newIp()).account.requestCode({ email: newEmail(), editionId: 'uk' }),
    ).resolves.toEqual({});
  });

  it('answer the Власник alone, with numbers and no email', async () => {
    const backend = await ownBackend();
    const email = newEmail();
    await backend.clientFrom(newIp()).account.requestCode({ email, editionId: 'uk' });

    const owner = await signedInAdmin(backend, 'owner');
    const admin = await signedInAdmin(backend, 'admin');
    await expect(admin.client.admin.signInCounts({ period: '7d' })).rejects.toMatchObject({
      code: 'FORBIDDEN',
    });
    const counts = await owner.client.admin.signInCounts({ period: '30d' });

    expect(counts.codesSent).toHaveLength(30);
    expect(JSON.stringify(counts)).not.toContain(email);
    expect(JSON.stringify(counts)).not.toMatch(/@|token|hash|key/i);
  });
});
