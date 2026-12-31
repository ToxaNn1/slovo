import { randomUUID } from 'node:crypto';

import { lte } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';

import { rateLimits } from './database/schema';
import { createRateLimits } from './rate-limits';
import { newIp, passTime, testApp } from './test-support';

const MINUTE = 60 * 1000;

let emails = 0;
/** An email no other request of this file uses. */
const newEmail = () => `reader-${String((emails += 1))}@example.com`;

describe('the ended windows of the rate limits', () => {
  it('stay while a counted request comes within the hour, and go with the first one after it', async () => {
    const backend = testApp();
    const requestCode = () =>
      backend.clientFrom(newIp()).account.requestCode({ email: newEmail(), editionId: 'uk' });
    const ended = async () =>
      (
        await backend.database.db
          .select({ key: rateLimits.key })
          .from(rateLimits)
          .where(lte(rateLimits.windowEnds, new Date()))
      ).length;
    await requestCode();

    // The first request's windows of its IP address and of the address its
    // code was asked from, 10 minutes long, and of its code just sent, a
    // minute long, have ended.
    passTime(11 * MINUTE);
    await requestCode();
    expect(await ended()).toBe(3);

    // An hour since the first request: its hour's window and the second
    // request's IP window have ended too, and this request removes them all.
    passTime(50 * MINUTE);
    await requestCode();
    expect(await ended()).toBe(0);
  });
});

describe('a request heavier than the limit', () => {
  it('is refused whole, in a fresh window and in one that ended alike', async () => {
    const backend = testApp();
    const limits = createRateLimits(backend.database, { secret: 'a-secret-of-this-test' });
    const limit = { requests: 5, windowSeconds: 60 };
    const now = new Date();
    expect((await limits.take('heavy', limit, now, 6)).taken).toBe(false);
    // The refused request counted nothing: the whole limit is still free.
    expect((await limits.take('heavy', limit, now, 5)).taken).toBe(true);
    const later = new Date(now.getTime() + 61 * 1000);
    expect((await limits.take('heavy', limit, later, 6)).taken).toBe(false);
    expect((await limits.take('heavy', limit, later, 5)).taken).toBe(true);
  });
});

describe('requests that come together', () => {
  it('each count, and no more of them than the limit are taken', async () => {
    const backend = testApp();
    const limits = createRateLimits(backend.database, { secret: 'a-secret-of-this-test' });
    const limit = { requests: 3, windowSeconds: 60 };
    const now = new Date();
    const key = `together-${randomUUID()}`;

    const answers = await Promise.all(
      Array.from({ length: 12 }, () => limits.take(key, limit, now, 1)),
    );

    expect(answers.filter((answer) => answer.taken)).toHaveLength(3);
    expect((await limits.peek(key, now))?.count).toBe(3);
  });
});
