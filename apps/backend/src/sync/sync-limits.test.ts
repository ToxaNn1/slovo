import { randomUUID } from 'node:crypto';

import type { ApiClient } from '@slovo/contracts/api';
import { and, count, eq, max, sql } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';

import type { Database } from '../database/database';
import { accounts, userRecords } from '../database/schema';
import { passTime, testApp } from '../test-support';

const MINUTE = 60 * 1000;

/** An email no other test uses. */
const newEmail = () => `reader-${randomUUID()}@example.com`;

/** The backend, and the way a test signs a device in: a new Session of the email's Account. */
function syncing() {
  const backend = testApp();
  const { client, clientOf, mailer } = backend;
  async function signIn(email = newEmail()) {
    await client.account.requestCode({ email, editionId: 'uk' });
    const { token } = await client.account.verifyCode({ email, code: mailer.codeSentTo(email) });
    return { device: clientOf(token), token };
  }
  return { ...backend, signIn };
}

/** Every record the Account keeps in the Edition, pulled page by page from the start, and the cursor after them. */
async function pullAll(device: ApiClient) {
  const records = [];
  let cursor: number | undefined;
  for (;;) {
    const page = await device.sync.pull({ editionId: 'uk', after: cursor });
    records.push(...page.records);
    cursor = page.cursor;
    if (!page.more) return { records, cursor };
  }
}

const badRequest = { code: 'BAD_REQUEST', status: 400, defined: true };

describe('a record of a push', () => {
  it('with a key of more than 200 characters is BAD_REQUEST, and nothing of the push is kept', async () => {
    const { signIn } = syncing();
    const { device } = await signIn();
    const now = Date.now();
    // A character is a code point, so an emoji counts once.
    const fits = [
      { key: 'k'.repeat(200), value: true, changedAt: now },
      { key: '😀'.repeat(200), value: true, changedAt: now },
    ];

    await expect(
      device.sync.push({
        editionId: 'uk',
        changes: [...fits, { key: 'k'.repeat(201), value: true, changedAt: now }],
      }),
    ).rejects.toMatchObject(badRequest);
    await expect(pullAll(device)).resolves.toMatchObject({ records: [] });
    await expect(device.sync.push({ editionId: 'uk', changes: fits })).resolves.toEqual({});
  });

  it('with a value of more than 8 KB of JSON is BAD_REQUEST, and nothing of the push is kept', async () => {
    const { signIn } = syncing();
    const { device } = await signIn();
    const now = Date.now();
    // 8 KB is 8192 bytes of the value's JSON in UTF-8, its quotes included:
    // a Cyrillic letter takes two. The first characters of two, three and four
    // bytes each end a value that fills the 8 KB or goes one byte over.
    const firstOfTheirLength = ['\u0080', '\u0800', '\u{10000}'];
    const endingIn = (character: string, bytes: number) =>
      'a'.repeat(bytes - 2 - new TextEncoder().encode(character).length) + character;
    const fits = [
      { key: 'notes.latin', value: 'a'.repeat(8190), changedAt: now },
      { key: 'notes.cyrillic', value: 'ж'.repeat(4095), changedAt: now },
      ...firstOfTheirLength.map((character, index) => ({
        key: `notes.ending-${String(index)}`,
        value: endingIn(character, 8192),
        changedAt: now,
      })),
    ];
    const overs = [
      'a'.repeat(8191),
      'ж'.repeat(4096),
      { text: 'a'.repeat(8190) },
      ...firstOfTheirLength.map((character) => endingIn(character, 8193)),
    ];

    for (const over of overs) {
      await expect(
        device.sync.push({
          editionId: 'uk',
          changes: [...fits, { key: 'notes.over', value: over, changedAt: now }],
        }),
      ).rejects.toMatchObject(badRequest);
    }
    await expect(pullAll(device)).resolves.toMatchObject({ records: [] });
    await expect(device.sync.push({ editionId: 'uk', changes: fits })).resolves.toEqual({});
  });
});

/** The value of a record as the client types it. */
type RecordValue = Parameters<ApiClient['sync']['push']>[0]['changes'][number]['value'];

/** A JSON value of arrays nested `depth` levels deep, as JSON.parse reads it. */
const nested = (depth: number) => JSON.parse('['.repeat(depth) + ']'.repeat(depth)) as RecordValue;

// Bug hunt 25.12, finding 4: Postgres keeps neither in jsonb or text.
describe('a record of a push with a lone surrogate or U+0000', () => {
  it('is BAD_REQUEST, not a failure, and nothing of the push is kept', async () => {
    const { signIn } = syncing();
    const { device } = await signIn();
    const now = Date.now();
    const unkept = [
      { key: 'collection', value: { name: 'Мої \ud83d' } },
      { key: 'note', value: '\udc00 кінець' },
      { key: 'nul', value: 'a\u0000b' },
      { key: 'a\u0000', value: true },
      { key: 'object key', value: { 'a\u0000': 1 } },
    ];

    for (const { key, value } of unkept) {
      await expect(
        device.sync.push({
          editionId: 'uk',
          changes: [
            { key: 'fits', value: '😀 ціле', changedAt: now },
            { key, value, changedAt: now },
          ],
        }),
      ).rejects.toMatchObject(badRequest);
    }
    await expect(pullAll(device)).resolves.toMatchObject({ records: [] });
  });
});

describe('a record of a push with a value nested deeper than 32 levels', () => {
  it('is BAD_REQUEST, and nothing of the push is kept or reported', async () => {
    const { signIn, reports } = syncing();
    const { device } = await signIn();
    const now = Date.now();
    const fits = { key: 'notes.deep', value: nested(32), changedAt: now };

    for (const over of [nested(33), { text: nested(32) }]) {
      await expect(
        device.sync.push({
          editionId: 'uk',
          changes: [fits, { key: 'notes.over', value: over, changedAt: now }],
        }),
      ).rejects.toMatchObject(badRequest);
    }
    expect(reports).toEqual([]);
    await expect(pullAll(device)).resolves.toMatchObject({ records: [] });
    await expect(device.sync.push({ editionId: 'uk', changes: [fits] })).resolves.toEqual({});
  });

  it('is BAD_REQUEST, not a failure, when it is thousands of levels deep, which no client of the API sends', async () => {
    const { signIn, request, reports } = syncing();
    const { token } = await signIn();
    // The app's client can't even write a value this deep; a flood of them comes from a script.
    const body = `{"changes":[{"key":"notes.over","value":${'['.repeat(3000)}${']'.repeat(3000)},"changedAt":0}]}`;

    const response = await request('/v1/editions/uk/records', {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
      body,
    });

    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toMatchObject(badRequest);
    expect(reports).toEqual([]);
  });
});

describe('the largest push', () => {
  it('fits under the limit of a request body', async () => {
    const { signIn } = syncing();
    const { device } = await signIn();
    const now = Date.now();
    // A control character takes six bytes of JSON (`\u0001`), the most a
    // character of a key takes; the value is 8192 bytes of JSON, quotes included.
    const changes = Array.from({ length: 500 }, (_, index) => ({
      key: String(index).padStart(200, '\u0001'),
      value: '\u0001'.repeat(1365),
      changedAt: now,
    }));

    await expect(device.sync.push({ editionId: 'uk', changes })).resolves.toEqual({});
  });
});

/** The most records an Account keeps in an Edition (ADR 0205). */
const RECORDS_PER_EDITION = 120_000;

/** Of the records the email's Account keeps in the Edition: how many, with a value, and the last sequence. */
async function keptOf({ db }: Database, email: string) {
  const [kept] = await db
    .select({
      all: count(),
      records: count(userRecords.value),
      cursor: max(userRecords.sequence),
    })
    .from(userRecords)
    .innerJoin(accounts, eq(accounts.id, userRecords.accountId))
    .where(and(eq(accounts.email, email), eq(userRecords.editionId, 'uk')));
  return { all: kept?.all ?? 0, records: kept?.records ?? 0, cursor: kept?.cursor ?? 0 };
}

// Each test keeps up to 120 000 records, written straight in SQL as that many
// pushes would keep them: 240 pushes a test through the API take too long.
describe('the records of an Account in an Edition', { timeout: 60_000 }, () => {
  /** Pushes `count` changes of the keys `<prefix>.0` to `<prefix>.<count - 1>`, 500 a push. */
  async function push(
    device: ApiClient,
    prefix: string,
    count: number,
    value: RecordValue,
    changedAt: number,
  ) {
    for (let start = 0; start < count; start += 500) {
      const changes = Array.from({ length: Math.min(500, count - start) }, (_, index) => ({
        key: `${prefix}.${String(start + index)}`,
        value,
        changedAt,
      }));
      await device.sync.push({ editionId: 'uk', changes });
    }
  }

  /** Keeps the records `history.0` to `history.<count - 1>` of the email's Account, each `true`. */
  async function keep({ db }: Database, email: string, records: number, changedAt: number) {
    await db.execute(sql`
      insert into ${userRecords} (account_id, edition_id, key, value, changed_at)
      select ${accounts.id}, 'uk', 'history.' || i, 'true'::jsonb, ${new Date(changedAt).toISOString()}::timestamptz
      from ${accounts}, generate_series(0, ${records - 1}) as i
      where ${accounts.email} = ${email}`);
  }

  it('are at most 120 000: a push over is TOO_MANY_RECORDS, and nothing of it is kept', async () => {
    const { signIn, database } = syncing();
    const email = newEmail();
    // Each Session counts its own requests, so the tablet reads what the phone keeps.
    const { device: phone } = await signIn(email);
    const { device: tablet } = await signIn(email);
    const now = Date.now();
    await keep(database, email, RECORDS_PER_EDITION - 1, now - 1);
    const kept = await keptOf(database, email);
    expect(kept.records).toBe(RECORDS_PER_EDITION - 1);

    // The 120 000th and the 120 001st record, with a record kept replaced.
    const overTheLimit = phone.sync.push({
      editionId: 'uk',
      changes: [
        { key: 'history.0', value: false, changedAt: now },
        { key: 'favorites.aa', value: true, changedAt: now },
        { key: 'favorites.bb', value: true, changedAt: now },
      ],
    });

    await expect(overTheLimit).rejects.toMatchObject({
      code: 'TOO_MANY_RECORDS',
      status: 409,
      defined: true,
    });
    await expect(tablet.sync.pull({ editionId: 'uk', after: kept.cursor })).resolves.toEqual({
      records: [],
      cursor: kept.cursor,
      more: false,
    });
    // The 120 000th record alone fits.
    const last = { key: 'favorites.aa', value: true, changedAt: now };
    await expect(phone.sync.push({ editionId: 'uk', changes: [last] })).resolves.toEqual({});
    await expect(tablet.sync.pull({ editionId: 'uk', after: kept.cursor })).resolves.toMatchObject({
      records: [last],
    });
  });

  it('are at most 120 000 when two pushes come at once: one is kept, the other is TOO_MANY_RECORDS', async () => {
    const { signIn, database } = syncing();
    const email = newEmail();
    const { device: phone } = await signIn(email);
    const { device: tablet } = await signIn(email);
    const now = Date.now();
    await keep(database, email, RECORDS_PER_EDITION - 500, now - 1);

    // Each push alone fits, but not both.
    const pushes = await Promise.allSettled(
      [phone, tablet].map((device, index) =>
        device.sync.push({
          editionId: 'uk',
          changes: Array.from({ length: 500 }, (_, n) => ({
            key: `favorites.${String(index)}.${String(n)}`,
            value: true,
            changedAt: now,
          })),
        }),
      ),
    );

    expect(pushes.map(({ status }) => status).sort()).toEqual(['fulfilled', 'rejected']);
    expect(pushes.find((push) => push.status === 'rejected')?.reason).toMatchObject({
      code: 'TOO_MANY_RECORDS',
    });
    expect((await keptOf(database, email)).records).toBe(RECORDS_PER_EDITION);
  });

  it('at the limit still take a push that only replaces records kept', async () => {
    const { signIn, database } = syncing();
    const email = newEmail();
    const { device: phone } = await signIn(email);
    const { device: tablet } = await signIn(email);
    const now = Date.now();
    await keep(database, email, RECORDS_PER_EDITION, now - 2);
    const tooMany = { code: 'TOO_MANY_RECORDS' };
    await expect(
      phone.sync.push({
        editionId: 'uk',
        changes: [{ key: 'favorites.aa', value: true, changedAt: now }],
      }),
    ).rejects.toMatchObject(tooMany);
    const kept = await keptOf(database, email);

    // A value in place of a value, and a change that loses.
    const replaced = [{ key: 'history.0', value: 'again', changedAt: now }];
    await expect(
      phone.sync.push({
        editionId: 'uk',
        changes: [...replaced, { key: 'history.501', value: false, changedAt: now - 3 }],
      }),
    ).resolves.toEqual({});

    await expect(tablet.sync.pull({ editionId: 'uk', after: kept.cursor })).resolves.toMatchObject({
      records: replaced,
      more: false,
    });
  });

  it('do not count a tombstone: a deletion frees the room of its record, also for the push it comes in (ADR 0205)', async () => {
    const { signIn, database } = syncing();
    const email = newEmail();
    const { device: phone } = await signIn(email);
    const { device: tablet } = await signIn(email);
    const now = Date.now();
    await keep(database, email, RECORDS_PER_EDITION, now - 3);
    const seeded = await keptOf(database, email);
    const tooMany = { code: 'TOO_MANY_RECORDS' };
    const added = (key: string) => ({ key, value: true, changedAt: now - 1 });
    const deleted = (key: string, changedAt = now - 1) => ({ key, value: null, changedAt });

    // A deletion that loses, one of a key never kept and one of a tombstone free no room.
    await expect(
      phone.sync.push({
        editionId: 'uk',
        changes: [deleted('history.0', now - 4), deleted('favorites.none'), added('favorites.aa')],
      }),
    ).rejects.toMatchObject(tooMany);
    // The deletions of two records make room for two more in the same push, and no third.
    const fits = [deleted('history.1'), deleted('history.2'), added('xpDay.a'), added('xpDay.b')];
    await expect(
      phone.sync.push({ editionId: 'uk', changes: [...fits, added('xpDay.c')] }),
    ).rejects.toMatchObject(tooMany);
    await expect(phone.sync.push({ editionId: 'uk', changes: fits })).resolves.toEqual({});
    await expect(
      phone.sync.push({ editionId: 'uk', changes: [deleted('history.1'), added('xpDay.c')] }),
    ).rejects.toMatchObject(tooMany);
    // A value in place of a tombstone adds a record.
    await expect(
      phone.sync.push({
        editionId: 'uk',
        changes: [{ ...added('history.1'), changedAt: now }],
      }),
    ).rejects.toMatchObject(tooMany);

    // The tombstones stay for the other devices, beside the 120 000 records.
    expect(await keptOf(database, email)).toMatchObject({
      all: RECORDS_PER_EDITION + 2,
      records: RECORDS_PER_EDITION,
    });
    const { records } = await tablet.sync.pull({ editionId: 'uk', after: seeded.cursor });
    expect(records.filter(({ value }) => value === null).map(({ key }) => key)).toEqual([
      'history.1',
      'history.2',
    ]);
  });

  it('keep the 20 000 latest tombstones: one more takes the oldest off the Account', async () => {
    const { signIn } = syncing();
    const email = newEmail();
    const { device: phone } = await signIn(email);
    const { device: tablet } = await signIn(email);
    const now = Date.now();
    const record = { key: 'favorites.aa', value: true, changedAt: now };
    await phone.sync.push({ editionId: 'uk', changes: [record] });
    await push(phone, 'xp', 20_000, null, now - 1);
    expect((await pullAll(tablet)).records).toHaveLength(20_001);

    await phone.sync.push({
      editionId: 'uk',
      changes: [
        { key: 'xp.late', value: null, changedAt: now - 1 },
        // A tombstone kept and changed again is among the latest.
        { key: 'xp.0', value: null, changedAt: now },
      ],
    });

    const { records } = await pullAll(tablet);
    expect(records).toHaveLength(20_001);
    expect(records[0]).toEqual(record);
    expect(records.slice(1, 3).map(({ key }) => key)).toEqual(['xp.2', 'xp.3']);
    expect(records.slice(-2).map(({ key }) => key)).toEqual(['xp.late', 'xp.0']);
  });
});

// Each test keeps 20 MB, six pushes of 4 MB.
describe('the bytes an Account keeps in Sync', { timeout: 60_000 }, () => {
  const MB = 1024 * 1024;
  /** A string value whose JSON takes `bytes` bytes, its quotes included. */
  const ofBytes = (bytes: number, letter = 'a') => letter.repeat(bytes - 2);
  const tooMany = { code: 'TOO_MANY_RECORDS', status: 409, defined: true };

  /** Keeps `big.0` to `big.2558` of 8 KB and `rest` of 7 KB: 20 MB less 1 KB of values. */
  async function fillToOneKbBelow(device: ApiClient, changedAt: number) {
    for (let start = 0; start < 2559; start += 500) {
      const changes = Array.from({ length: Math.min(500, 2559 - start) }, (_, index) => ({
        key: `big.${String(start + index)}`,
        value: ofBytes(8 * 1024),
        changedAt,
      }));
      await device.sync.push({ editionId: 'uk', changes });
    }
    await device.sync.push({
      editionId: 'uk',
      changes: [{ key: 'rest', value: ofBytes(20 * MB - 1024 - 2559 * 8 * 1024), changedAt }],
    });
  }

  it('are at most 20 MB of values: a 4 KB value at 1 KB below is TOO_MANY_RECORDS; a smaller replacement is kept', async () => {
    const { signIn } = syncing();
    const email = newEmail();
    const { device: phone } = await signIn(email);
    const { device: tablet } = await signIn(email);
    const now = Date.now();
    await fillToOneKbBelow(phone, now - 2);
    const kept = await pullAll(tablet);
    expect(kept.records).toHaveLength(2560);

    const fourKb = { key: 'notes.new', value: ofBytes(4 * 1024, 'n'), changedAt: now };
    await expect(phone.sync.push({ editionId: 'uk', changes: [fourKb] })).rejects.toMatchObject(
      tooMany,
    );
    await expect(tablet.sync.pull({ editionId: 'uk', after: kept.cursor })).resolves.toMatchObject({
      records: [],
    });

    // 8 KB replaced with 4 KB frees 4 KB, which the new value then takes.
    const smaller = { key: 'big.0', value: ofBytes(4 * 1024, 's'), changedAt: now - 1 };
    await expect(phone.sync.push({ editionId: 'uk', changes: [smaller] })).resolves.toEqual({});
    await expect(phone.sync.push({ editionId: 'uk', changes: [fourKb] })).resolves.toEqual({});
    await expect(
      phone.sync.push({
        editionId: 'uk',
        changes: [{ key: 'notes.one-more', value: ofBytes(4 * 1024), changedAt: now }],
      }),
    ).rejects.toMatchObject(tooMany);
    // A replacement that grows counts its growth.
    await expect(
      phone.sync.push({
        editionId: 'uk',
        changes: [{ ...smaller, value: ofBytes(8 * 1024), changedAt: now }],
      }),
    ).rejects.toMatchObject(tooMany);
    await expect(tablet.sync.pull({ editionId: 'uk', after: kept.cursor })).resolves.toMatchObject({
      records: [smaller, fourKb],
    });
  });

  it('stay right after deletions, tombstones and changes that are not later', async () => {
    const { signIn } = syncing();
    const email = newEmail();
    const { device: phone } = await signIn(email);
    const now = Date.now();
    await fillToOneKbBelow(phone, now - 3);
    const fourKb = (key: string, changedAt = now) => ({
      key,
      value: ofBytes(4 * 1024),
      changedAt,
    });

    // A deletion frees its 8 KB, also for the push it comes in.
    await expect(
      phone.sync.push({
        editionId: 'uk',
        changes: [{ key: 'big.0', value: null, changedAt: now - 2 }, fourKb('notes.a')],
      }),
    ).resolves.toEqual({});
    await expect(
      phone.sync.push({ editionId: 'uk', changes: [fourKb('notes.b')] }),
    ).resolves.toEqual({});
    // A change that is not later is ignored and takes no room.
    await expect(
      phone.sync.push({ editionId: 'uk', changes: [fourKb('big.1', now - 4)] }),
    ).resolves.toEqual({});
    await expect(
      phone.sync.push({ editionId: 'uk', changes: [fourKb('notes.c')] }),
    ).rejects.toMatchObject(tooMany);
    // A tombstone changed again takes no room, and a record in its place takes its own.
    await expect(
      phone.sync.push({
        editionId: 'uk',
        changes: [{ key: 'big.0', value: null, changedAt: now - 1 }],
      }),
    ).resolves.toEqual({});
    await expect(
      phone.sync.push({
        editionId: 'uk',
        changes: [{ key: 'big.0', value: ofBytes(1025), changedAt: now }],
      }),
    ).rejects.toMatchObject(tooMany);
    await expect(
      phone.sync.push({
        editionId: 'uk',
        changes: [
          { key: 'big.2', value: null, changedAt: now - 1 },
          { key: 'big.0', value: ofBytes(1025), changedAt: now },
        ],
      }),
    ).resolves.toEqual({});
  });
});

describe('the Sync requests of one Session', () => {
  // A reader on a card every 5 s syncs after each (the Core's SYNC_AFTER_WRITE):
  // 120 syncs of a pull and a push in 10 minutes, which the limit fits twice over.
  it('are at most 600 in 10 minutes, pushes and pulls together: the 601st is TOO_MANY_REQUESTS with Retry-After', async () => {
    const { signIn, request } = syncing();
    const email = newEmail();
    const { device, token } = await signIn(email);
    const now = Date.now();
    for (let sent = 0; sent < 300; sent++) {
      await device.sync.push({
        editionId: 'uk',
        changes: [{ key: `history.${String(sent)}`, value: true, changedAt: now }],
      });
      await device.sync.pull({ editionId: 'uk' });
    }
    passTime(4 * MINUTE);

    const pull = await request('/v1/editions/uk/records', {
      headers: { authorization: `Bearer ${token}` },
    });
    const push = await device.sync
      .push({ editionId: 'uk', changes: [{ key: 'favorites.aa', value: true, changedAt: now }] })
      .catch((error: unknown) => error);

    expect({
      status: pull.status,
      body: (await pull.json()) as unknown,
      retryAfter: pull.headers.get('retry-after'),
    }).toMatchObject({
      status: 429,
      body: { code: 'TOO_MANY_REQUESTS', message: 'Too many requests' },
      // The 10 minutes began with the first request, 4 minutes ago.
      retryAfter: '360',
    });
    expect(push).toMatchObject({
      code: 'TOO_MANY_REQUESTS',
      status: 429,
      defined: true,
    });
    // Another Session of the Account is not held back, and the push was not kept.
    const { device: tablet } = await signIn(email);
    const { records } = await pullAll(tablet);
    expect(records).toHaveLength(300);
    expect(records).not.toContainEqual(expect.objectContaining({ key: 'favorites.aa' }));
  });

  it('go through again when the 10 minutes have passed', async () => {
    const { signIn } = syncing();
    const { device } = await signIn();
    for (let sent = 0; sent < 600; sent++) await device.sync.pull({ editionId: 'uk' });
    passTime(10 * MINUTE - 1000);
    await expect(device.sync.pull({ editionId: 'uk' })).rejects.toMatchObject({
      code: 'TOO_MANY_REQUESTS',
    });

    passTime(1000);

    await expect(
      device.sync.push({
        editionId: 'uk',
        changes: [{ key: 'favorites.aa', value: true, changedAt: Date.now() }],
      }),
    ).resolves.toEqual({});
    await expect(device.sync.pull({ editionId: 'uk' })).resolves.toMatchObject({
      records: [{ key: 'favorites.aa' }],
    });
  });
});
