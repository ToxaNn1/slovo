import { randomInt } from 'node:crypto';

import { and, eq } from 'drizzle-orm';
import { beforeAll, describe, expect, it, vi } from 'vitest';

import { createDatabase, type Database } from '../database/database';
import {
  communityCounters,
  contentWords,
  favoritesAdds,
  questionnaireCounters,
  rateLimits,
  searchNotFoundCounters,
  statisticsOffCounters,
} from '../database/schema';
import {
  contentWordsOf,
  newIp,
  passTime,
  silentLogger,
  testApp,
  testDatabaseUrl,
  testEditions,
} from '../test-support';

/** The Words the tests name by id, live in every Edition they count in. */
const NAMED = ['w_a', 'w_b', 'w_c', 'w_ab', 'w_a1'];
/** The Editions of the file's database whose Words the tests count. */
const COUNTED = ['uk', 'other'];
/** Live Words of the counted Editions, handed out one by one. */
const POOL = Array.from({ length: 4000 }, (_, index) => `w_p${index.toString(36)}`);
let handedOut = 0;

beforeAll(async () => {
  const database = createDatabase(testDatabaseUrl(), silentLogger);
  try {
    for (const editionId of COUNTED) await contentWordsOf(database, editionId, [...NAMED, ...POOL]);
  } finally {
    await database.close();
  }
});

/**
 * A live Word that no other test counts, since the tests of the file share
 * its database: the backend counts only live Entries of the Edition.
 */
function newEntryId(): string {
  const id = POOL[handedOut++];
  if (id === undefined) throw new Error('the pool of live Words is used up');
  return id;
}

const DAY = 24 * 60 * 60 * 1000;

type Delta = -1 | 0 | 1;

/** An event of the Entry, changing nothing unless told. */
const event = (entryId: string, change: { known?: Delta; unknown?: Delta; saved?: Delta } = {}) =>
  ({ entryId, known: 0, unknown: 0, saved: 0, ...change }) as const;

/** A request's body as JSON, for a test that sends its own request. */
const post = (body: unknown, headers: Record<string, string> = {}): RequestInit => ({
  method: 'POST',
  headers: { 'content-type': 'application/json', ...headers },
  body: JSON.stringify(body),
});

/** What the database keeps of the Entry's counters in the Edition: none, or its counts. */
async function countsOf({ db }: Database, entryId: string, editionId = 'uk') {
  const rows = await db
    .select()
    .from(communityCounters)
    .where(and(eq(communityCounters.editionId, editionId), eq(communityCounters.entryId, entryId)));
  return rows.map(({ known, unknown, saved }) => ({ known, unknown, saved }));
}

/** What the database keeps of the Entry's Favorites adds in the Edition: each ISO week by its Monday, oldest first. */
async function weeklyAddsOf({ db }: Database, entryId: string, editionId = 'uk') {
  const rows = await db
    .select()
    .from(favoritesAdds)
    .where(and(eq(favoritesAdds.editionId, editionId), eq(favoritesAdds.entryId, entryId)))
    .orderBy(favoritesAdds.week);
  return rows.map(({ week, adds }) => ({ week, adds }));
}

describe('counters.send', () => {
  it('adds the deltas of every event to the Entry’s counts and answers 202 with no body', async () => {
    const { request, database } = testApp();
    const word = newEntryId();
    const other = newEntryId();

    const response = await request(
      '/v1/counters/events',
      post({
        editionId: 'uk',
        events: [event(word, { known: 1, saved: 1 }), event(other, { unknown: 1 })],
      }),
    );

    expect(response.status).toBe(202);
    await expect(response.text()).resolves.toBe('');
    await expect(countsOf(database, word)).resolves.toEqual([{ known: 1, unknown: 0, saved: 1 }]);
    await expect(countsOf(database, other)).resolves.toEqual([{ known: 0, unknown: 1, saved: 0 }]);
  });

  it('sums the deltas of many devices', async () => {
    const { client, database } = testApp();
    const word = newEntryId();

    await client.counters.send({ editionId: 'uk', events: [event(word, { known: 1 })] });
    await client.counters.send({ editionId: 'uk', events: [event(word, { known: 1, saved: 1 })] });
    await client.counters.send({ editionId: 'uk', events: [event(word, { unknown: 1 })] });

    await expect(countsOf(database, word)).resolves.toEqual([{ known: 2, unknown: 1, saved: 1 }]);
  });

  it('moves one from known to unknown, and back', async () => {
    const { client, database } = testApp();
    const word = newEntryId();
    await client.counters.send({ editionId: 'uk', events: [event(word, { known: 1 })] });

    await client.counters.send({
      editionId: 'uk',
      events: [event(word, { known: -1, unknown: 1 })],
    });
    await expect(countsOf(database, word)).resolves.toEqual([{ known: 0, unknown: 1, saved: 0 }]);

    await client.counters.send({
      editionId: 'uk',
      events: [event(word, { known: 1, unknown: -1 })],
    });
    await expect(countsOf(database, word)).resolves.toEqual([{ known: 1, unknown: 0, saved: 0 }]);
  });

  it('takes one away when a mark or a Favorite is removed', async () => {
    const { client, clientFrom, database } = testApp();
    const word = newEntryId();
    await client.counters.send({ editionId: 'uk', events: [event(word, { known: 1, saved: 1 })] });
    await clientFrom(newIp()).counters.send({
      editionId: 'uk',
      events: [event(word, { known: 1, saved: 1 })],
    });

    await client.counters.send({
      editionId: 'uk',
      events: [event(word, { known: -1, saved: -1 })],
    });

    await expect(countsOf(database, word)).resolves.toEqual([{ known: 1, unknown: 0, saved: 1 }]);
  });

  it('never takes a count below zero', async () => {
    const { client, database } = testApp();
    const counted = newEntryId();
    const neverCounted = newEntryId();
    await client.counters.send({ editionId: 'uk', events: [event(counted, { unknown: 1 })] });

    await client.counters.send({
      editionId: 'uk',
      events: [
        event(counted, { known: 1, unknown: -1, saved: -1 }),
        event(neverCounted, { known: -1, saved: -1 }),
      ],
    });
    await client.counters.send({
      editionId: 'uk',
      events: [event(counted, { unknown: -1 }), event(neverCounted, { known: 1 })],
    });

    await expect(countsOf(database, counted)).resolves.toEqual([
      { known: 1, unknown: 0, saved: 0 },
    ]);
    // Had the removal gone below zero, the new mark would bring the count back to zero only.
    await expect(countsOf(database, neverCounted)).resolves.toEqual([
      { known: 1, unknown: 0, saved: 0 },
    ]);
  });

  it('keeps the counts of each Edition apart', async () => {
    const { client, database } = testApp({ editions: testEditions(['uk', 'other']).read() });
    const word = newEntryId();

    await client.counters.send({ editionId: 'uk', events: [event(word, { known: 1 })] });
    await client.counters.send({ editionId: 'other', events: [event(word, { saved: 1 })] });

    await expect(countsOf(database, word, 'uk')).resolves.toEqual([
      { known: 1, unknown: 0, saved: 0 },
    ]);
    await expect(countsOf(database, word, 'other')).resolves.toEqual([
      { known: 0, unknown: 0, saved: 1 },
    ]);
  });

  it('keeps one row of totals per Entry, which names no reader', async () => {
    const { request, database, ip } = testApp();
    const word = newEntryId();

    for (const from of ['203.0.113.7', '203.0.113.8']) {
      const response = await request(
        '/v1/counters/events',
        post(
          { editionId: 'uk', events: [event(word, { known: 1 })] },
          { authorization: 'Bearer a-session-token', 'x-forwarded-for': from },
        ),
      );
      expect(response.status).toBe(202);
    }

    const rows = await database.db
      .select()
      .from(communityCounters)
      .where(eq(communityCounters.entryId, word));
    // Two readers' changes, one row: the Edition, the Entry and the totals, nothing else.
    expect(rows).toEqual([
      {
        editionId: 'uk',
        entryId: word,
        known: 2,
        unknown: 0,
        saved: 0,
        seen: 0,
        listened: 0,
        shared: 0,
        gameRight: 0,
        gameWrong: 0,
      },
    ]);
    const kept = JSON.stringify(rows);
    expect(kept).not.toContain(ip);
    expect(kept).not.toContain('203.0.113');
    expect(kept).not.toContain('a-session-token');
  });

  it.each([
    ['a delta of two', [{ ...event('w_a'), known: 2 }]],
    ['known and unknown added at once', [event('w_a', { known: 1, unknown: 1 })]],
    ['an event that changes nothing', [event('w_a')]],
    ['an Entry twice', [event('w_a', { known: 1 }), event('w_a', { saved: 1 })]],
    ['an Entry id that is not one', [event('not-an-entry-id', { known: 1 })]],
    ['a device id', [{ ...event('w_a', { known: 1 }), deviceId: 'device-1' }]],
  ])('refuses a request with %s as 400 and counts nothing of it', async (_, events) => {
    const { request, database } = testApp();
    const word = newEntryId();

    const response = await request(
      '/v1/counters/events',
      post({ editionId: 'uk', events: [event(word, { known: 1 }), ...events] }),
    );

    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toMatchObject({ code: 'BAD_REQUEST' });
    await expect(countsOf(database, word)).resolves.toEqual([]);
  });

  it('counts nothing for an id that is no live Entry of the Edition, and the rest of the batch', async () => {
    const { client, database } = testApp({ editions: testEditions(['uk', 'third']).read() });
    const live = newEntryId();
    const unknown = `w_${randomInt(2 ** 47).toString(36)}`;
    const retired = `w_${randomInt(2 ** 47).toString(36)}`;
    const elsewhere = `w_${randomInt(2 ** 47).toString(36)}`;
    await contentWordsOf(database, 'uk', [retired], { retired: true });
    await contentWordsOf(database, 'third', [elsewhere]);

    await client.counters.send({
      editionId: 'uk',
      events: [live, unknown, retired, elsewhere].map((id) => event(id, { saved: 1 })),
    });

    await expect(countsOf(database, live)).resolves.toEqual([{ known: 0, unknown: 0, saved: 1 }]);
    for (const id of [unknown, retired, elsewhere]) {
      await expect(countsOf(database, id), id).resolves.toEqual([]);
      await expect(weeklyAddsOf(database, id), id).resolves.toEqual([]);
    }
  });

  it('refuses a request with no event as BAD_REQUEST', async () => {
    const { client } = testApp();

    await expect(client.counters.send({ editionId: 'uk', events: [] })).rejects.toMatchObject({
      code: 'BAD_REQUEST',
      status: 400,
    });
  });

  it('counts two batches sent at once that name the same Entries in opposite orders, both whole', async () => {
    const { clientFrom, database } = testApp();
    const words = Array.from({ length: 100 }, newEntryId);
    const events = words.map((word) => event(word, { known: 1, saved: 1 }));
    const rounds = 50;

    for (let round = 0; round < rounds; round++) {
      await Promise.all([
        clientFrom(newIp()).counters.send({ editionId: 'uk', events }),
        clientFrom(newIp()).counters.send({ editionId: 'uk', events: [...events].reverse() }),
      ]);
    }

    for (const word of words) {
      await expect(countsOf(database, word)).resolves.toEqual([
        { known: 2 * rounds, unknown: 0, saved: 2 * rounds },
      ]);
    }
  });

  it('answers an Edition it does not serve as NOT_FOUND and counts nothing', async () => {
    const { client, database } = testApp();
    const word = newEntryId();

    await expect(
      client.counters.send({ editionId: 'xx', events: [event(word, { known: 1 })] }),
    ).rejects.toMatchObject({ code: 'NOT_FOUND', status: 404 });
    await expect(countsOf(database, word, 'xx')).resolves.toEqual([]);
  });

  it('answers an Edition with Community Counters switched off as NOT_FOUND and counts nothing', async () => {
    const folder = testEditions(['off'], (config) => ({
      ...config,
      featureSwitches: { ...config.featureSwitches, communityCounters: 'off' },
    }));
    const { client, database } = testApp({ editions: folder.read() });
    const word = newEntryId();

    await expect(
      client.counters.send({ editionId: 'off', events: [event(word, { known: 1 })] }),
    ).rejects.toMatchObject({ code: 'NOT_FOUND', status: 404 });
    await expect(countsOf(database, word, 'off')).resolves.toEqual([]);
  });

  it('answers NOT_FOUND once the owner turns Community Counters off remotely', async () => {
    const { client, database, kill } = testApp({
      editions: testEditions(['remote']).read(),
    });
    const word = newEntryId();
    await kill('remote', 'communityCounters');

    await expect(
      client.counters.send({ editionId: 'remote', events: [event(word, { known: 1 })] }),
    ).rejects.toMatchObject({ code: 'NOT_FOUND', status: 404 });
    await expect(countsOf(database, word, 'remote')).resolves.toEqual([]);
  });
});

describe('the Favorites adds of an ISO week', () => {
  it('adds a saved +1 to the ISO week (UTC) it arrives in, across a Sunday/Monday boundary', async () => {
    const { clientFrom, database } = testApp();
    const word = newEntryId();
    const save = () =>
      clientFrom(newIp()).counters.send({ editionId: 'uk', events: [event(word, { saved: 1 })] });

    // Monday 26 October 2026 at midnight UTC opens the week.
    vi.setSystemTime(new Date('2026-10-26T00:00:00Z'));
    await save();
    // Sunday 1 November, the last second of the week in UTC, though Monday already in Kyiv.
    vi.setSystemTime(new Date('2026-11-01T23:59:59Z'));
    await save();
    // Monday 2 November at midnight UTC opens the next week.
    vi.setSystemTime(new Date('2026-11-02T00:00:00Z'));
    await save();

    await expect(weeklyAddsOf(database, word)).resolves.toEqual([
      { week: '2026-10-26', adds: 2 },
      { week: '2026-11-02', adds: 1 },
    ]);
  });

  it('counts one saved +1 of an Entry from one IP subject a week as an add, and every one in the totals', async () => {
    const { request, clientFrom, database } = testApp();
    const word = newEntryId();
    vi.setSystemTime(new Date('2026-10-26T09:00:00Z'));
    // Two addresses of one /64 network are one IP subject.
    const addresses = ['2001:db8:5:7::1', '2001:db8:5:7::2'];

    for (let sent = 0; sent < 10; sent++) {
      const response = await request(
        '/v1/counters/events',
        post({ editionId: 'uk', events: [event(word, { saved: 1 })] }),
        addresses[sent % 2],
      );
      expect(response.status).toBe(202);
    }
    await expect(weeklyAddsOf(database, word)).resolves.toEqual([{ week: '2026-10-26', adds: 1 }]);
    await expect(countsOf(database, word)).resolves.toEqual([{ known: 0, unknown: 0, saved: 10 }]);

    // Another network counts, and so does the same network the next week.
    await clientFrom(newIp()).counters.send({
      editionId: 'uk',
      events: [event(word, { saved: 1 })],
    });
    vi.setSystemTime(new Date('2026-11-02T09:00:00Z'));
    await clientFrom(addresses[0] ?? '').counters.send({
      editionId: 'uk',
      events: [event(word, { saved: 1 })],
    });

    await expect(weeklyAddsOf(database, word)).resolves.toEqual([
      { week: '2026-10-26', adds: 2 },
      { week: '2026-11-02', adds: 1 },
    ]);
  });

  it('keeps the total of an Entry kept again in Favorites by one network in the week', async () => {
    const { clientFrom, database } = testApp();
    const word = newEntryId();
    vi.setSystemTime(new Date('2026-10-27T09:00:00Z'));
    const home = clientFrom('203.0.113.77');

    // Added, removed, and added again from one network, as one reader or two behind one address.
    for (const saved of [1, -1, 1] as const) {
      await home.counters.send({ editionId: 'uk', events: [event(word, { saved })] });
    }

    await expect(countsOf(database, word)).resolves.toEqual([{ known: 0, unknown: 0, saved: 1 }]);
    await expect(weeklyAddsOf(database, word)).resolves.toEqual([{ week: '2026-10-26', adds: 1 }]);
  });

  it('counts the adds of one IP subject in windows that name no IP address', async () => {
    const { clientFrom, database } = testApp();
    const word = newEntryId();
    await clientFrom('2001:db8:9:6::15').counters.send({
      editionId: 'uk',
      events: [event(word, { saved: 1 })],
    });

    const keys = (await database.db.select({ key: rateLimits.key }).from(rateLimits)).map(
      (row) => row.key,
    );
    for (const key of keys) {
      expect(key).not.toContain('2001:db8');
      expect(key).not.toContain(word);
      expect(key).not.toContain(':');
    }
  });

  it('keeps an ISO week that spans two years under its Monday', async () => {
    const { client, database } = testApp();
    const word = newEntryId();

    vi.setSystemTime(new Date('2027-01-03T12:00:00Z'));
    await client.counters.send({ editionId: 'uk', events: [event(word, { saved: 1 })] });

    await expect(weeklyAddsOf(database, word)).resolves.toEqual([{ week: '2026-12-28', adds: 1 }]);
  });

  it('takes nothing from the adds of a week when a Favorite is removed', async () => {
    const { client, database } = testApp();
    const word = newEntryId();
    vi.setSystemTime(new Date('2026-10-30T10:00:00Z'));
    await client.counters.send({ editionId: 'uk', events: [event(word, { saved: 1 })] });

    // Removed in the same week, and again in the next.
    await client.counters.send({ editionId: 'uk', events: [event(word, { saved: -1 })] });
    vi.setSystemTime(new Date('2026-11-03T10:00:00Z'));
    await client.counters.send({ editionId: 'uk', events: [event(word, { saved: -1 })] });

    await expect(weeklyAddsOf(database, word)).resolves.toEqual([{ week: '2026-10-26', adds: 1 }]);
    await expect(countsOf(database, word)).resolves.toEqual([{ known: 0, unknown: 0, saved: 0 }]);
  });

  it('counts only Favorites as adds, not marks', async () => {
    const { client, database } = testApp();
    const marked = newEntryId();
    const saved = newEntryId();
    vi.setSystemTime(new Date('2026-10-28T09:00:00Z'));

    await client.counters.send({
      editionId: 'uk',
      events: [event(marked, { known: 1 }), event(saved, { unknown: 1, saved: 1 })],
    });

    await expect(weeklyAddsOf(database, marked)).resolves.toEqual([]);
    await expect(weeklyAddsOf(database, saved)).resolves.toEqual([{ week: '2026-10-26', adds: 1 }]);
  });

  it('keeps the adds of each Edition apart, with no row that names a reader', async () => {
    const { client, clientFrom, database, ip } = testApp({
      editions: testEditions(['uk', 'other']).read(),
    });
    const word = newEntryId();
    vi.setSystemTime(new Date('2026-10-28T09:00:00Z'));

    await client.counters.send({ editionId: 'uk', events: [event(word, { saved: 1 })] });
    await clientFrom(newIp()).counters.send({
      editionId: 'uk',
      events: [event(word, { saved: 1 })],
    });
    await client.counters.send({ editionId: 'other', events: [event(word, { saved: 1 })] });

    const rows = await database.db
      .select()
      .from(favoritesAdds)
      .where(eq(favoritesAdds.entryId, word))
      .orderBy(favoritesAdds.editionId);
    // The Edition, the Entry, the week and the adds, nothing else.
    expect(rows).toEqual([
      { editionId: 'other', entryId: word, week: '2026-10-26', adds: 1 },
      { editionId: 'uk', entryId: word, week: '2026-10-26', adds: 2 },
    ]);
    expect(JSON.stringify(rows)).not.toContain(ip);
  });

  it('adds nothing for a batch refused, or for an Edition with Community Counters switched off', async () => {
    const folder = testEditions(['uk', 'off'], (config) =>
      config.id === 'off'
        ? { ...config, featureSwitches: { ...config.featureSwitches, communityCounters: 'off' } }
        : config,
    );
    const { request, client, database } = testApp({ editions: folder.read() });
    const word = newEntryId();

    await request(
      '/v1/counters/events',
      post({ editionId: 'uk', events: [event(word, { saved: 1 }), { ...event('w_a'), known: 2 }] }),
    );
    await expect(
      client.counters.send({ editionId: 'off', events: [event(word, { saved: 1 })] }),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' });

    await expect(weeklyAddsOf(database, word)).resolves.toEqual([]);
    await expect(weeklyAddsOf(database, word, 'off')).resolves.toEqual([]);
  });
});

describe('the counter events from one IP address', () => {
  /** A batch of `size` events, each of a new Entry known once more. */
  const batch = (size: number) =>
    Array.from({ length: size }, () => event(newEntryId(), { known: 1 }));

  it('are at most 500 a day, each event of a batch counting: the 501st is TOO_MANY_REQUESTS with Retry-After, and counts nothing', async () => {
    const { client, request, database } = testApp();
    for (let sent = 0; sent < 5; sent++) {
      await client.counters.send({ editionId: 'uk', events: batch(100) });
    }
    passTime(DAY / 2);
    const word = newEntryId();

    const next = await request(
      '/v1/counters/events',
      post({ editionId: 'uk', events: [event(word, { known: 1, saved: 1 })] }),
    );

    expect(next.status).toBe(429);
    await expect(next.json()).resolves.toMatchObject({
      code: 'TOO_MANY_REQUESTS',
      message: 'Too many requests',
    });
    expect(next.headers.get('retry-after')).toBe(String(DAY / 2 / 1000));
    await expect(countsOf(database, word)).resolves.toEqual([]);
    await expect(weeklyAddsOf(database, word)).resolves.toEqual([]);
  });

  it('refuse a batch that crosses the limit whole', async () => {
    const { client, database } = testApp();
    for (let sent = 0; sent < 4; sent++) {
      await client.counters.send({ editionId: 'uk', events: batch(100) });
    }
    await client.counters.send({ editionId: 'uk', events: batch(99) });
    const crossing = batch(2);

    await expect(client.counters.send({ editionId: 'uk', events: crossing })).rejects.toMatchObject(
      { code: 'TOO_MANY_REQUESTS', status: 429 },
    );

    for (const { entryId } of crossing) {
      await expect(countsOf(database, entryId)).resolves.toEqual([]);
    }
  });

  it('count nothing of a batch refused, so a later batch that fits is taken', async () => {
    const { client, database } = testApp();
    for (let sent = 0; sent < 4; sent++) {
      await client.counters.send({ editionId: 'uk', events: batch(100) });
    }
    await client.counters.send({ editionId: 'uk', events: batch(90) });
    const refused = batch(20);
    const fitting = batch(10);

    await expect(client.counters.send({ editionId: 'uk', events: refused })).rejects.toMatchObject({
      code: 'TOO_MANY_REQUESTS',
    });
    await expect(
      client.counters.send({ editionId: 'uk', events: fitting }),
    ).resolves.toBeUndefined();

    for (const { entryId } of fitting) {
      await expect(countsOf(database, entryId)).resolves.toEqual([
        { known: 1, unknown: 0, saved: 0 },
      ]);
    }
    await expect(client.counters.send({ editionId: 'uk', events: batch(1) })).rejects.toMatchObject(
      { code: 'TOO_MANY_REQUESTS' },
    );
  });

  it('hold back no other IP address, and are taken again the next day', async () => {
    const { client, clientFrom } = testApp();
    for (let sent = 0; sent < 5; sent++) {
      await client.counters.send({ editionId: 'uk', events: batch(100) });
    }
    await expect(client.counters.send({ editionId: 'uk', events: batch(1) })).rejects.toMatchObject(
      { code: 'TOO_MANY_REQUESTS' },
    );

    await expect(
      clientFrom(newIp()).counters.send({ editionId: 'uk', events: batch(100) }),
    ).resolves.toBeUndefined();
    passTime(DAY);
    await expect(
      client.counters.send({ editionId: 'uk', events: batch(100) }),
    ).resolves.toBeUndefined();
  });

  it('count nothing sent to an Edition that does not serve Community Counters', async () => {
    const { client } = testApp();
    for (let sent = 0; sent < 6; sent++) {
      await expect(
        client.counters.send({ editionId: 'xx', events: batch(100) }),
      ).rejects.toMatchObject({ code: 'NOT_FOUND' });
    }

    await expect(
      client.counters.send({ editionId: 'uk', events: batch(100) }),
    ).resolves.toBeUndefined();
  });

  it('are counted in a window that names no IP address', async () => {
    const { clientFrom, database } = testApp();
    await clientFrom('2001:db8:9:8::15').counters.send({ editionId: 'uk', events: batch(1) });

    const keys = (await database.db.select({ key: rateLimits.key }).from(rateLimits)).map(
      (row) => row.key,
    );
    expect(keys.length).toBeGreaterThanOrEqual(1);
    for (const key of keys) {
      expect(key).not.toContain('2001:db8');
      expect(key).not.toContain(':');
    }
  });
});

describe('counters.read', () => {
  it('answers known, unknown and saved of several Entries, in the order asked, cached for 24 hours', async () => {
    const { client, request } = testApp();
    const word = newEntryId();
    const other = newEntryId();
    await client.counters.send({
      editionId: 'uk',
      events: [event(word, { known: 1, saved: 1 }), event(other, { unknown: 1 })],
    });
    await client.counters.send({ editionId: 'uk', events: [event(word, { known: 1 })] });

    const response = await request(`/v1/counters?edition=uk&entries=${other},${word}`);

    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toBe('public, max-age=86400');
    await expect(response.json()).resolves.toEqual({
      counters: [
        { entryId: other, known: 0, unknown: 1, saved: 0 },
        { entryId: word, known: 2, unknown: 0, saved: 1 },
      ],
    });
  });

  it('answers zeros for an Entry never counted, and for one whose counts went back to zero', async () => {
    const { client } = testApp();
    const neverCounted = newEntryId();
    const removed = newEntryId();
    await client.counters.send({ editionId: 'uk', events: [event(removed, { saved: 1 })] });
    await client.counters.send({ editionId: 'uk', events: [event(removed, { saved: -1 })] });

    await expect(
      client.counters.read({ edition: 'uk', entries: [neverCounted, removed].join(',') }),
    ).resolves.toEqual({
      counters: [
        { entryId: neverCounted, known: 0, unknown: 0, saved: 0 },
        { entryId: removed, known: 0, unknown: 0, saved: 0 },
      ],
    });
  });

  it('answers the counts of the Edition asked, not another’s', async () => {
    const { client } = testApp({ editions: testEditions(['uk', 'other']).read() });
    const word = newEntryId();
    await client.counters.send({ editionId: 'other', events: [event(word, { known: 1 })] });

    await expect(client.counters.read({ edition: 'uk', entries: word })).resolves.toEqual({
      counters: [{ entryId: word, known: 0, unknown: 0, saved: 0 }],
    });
  });

  it('answers 100 Entries at once', async () => {
    const { client } = testApp();
    const entries = Array.from({ length: 100 }, newEntryId);

    const { counters } = await client.counters.read({ edition: 'uk', entries: entries.join(',') });

    expect(counters.map(({ entryId }) => entryId)).toEqual(entries);
  });

  it.each([
    ['over 100 Entries', Array.from({ length: 101 }, newEntryId).join(',')],
    ['no Entry', ''],
    ['an Entry twice', 'w_a,w_a'],
    ['an Entry id that is not one', 'w_a,not-an-entry-id'],
  ])('refuses a request with %s as 400', async (_, entries) => {
    const { request } = testApp();

    const response = await request(`/v1/counters?edition=uk&entries=${entries}`);

    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toMatchObject({ code: 'BAD_REQUEST' });
  });

  it('answers an Edition it does not serve as NOT_FOUND', async () => {
    const { client } = testApp();

    await expect(client.counters.read({ edition: 'xx', entries: 'w_a' })).rejects.toMatchObject({
      code: 'NOT_FOUND',
      status: 404,
    });
  });

  it('answers NOT_FOUND for an Edition with Community Counters switched off, locally or remotely', async () => {
    const folder = testEditions(['off', 'remote'], (config) =>
      config.id === 'off'
        ? { ...config, featureSwitches: { ...config.featureSwitches, communityCounters: 'off' } }
        : config,
    );
    const { client, kill } = testApp({ editions: folder.read() });
    await kill('remote', 'communityCounters');

    for (const edition of ['off', 'remote']) {
      await expect(client.counters.read({ edition, entries: 'w_a' })).rejects.toMatchObject({
        code: 'NOT_FOUND',
        status: 404,
      });
    }
  });
});

describe('counters.communityWord', () => {
  /**
   * The backend serving an Edition of its own, since the Community Word is
   * the Edition's and the tests of the file share its database.
   */
  const newEditionId = () => `cw-${randomInt(2 ** 47).toString(36)}`;
  const ownEdition = async () => {
    const editionId = newEditionId();
    const backend = testApp({ editions: testEditions([editionId]).read() });
    await contentWordsOf(backend.database, editionId, NAMED);
    return { editionId, ...backend };
  };

  /** A device of its own adding each Entry to Favorites, on the test's clock. */
  const addToFavorites = (
    clientFrom: ReturnType<typeof testApp>['clientFrom'],
    editionId: string,
    entryIds: readonly string[],
  ) =>
    clientFrom(newIp()).counters.send({
      editionId,
      events: entryIds.map((entryId) => event(entryId, { saved: 1 })),
    });

  it('answers the Entry most added to Favorites last ISO week, with its adds', async () => {
    const { editionId, client, clientFrom, request } = await ownEdition();
    // The ISO week of Monday 2026-10-26.
    vi.setSystemTime(new Date('2026-10-26T00:00:00Z'));
    await addToFavorites(clientFrom, editionId, ['w_a', 'w_b', 'w_c']);
    vi.setSystemTime(new Date('2026-10-28T12:00:00Z'));
    await addToFavorites(clientFrom, editionId, ['w_b', 'w_c']);
    vi.setSystemTime(new Date('2026-11-01T23:59:59Z'));
    await addToFavorites(clientFrom, editionId, ['w_b']);
    // A Favorite removed takes nothing from the week's adds.
    await client.counters.send({ editionId, events: [event('w_b', { saved: -1 })] });

    vi.setSystemTime(new Date('2026-11-04T09:00:00Z'));
    const response = await request(`/v1/community/week?edition=${editionId}`);

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({
      communityWord: { entryId: 'w_b', adds: 3 },
    });
  });

  it('passes over an Entry retired since the week it was added in', async () => {
    const { editionId, client, clientFrom, database } = await ownEdition();
    vi.setSystemTime(new Date('2026-10-27T09:00:00Z'));
    await addToFavorites(clientFrom, editionId, ['w_a', 'w_b']);
    await addToFavorites(clientFrom, editionId, ['w_a']);
    await database.db
      .update(contentWords)
      .set({ retired: true })
      .where(and(eq(contentWords.editionId, editionId), eq(contentWords.id, 'w_a')));

    vi.setSystemTime(new Date('2026-11-02T09:00:00Z'));

    await expect(client.counters.communityWord({ edition: editionId })).resolves.toEqual({
      communityWord: { entryId: 'w_b', adds: 1 },
    });
  });

  it('gives a tie to the lower Entry id', async () => {
    const { editionId, client, clientFrom } = await ownEdition();
    vi.setSystemTime(new Date('2026-10-27T09:00:00Z'));
    await addToFavorites(clientFrom, editionId, ['w_b', 'w_ab', 'w_a1']);
    await addToFavorites(clientFrom, editionId, ['w_b', 'w_ab', 'w_a1', 'w_a']);

    vi.setSystemTime(new Date('2026-11-02T09:00:00Z'));

    // Lower by the code points of the id, as `<` compares strings: `1` comes before `b`.
    await expect(client.counters.communityWord({ edition: editionId })).resolves.toEqual({
      communityWord: { entryId: 'w_a1', adds: 2 },
    });
  });

  it('answers none for a week nobody added anything in, whatever the weeks around it had', async () => {
    const { editionId, client, clientFrom } = await ownEdition();
    vi.setSystemTime(new Date('2026-10-21T09:00:00Z'));
    await addToFavorites(clientFrom, editionId, ['w_a']);
    // Marks and a Favorite removed are no adds.
    vi.setSystemTime(new Date('2026-10-28T09:00:00Z'));
    await client.counters.send({
      editionId,
      events: [event('w_b', { known: 1 }), event('w_a', { saved: -1 })],
    });
    vi.setSystemTime(new Date('2026-11-03T09:00:00Z'));
    await addToFavorites(clientFrom, editionId, ['w_c']);

    await expect(client.counters.communityWord({ edition: editionId })).resolves.toEqual({
      communityWord: null,
    });
  });

  it('ignores the current week until it is over, by UTC', async () => {
    const { editionId, client, clientFrom } = await ownEdition();
    vi.setSystemTime(new Date('2026-10-28T09:00:00Z'));
    await addToFavorites(clientFrom, editionId, ['w_a']);
    vi.setSystemTime(new Date('2026-11-03T09:00:00Z'));
    await addToFavorites(clientFrom, editionId, ['w_b']);
    await addToFavorites(clientFrom, editionId, ['w_b']);

    vi.setSystemTime(new Date('2026-11-08T23:59:59Z'));
    await expect(client.counters.communityWord({ edition: editionId })).resolves.toEqual({
      communityWord: { entryId: 'w_a', adds: 1 },
    });

    vi.setSystemTime(new Date('2026-11-09T00:00:00Z'));
    await expect(client.counters.communityWord({ edition: editionId })).resolves.toEqual({
      communityWord: { entryId: 'w_b', adds: 2 },
    });
  });

  it('answers from the Edition’s own adds, not another’s', async () => {
    const editionId = newEditionId();
    const { client, clientFrom, database } = testApp({
      editions: testEditions([editionId, 'other']).read(),
    });
    await contentWordsOf(database, editionId, NAMED);
    vi.setSystemTime(new Date('2026-10-28T09:00:00Z'));
    await addToFavorites(clientFrom, 'other', ['w_a']);
    await addToFavorites(clientFrom, editionId, ['w_b']);

    vi.setSystemTime(new Date('2026-11-04T09:00:00Z'));
    await expect(client.counters.communityWord({ edition: editionId })).resolves.toEqual({
      communityWord: { entryId: 'w_b', adds: 1 },
    });
  });

  it('answers NOT_FOUND for `who`, the old name of «Рівень», and counts nothing', async () => {
    const { client, database } = testApp({ editions: testEditions(['qwho']).read() });

    await expect(
      client.counters.questionnaire({ editionId: 'qwho', question: 'who', answer: 'studying' }),
    ).rejects.toMatchObject({ code: 'NOT_FOUND', status: 404 });
    // Not even an answer another question takes.
    await expect(
      client.counters.questionnaire({ editionId: 'qwho', question: 'who', answer: 'none' }),
    ).rejects.toMatchObject({ code: 'NOT_FOUND', status: 404 });
    await expect(answersOf(database, 'qwho', 'who')).resolves.toEqual([]);
    await expect(answersOf(database, 'qwho')).resolves.toEqual([]);
  });

  it('answers NOT_FOUND for an Edition it does not serve, or with the Community Word or the Community Counters switched off, locally or remotely', async () => {
    const locallyOff = new Map([
      ['off', 'communityWord'],
      ['counters-off', 'communityCounters'],
    ]);
    const folder = testEditions(['off', 'remote', 'counters-off', 'counters-remote'], (config) => {
      const feature = locallyOff.get(config.id);
      return feature === undefined
        ? config
        : { ...config, featureSwitches: { ...config.featureSwitches, [feature]: 'off' } };
    });
    const { client, clientFrom, kill } = testApp({ editions: folder.read() });
    // Adds kept before the counters went off remotely give no Community Word after.
    vi.setSystemTime(new Date('2026-10-28T09:00:00Z'));
    await addToFavorites(clientFrom, 'counters-remote', ['w_a']);
    await kill('remote', 'communityWord');
    await kill('counters-remote', 'communityCounters');
    vi.setSystemTime(new Date('2026-11-04T09:00:00Z'));

    for (const edition of ['xx', 'off', 'remote', 'counters-off', 'counters-remote']) {
      await expect(client.counters.communityWord({ edition })).rejects.toMatchObject({
        code: 'NOT_FOUND',
        status: 404,
      });
    }
  });
});

/** What the database keeps of the answers to the Edition's question: each answer with its count. */
async function answersOf({ db }: Database, editionId: string, question = 'level') {
  const rows = await db
    .select()
    .from(questionnaireCounters)
    .where(
      and(
        eq(questionnaireCounters.editionId, editionId),
        eq(questionnaireCounters.question, question),
      ),
    )
    .orderBy(questionnaireCounters.answer);
  return rows.map(({ answer, count }) => ({ answer, count }));
}

describe('counters.questionnaire', () => {
  it('adds one to the count of the answer, per Edition, and answers 202 with no body', async () => {
    const { request, client, database } = testApp({
      editions: testEditions(['qa', 'qb']).read(),
    });

    const response = await request(
      '/v1/counters/questionnaire',
      post({ editionId: 'qa', question: 'level', answer: 'fair' }),
    );
    await client.counters.questionnaire({ editionId: 'qa', question: 'level', answer: 'fair' });
    await client.counters.questionnaire({ editionId: 'qa', question: 'level', answer: 'gourmet' });
    await client.counters.questionnaire({ editionId: 'qa', question: 'why', answer: 'play' });
    await client.counters.questionnaire({ editionId: 'qb', question: 'level', answer: 'good' });

    expect(response.status).toBe(202);
    await expect(response.text()).resolves.toBe('');
    await expect(answersOf(database, 'qa')).resolves.toEqual([
      { answer: 'fair', count: 2 },
      { answer: 'gourmet', count: 1 },
    ]);
    await expect(answersOf(database, 'qa', 'why')).resolves.toEqual([{ answer: 'play', count: 1 }]);
    await expect(answersOf(database, 'qb')).resolves.toEqual([{ answer: 'good', count: 1 }]);
  });

  it('keeps totals only: no column names a reader, a device or an IP address', async () => {
    const { clientFrom, database } = testApp({ editions: testEditions(['qid']).read() });
    await clientFrom('2001:db8:7:6::15').counters.questionnaire({
      editionId: 'qid',
      question: 'level',
      answer: 'good',
    });

    const rows = await database.db
      .select()
      .from(questionnaireCounters)
      .where(eq(questionnaireCounters.editionId, 'qid'));
    expect(rows).toEqual([{ editionId: 'qid', question: 'level', answer: 'good', count: 1 }]);
    const keys = (await database.db.select({ key: rateLimits.key }).from(rateLimits)).map(
      (row) => row.key,
    );
    for (const key of keys) expect(key).not.toContain('2001:db8');
  });

  it('refuses a request that names a reader or a device as BAD_REQUEST', async () => {
    const { request } = testApp();

    const response = await request(
      '/v1/counters/questionnaire',
      post({ editionId: 'uk', question: 'level', answer: 'fair', deviceId: 'd1' }),
    );

    expect(response.status).toBe(400);
  });

  it('answers NOT_FOUND for an answer that is not an option of the question, and counts nothing', async () => {
    const { client, database } = testApp({ editions: testEditions(['qx']).read() });

    await expect(
      client.counters.questionnaire({ editionId: 'qx', question: 'why', answer: 'studying' }),
    ).rejects.toMatchObject({ code: 'NOT_FOUND', status: 404 });
    await expect(answersOf(database, 'qx', 'why')).resolves.toEqual([]);
  });

  it('answers NOT_FOUND for an Edition it does not serve, or with the questionnaire switched off, locally or remotely', async () => {
    const folder = testEditions(['qoff'], (config) => ({
      ...config,
      featureSwitches: { ...config.featureSwitches, questionnaire: 'off' },
    }));
    const { client, database, kill } = testApp({
      editions: [...folder.read(), ...testEditions(['qremote']).read()],
    });
    await kill('qremote', 'questionnaire');

    for (const editionId of ['xx', 'qoff', 'qremote']) {
      await expect(
        client.counters.questionnaire({ editionId, question: 'level', answer: 'fair' }),
      ).rejects.toMatchObject({ code: 'NOT_FOUND', status: 404 });
      await expect(answersOf(database, editionId)).resolves.toEqual([]);
    }
  });

  // Ticket #2495: «Звідки ви дізналися про SLOVO?».
  it('counts «Звідки ви дізналися?» by its option, and refuses one that is no option, the switch off, or an Edition that does not ask it', async () => {
    const off = testEditions(['qsoff'], (config) => ({
      ...config,
      featureSwitches: { ...config.featureSwitches, questionnaire: 'off' },
    }));
    const unasked = testEditions(['qsnone'], (config) => {
      const { source: _source, ...questionnaire } = config.questionnaire;
      return { ...config, questionnaire };
    });
    const { client, database } = testApp({
      editions: [...testEditions(['qsrc']).read(), ...off.read(), ...unasked.read()],
    });
    const count = (editionId: string, answer: string) =>
      client.counters.questionnaire({ editionId, question: 'source', answer });

    await count('qsrc', 'friends');
    await count('qsrc', 'friends');
    await count('qsrc', 'tiktok');
    for (const [editionId, answer] of [
      ['qsrc', 'facebook'],
      ['qsoff', 'friends'],
      ['qsnone', 'friends'],
    ] as const) {
      await expect(count(editionId, answer)).rejects.toMatchObject({
        code: 'NOT_FOUND',
        status: 404,
      });
      if (editionId !== 'qsrc')
        await expect(answersOf(database, editionId, 'source')).resolves.toEqual([]);
    }

    await expect(answersOf(database, 'qsrc', 'source')).resolves.toEqual([
      { answer: 'friends', count: 2 },
      { answer: 'tiktok', count: 1 },
    ]);
  });

  it('counts the Daily Goal chosen, an Edition goal or `none`, and the bucket of the Notification time', async () => {
    const { client, database } = testApp({ editions: testEditions(['qgoal']).read() });
    const count = (question: 'dailyGoal' | 'notificationTime', answer: string) =>
      client.counters.questionnaire({ editionId: 'qgoal', question, answer });

    await count('dailyGoal', '25');
    await count('dailyGoal', '25');
    await count('dailyGoal', 'none');
    for (const bucket of ['morning', 'midday', 'evening', 'other', 'none', 'evening'])
      await count('notificationTime', bucket);

    await expect(answersOf(database, 'qgoal', 'dailyGoal')).resolves.toEqual([
      { answer: '25', count: 2 },
      { answer: 'none', count: 1 },
    ]);
    await expect(answersOf(database, 'qgoal', 'notificationTime')).resolves.toEqual([
      { answer: 'evening', count: 2 },
      { answer: 'midday', count: 1 },
      { answer: 'morning', count: 1 },
      { answer: 'none', count: 1 },
      { answer: 'other', count: 1 },
    ]);
  });

  it('answers NOT_FOUND for a goal the Edition does not offer or a bucket there is not, and counts nothing', async () => {
    const { client, database } = testApp({ editions: testEditions(['qbad']).read() });

    for (const [question, answer] of [
      ['dailyGoal', '30'],
      ['dailyGoal', 'morning'],
      ['notificationTime', 'night'],
      ['notificationTime', '25'],
    ] as const) {
      await expect(
        client.counters.questionnaire({ editionId: 'qbad', question, answer }),
      ).rejects.toMatchObject({ code: 'NOT_FOUND', status: 404 });
      await expect(answersOf(database, 'qbad', question)).resolves.toEqual([]);
    }
  });

  it('answers NOT_FOUND for the goal with the Daily Goal switched off, and the time with its step switched off', async () => {
    const folder = testEditions(['qsteps'], (config) => ({
      ...config,
      featureSwitches: { ...config.featureSwitches, dailyGoal: 'off', notificationTimeStep: 'off' },
    }));
    const { client, database } = testApp({ editions: folder.read() });

    for (const [question, answer] of [
      ['dailyGoal', '10'],
      ['notificationTime', 'morning'],
    ] as const) {
      await expect(
        client.counters.questionnaire({ editionId: 'qsteps', question, answer }),
      ).rejects.toMatchObject({ code: 'NOT_FOUND', status: 404 });
      await expect(answersOf(database, 'qsteps', question)).resolves.toEqual([]);
    }
  });

  it('are at most 100 a day from one IP address: the 101st is TOO_MANY_REQUESTS with Retry-After, and counts nothing', async () => {
    const { request, client, clientFrom, database } = testApp({
      editions: testEditions(['qlimit']).read(),
    });
    const answer = { editionId: 'qlimit', question: 'level', answer: 'fair' } as const;
    for (let sent = 0; sent < 100; sent++) await client.counters.questionnaire(answer);
    passTime(DAY / 2);

    const next = await request('/v1/counters/questionnaire', post(answer));

    expect(next.status).toBe(429);
    await expect(next.json()).resolves.toMatchObject({ code: 'TOO_MANY_REQUESTS' });
    expect(next.headers.get('retry-after')).toBe(String(DAY / 2 / 1000));
    await expect(answersOf(database, 'qlimit')).resolves.toEqual([{ answer: 'fair', count: 100 }]);
    await expect(clientFrom(newIp()).counters.questionnaire(answer)).resolves.toBeUndefined();
    passTime(DAY / 2);
    await expect(client.counters.questionnaire(answer)).resolves.toBeUndefined();
  });
});

/** What the database keeps of the Edition's switch-offs of anonymous statistics: each day, oldest first. */
async function switchOffsOf({ db }: Database, editionId: string) {
  const rows = await db
    .select()
    .from(statisticsOffCounters)
    .where(eq(statisticsOffCounters.editionId, editionId))
    .orderBy(statisticsOffCounters.day);
  return rows.map(({ day, count }) => ({ day, count }));
}

describe('counters.statisticsOff', () => {
  it('adds one to the switch-offs of the Edition on the Kyiv day it arrives, and answers 202 with no body', async () => {
    const { request, client, database } = testApp({
      editions: testEditions(['sa', 'sb']).read(),
    });

    // Kyiv is UTC+2 in November: its day turns at 22:00 UTC.
    vi.setSystemTime(new Date('2026-11-16T21:59:59Z'));
    const response = await request('/v1/counters/statistics-off', post({ editionId: 'sa' }));
    await client.counters.statisticsOff({ editionId: 'sa' });
    vi.setSystemTime(new Date('2026-11-16T22:00:00Z'));
    await client.counters.statisticsOff({ editionId: 'sa' });
    await client.counters.statisticsOff({ editionId: 'sb' });

    expect(response.status).toBe(202);
    await expect(response.text()).resolves.toBe('');
    await expect(switchOffsOf(database, 'sa')).resolves.toEqual([
      { day: '2026-11-16', count: 2 },
      { day: '2026-11-17', count: 1 },
    ]);
    await expect(switchOffsOf(database, 'sb')).resolves.toEqual([{ day: '2026-11-17', count: 1 }]);
  });

  it('keeps counts only: no column names a reader, a device or an IP address', async () => {
    const { clientFrom, database } = testApp({ editions: testEditions(['sid']).read() });
    vi.setSystemTime(new Date('2026-11-17T12:00:00Z'));
    await clientFrom('2001:db8:7:6::16').counters.statisticsOff({ editionId: 'sid' });

    const rows = await database.db
      .select()
      .from(statisticsOffCounters)
      .where(eq(statisticsOffCounters.editionId, 'sid'));
    expect(rows).toEqual([{ editionId: 'sid', day: '2026-11-17', count: 1 }]);
    const keys = (await database.db.select({ key: rateLimits.key }).from(rateLimits)).map(
      (row) => row.key,
    );
    for (const key of keys) expect(key).not.toContain('2001:db8');
  });

  it('refuses a request that names a reader, a Session or a device as BAD_REQUEST', async () => {
    const { request } = testApp();

    for (const extra of [{ installId: 'i1' }, { deviceId: 'd1' }, { session: 's1' }]) {
      const response = await request(
        '/v1/counters/statistics-off',
        post({ editionId: 'uk', ...extra }),
      );
      expect(response.status).toBe(400);
    }
  });

  it('answers NOT_FOUND for an Edition it does not serve, or with `statisticsOffCounter` off, locally or remotely', async () => {
    const folder = testEditions(['soff'], (config) => ({
      ...config,
      featureSwitches: { ...config.featureSwitches, statisticsOffCounter: 'off' },
    }));
    const { client, database, kill } = testApp({
      editions: [...folder.read(), ...testEditions(['sremote']).read()],
    });
    await kill('sremote', 'statisticsOffCounter');

    for (const editionId of ['xx', 'soff', 'sremote']) {
      await expect(client.counters.statisticsOff({ editionId })).rejects.toMatchObject({
        code: 'NOT_FOUND',
        status: 404,
      });
      await expect(switchOffsOf(database, editionId)).resolves.toEqual([]);
    }
  });

  it('are at most 20 a day from one IP address: the 21st is TOO_MANY_REQUESTS with Retry-After, and counts nothing', async () => {
    const { request, client, clientFrom, database } = testApp({
      editions: testEditions(['slimit']).read(),
    });
    vi.setSystemTime(new Date('2026-11-17T00:00:00Z'));
    const unit = { editionId: 'slimit' } as const;
    for (let sent = 0; sent < 20; sent++) await client.counters.statisticsOff(unit);
    passTime(DAY / 2);

    const next = await request('/v1/counters/statistics-off', post(unit));

    expect(next.status).toBe(429);
    await expect(next.json()).resolves.toMatchObject({ code: 'TOO_MANY_REQUESTS' });
    expect(next.headers.get('retry-after')).toBe(String(DAY / 2 / 1000));
    await expect(switchOffsOf(database, 'slimit')).resolves.toEqual([
      { day: '2026-11-17', count: 20 },
    ]);
    await expect(clientFrom(newIp()).counters.statisticsOff(unit)).resolves.toBeUndefined();
    passTime(DAY / 2);
    await expect(client.counters.statisticsOff(unit)).resolves.toBeUndefined();
  });
});

describe('the counts of use: seen, listened, shared, Game right and Game wrong', () => {
  /** What the database keeps of the Entry's counts of use in the Edition: none, or its counts. */
  async function usesOf({ db }: Database, entryId: string, editionId = 'uk') {
    const rows = await db
      .select()
      .from(communityCounters)
      .where(
        and(eq(communityCounters.editionId, editionId), eq(communityCounters.entryId, entryId)),
      );
    return rows.map(({ seen, listened, shared, gameRight, gameWrong }) => ({
      seen,
      listened,
      shared,
      gameRight,
      gameWrong,
    }));
  }

  const NONE = { seen: 0, listened: 0, shared: 0, gameRight: 0, gameWrong: 0 };

  it('adds an event of the five alone to the Entry’s totals, and leaves its marks', async () => {
    const { request, database } = testApp();
    const word = newEntryId();

    for (const uses of [
      { seen: 3, listened: 1 },
      { seen: 2, shared: 1, gameRight: 4, gameWrong: 1 },
    ]) {
      const response = await request(
        '/v1/counters/events',
        post({ editionId: 'uk', events: [{ entryId: word, ...uses }] }),
      );
      expect(response.status).toBe(202);
    }

    await expect(usesOf(database, word)).resolves.toEqual([
      { seen: 5, listened: 1, shared: 1, gameRight: 4, gameWrong: 1 },
    ]);
    await expect(countsOf(database, word)).resolves.toEqual([{ known: 0, unknown: 0, saved: 0 }]);
  });

  it('reads an event without them as before, counting no use', async () => {
    const { request, database } = testApp();
    const word = newEntryId();

    const response = await request(
      '/v1/counters/events',
      post({ editionId: 'uk', events: [{ entryId: word, known: 1, unknown: 0, saved: 1 }] }),
    );

    expect(response.status).toBe(202);
    await expect(countsOf(database, word)).resolves.toEqual([{ known: 1, unknown: 0, saved: 1 }]);
    await expect(usesOf(database, word)).resolves.toEqual([NONE]);
  });

  it('adds a mark and its uses of one event together', async () => {
    const { client, database } = testApp();
    const word = newEntryId();

    await client.counters.send({
      editionId: 'uk',
      events: [{ entryId: word, unknown: 1, seen: 1, gameWrong: 1 }],
    });

    await expect(countsOf(database, word)).resolves.toEqual([{ known: 0, unknown: 1, saved: 0 }]);
    await expect(usesOf(database, word)).resolves.toEqual([{ ...NONE, seen: 1, gameWrong: 1 }]);
  });

  it.each([
    ['a count below zero', { seen: -1 }],
    ['a count that is no whole number', { listened: 1.5 }],
    ['a count over 1000', { shared: 1001 }],
    ['a count as text', { gameRight: '2' }],
    ['all five at zero', { ...NONE }],
    ['a reader id', { seen: 1, readerId: 'reader-1' }],
  ])('refuses a request with %s as 400 and counts nothing of it', async (_, uses) => {
    const { request, database } = testApp();
    const word = newEntryId();
    const other = newEntryId();

    const response = await request(
      '/v1/counters/events',
      post({
        editionId: 'uk',
        events: [
          { entryId: word, seen: 1 },
          { entryId: other, ...uses },
        ],
      }),
    );

    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toMatchObject({ code: 'BAD_REQUEST' });
    await expect(usesOf(database, word)).resolves.toEqual([]);
  });

  it('keeps one row of totals per Entry, which names no reader', async () => {
    const { request, database, ip } = testApp();
    const word = newEntryId();

    for (const from of ['203.0.113.7', '203.0.113.8']) {
      await request(
        '/v1/counters/events',
        post(
          { editionId: 'uk', events: [{ entryId: word, seen: 1, gameRight: 1 }] },
          { authorization: 'Bearer a-session-token', 'x-forwarded-for': from },
        ),
      );
    }

    const rows = await database.db
      .select()
      .from(communityCounters)
      .where(eq(communityCounters.entryId, word));
    expect(rows).toEqual([
      {
        editionId: 'uk',
        entryId: word,
        known: 0,
        unknown: 0,
        saved: 0,
        ...NONE,
        seen: 2,
        gameRight: 2,
      },
    ]);
    const kept = JSON.stringify(rows);
    expect(kept).not.toContain(ip);
    expect(kept).not.toContain('203.0.113');
    expect(kept).not.toContain('a-session-token');
  });

  it('count against the 500 events of an IP address a day, as the marks do', async () => {
    const { client, request, database } = testApp();
    for (let sent = 0; sent < 5; sent++) {
      await client.counters.send({
        editionId: 'uk',
        events: Array.from({ length: 100 }, () => ({ entryId: newEntryId(), seen: 1 })),
      });
    }
    const word = newEntryId();

    const next = await request(
      '/v1/counters/events',
      post({ editionId: 'uk', events: [{ entryId: word, listened: 1 }] }),
    );

    expect(next.status).toBe(429);
    expect(next.headers.get('retry-after')).not.toBeNull();
    await expect(usesOf(database, word)).resolves.toEqual([]);
  });

  it('count a use above 50 in one event as 50, so an older app’s 1000 is taken', async () => {
    const { client, database } = testApp();
    const word = newEntryId();

    await client.counters.send({
      editionId: 'uk',
      events: [{ entryId: word, seen: 1000, listened: 51, shared: 50, gameRight: 7 }],
    });

    await expect(usesOf(database, word)).resolves.toEqual([
      { ...NONE, seen: 50, listened: 50, shared: 50, gameRight: 7 },
    ]);
  });

  it('stop at the largest count the column holds, and the rest of the batch is counted', async () => {
    const { client, database } = testApp();
    const full = newEntryId();
    const other = newEntryId();
    const nearlyFull = 2147483000;
    await client.counters.send({ editionId: 'uk', events: [{ entryId: full, seen: 1 }] });
    await database.db
      .update(communityCounters)
      .set({ seen: nearlyFull, gameWrong: 2147483647 })
      .where(and(eq(communityCounters.editionId, 'uk'), eq(communityCounters.entryId, full)));

    for (let sent = 0; sent < 20; sent++) {
      await client.counters.send({
        editionId: 'uk',
        events: [
          { entryId: full, seen: 1000, gameWrong: 1 },
          { entryId: other, seen: 1 },
        ],
      });
    }

    await expect(usesOf(database, full)).resolves.toEqual([
      { ...NONE, seen: 2147483647, gameWrong: 2147483647 },
    ]);
    await expect(usesOf(database, other)).resolves.toEqual([{ ...NONE, seen: 20 }]);
  });

  it('count nothing for an Edition with Community Counters switched off', async () => {
    const folder = testEditions(['off'], (config) => ({
      ...config,
      featureSwitches: { ...config.featureSwitches, communityCounters: 'off' },
    }));
    const { client, database } = testApp({ editions: folder.read() });
    const word = newEntryId();

    await expect(
      client.counters.send({ editionId: 'off', events: [{ entryId: word, seen: 1 }] }),
    ).rejects.toMatchObject({ code: 'NOT_FOUND', status: 404 });
    await expect(usesOf(database, word, 'off')).resolves.toEqual([]);
  });

  it('are not answered by the public read of the counters', async () => {
    const { client, request } = testApp();
    const word = newEntryId();
    await client.counters.send({
      editionId: 'uk',
      events: [{ entryId: word, known: 1, seen: 4, listened: 2, shared: 1, gameRight: 1 }],
    });

    const response = await request(`/v1/counters?edition=uk&entries=${word}`);

    await expect(response.json()).resolves.toEqual({
      counters: [{ entryId: word, known: 1, unknown: 0, saved: 0 }],
    });
  });
});

/** What the database keeps of the Edition's Words not found by Search: each day and word, in order. */
async function wordsNotFoundOf({ db }: Database, editionId: string) {
  const rows = await db
    .select()
    .from(searchNotFoundCounters)
    .where(eq(searchNotFoundCounters.editionId, editionId));
  // Sorted here by code point, whatever the database's collation.
  return rows
    .map(({ day, word, count }) => ({ day, word, count }))
    .sort((a, b) => (a.day + a.word < b.day + b.word ? -1 : 1));
}

describe('counters.searchNotFound', () => {
  it('adds one to the lower-cased word of the Edition on the Kyiv day it arrives, and answers 202 with no body', async () => {
    const { request, client, database } = testApp({
      editions: testEditions(['na', 'nb']).read(),
    });

    vi.setSystemTime(new Date('2026-11-16T21:59:59Z'));
    const response = await request(
      '/v1/counters/search-not-found',
      post({ editionId: 'na', query: 'Жмут' }),
    );
    await client.counters.searchNotFound({ editionId: 'na', query: 'жмут' });
    vi.setSystemTime(new Date('2026-11-16T22:00:00Z'));
    await client.counters.searchNotFound({ editionId: 'na', query: 'ЖМУТ' });
    await client.counters.searchNotFound({ editionId: 'nb', query: 'жмут' });

    expect(response.status).toBe(202);
    await expect(response.text()).resolves.toBe('');
    await expect(wordsNotFoundOf(database, 'na')).resolves.toEqual([
      { day: '2026-11-16', word: 'жмут', count: 2 },
      { day: '2026-11-17', word: 'жмут', count: 1 },
    ]);
    await expect(wordsNotFoundOf(database, 'nb')).resolves.toEqual([
      { day: '2026-11-17', word: 'жмут', count: 1 },
    ]);
  });

  it("takes an apostrophe and a hyphen inside the word, each apostrophe kept as the Edition's first", async () => {
    const { client, database } = testApp({ editions: testEditions(['npunct']).read() });
    vi.setSystemTime(new Date('2026-11-17T12:00:00Z'));

    for (const query of ["пір'я", 'пір’я', 'пірʼя', 'будь-що', 'ґ', 'а'.repeat(30)])
      await client.counters.searchNotFound({ editionId: 'npunct', query });

    await expect(wordsNotFoundOf(database, 'npunct')).resolves.toEqual([
      { day: '2026-11-17', word: 'а'.repeat(30), count: 1 },
      { day: '2026-11-17', word: 'будь-що', count: 1 },
      { day: '2026-11-17', word: 'пірʼя', count: 3 },
      { day: '2026-11-17', word: 'ґ', count: 1 },
    ]);
  });

  it('refuses as BAD_REQUEST anything but one word of the Edition’s letters of 1 to 30 characters, and counts nothing', async () => {
    const { client, clientFrom, database } = testApp({
      editions: testEditions(['nbad']).read(),
    });
    const refused = [
      '',
      'два слова',
      ' жмут',
      'жмут1',
      '42',
      'жмут!',
      'жмут.',
      '-жмут',
      'жмут-',
      "'жмут",
      'жм--ут',
      'shmut',
      'жмyт',
      'ё',
      'а'.repeat(31),
      'жму́т',
    ];

    for (const query of refused)
      await expect(
        client.counters.searchNotFound({ editionId: 'nbad', query }),
      ).rejects.toMatchObject({ code: 'BAD_REQUEST', status: 400 });

    await expect(wordsNotFoundOf(database, 'nbad')).resolves.toEqual([]);
    // A refused query takes nothing of the day's limit of its IP address.
    const ip = newIp();
    for (const query of refused)
      await clientFrom(ip)
        .counters.searchNotFound({ editionId: 'nbad', query })
        .catch(() => undefined);
    for (let sent = 0; sent < 100; sent++)
      await clientFrom(ip).counters.searchNotFound({ editionId: 'nbad', query: 'жмут' });
  });

  it('keeps counts only: no column names a reader, a device or an IP address', async () => {
    const { clientFrom, database } = testApp({ editions: testEditions(['nid']).read() });
    vi.setSystemTime(new Date('2026-11-17T12:00:00Z'));
    await clientFrom('2001:db8:7:6::17').counters.searchNotFound({
      editionId: 'nid',
      query: 'жмут',
    });

    const rows = await database.db
      .select()
      .from(searchNotFoundCounters)
      .where(eq(searchNotFoundCounters.editionId, 'nid'));
    expect(rows).toEqual([{ editionId: 'nid', day: '2026-11-17', word: 'жмут', count: 1 }]);
    const keys = (await database.db.select({ key: rateLimits.key }).from(rateLimits)).map(
      (row) => row.key,
    );
    for (const key of keys) expect(key).not.toContain('2001:db8');
  });

  it('refuses a request that names a reader, a Session or a device as BAD_REQUEST', async () => {
    const { request } = testApp();

    for (const extra of [{ installId: 'i1' }, { deviceId: 'd1' }, { session: 's1' }]) {
      const response = await request(
        '/v1/counters/search-not-found',
        post({ editionId: 'uk', query: 'жмут', ...extra }),
      );
      expect(response.status).toBe(400);
    }
  });

  it('answers NOT_FOUND for an Edition it does not serve', async () => {
    const { client } = testApp();

    await expect(
      client.counters.searchNotFound({ editionId: 'xx', query: 'жмут' }),
    ).rejects.toMatchObject({ code: 'NOT_FOUND', status: 404 });
  });

  it('are at most 100 a day from one IP address: the 101st is TOO_MANY_REQUESTS with Retry-After, and counts nothing', async () => {
    const { request, client, clientFrom, database } = testApp({
      editions: testEditions(['nlimit']).read(),
    });
    vi.setSystemTime(new Date('2026-11-17T00:00:00Z'));
    const query = { editionId: 'nlimit', query: 'жмут' } as const;
    for (let sent = 0; sent < 100; sent++) await client.counters.searchNotFound(query);
    passTime(DAY / 2);

    const next = await request('/v1/counters/search-not-found', post(query));

    expect(next.status).toBe(429);
    await expect(next.json()).resolves.toMatchObject({ code: 'TOO_MANY_REQUESTS' });
    expect(next.headers.get('retry-after')).toBe(String(DAY / 2 / 1000));
    await expect(wordsNotFoundOf(database, 'nlimit')).resolves.toEqual([
      { day: '2026-11-17', word: 'жмут', count: 100 },
    ]);
    await expect(clientFrom(newIp()).counters.searchNotFound(query)).resolves.toBeUndefined();
    passTime(DAY / 2);
    await expect(client.counters.searchNotFound(query)).resolves.toBeUndefined();
  });
});
