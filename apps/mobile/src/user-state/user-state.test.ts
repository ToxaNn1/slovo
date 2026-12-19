import { openTrackedUserState, type Clock, type UserStatePort } from '@slovo/core';
import { UserStateTooNewError } from '@slovo/core/testing';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Worker } from 'node:worker_threads';

import { afterAll, describe, expect, it } from 'vitest';

import { nodeDriver, type NodeDriver } from './node-sqlite-driver';
import { openSqliteUserState } from './user-state-sqlite';

/** A place the user state lives, which can be opened again and again. */
interface Store {
  open(): Promise<UserStatePort>;
}

const adapters: [string, () => Store][] = [
  [
    'in SQLite',
    () => {
      const file = join(mkdtempSync(join(tmpdir(), 'slovo-user-state-')), 'user-state.db');
      return {
        open: () => {
          const db = nodeDriver(file);
          databases.push(db);
          return openSqliteUserState(db);
        },
      };
    },
  ],
];

const databases: NodeDriver[] = [];
afterAll(() => {
  for (const db of databases) db.close();
});

const clock: Clock = { now: () => new Date('2026-10-14T06:00:00Z'), timeZone: () => 'Europe/Kyiv' };

// The user-state contract (spec #51, seam 2): every adapter passes this suite.
describe.each(adapters)('the user state %s', (_, createStore) => {
  it('has no record under a key never written', async () => {
    const port = await createStore().open();

    expect(await port.get('missing')).toBeUndefined();
  });

  it('reads back what was written, replaces it and deletes it', async () => {
    const port = await createStore().open();

    await port.write(
      new Map([
        ['a', 'one'],
        ['b', 'two'],
      ]),
    );
    expect([await port.get('a'), await port.get('b')]).toEqual(['one', 'two']);

    await port.write(
      new Map([
        ['a', 'uno'],
        ['b', undefined],
      ]),
    );
    expect([await port.get('a'), await port.get('b')]).toEqual(['uno', undefined]);
  });

  it('keeps the records when it is opened again', async () => {
    const store = createStore();
    await (await store.open()).write(new Map([['kept', 'yes']]));

    expect(await (await store.open()).get('kept')).toBe('yes');
  });

  it('lists every record under a prefix, and only those', async () => {
    const port = await createStore().open();
    await port.write(
      new Map([
        ['favorites.w_1', 'one'],
        ['favorites.w_2', 'two'],
        ['favorites', 'no dot'],
        ['Favorites.w_3', 'other case'],
        ['old.favorites.w_4', 'prefix inside'],
        ['history', 'other kind'],
      ]),
    );

    expect(await port.list('favorites.')).toEqual(
      new Map([
        ['favorites.w_1', 'one'],
        ['favorites.w_2', 'two'],
      ]),
    );
    expect(await port.list('collections.')).toEqual(new Map());
  });

  it('lists what is kept now: a deleted record is gone, a replaced one has its new value', async () => {
    const port = await createStore().open();
    await port.write(
      new Map([
        ['favorites.w_1', 'one'],
        ['favorites.w_2', 'two'],
      ]),
    );
    await port.write(
      new Map([
        ['favorites.w_1', undefined],
        ['favorites.w_2', 'zwei'],
      ]),
    );

    expect(await port.list('favorites.')).toEqual(new Map([['favorites.w_2', 'zwei']]));
  });

  it('reads no character of a prefix as a wildcard', async () => {
    const port = await createStore().open();
    await port.write(
      new Map([
        ['a%b.1', 'percent'],
        ['axb.1', 'x'],
        ['a_b.1', 'underscore'],
        ['ayb.1', 'y'],
      ]),
    );

    expect(await port.list('a%b.')).toEqual(new Map([['a%b.1', 'percent']]));
    expect(await port.list('a_b.')).toEqual(new Map([['a_b.1', 'underscore']]));
  });

  it('lists every record under an empty prefix', async () => {
    const port = await createStore().open();
    const records = new Map([
      ['a', 'one'],
      ['favorites.w_1', 'two'],
      ['\u{10ffff}', 'last'],
    ]);
    await port.write(records);

    expect(await port.list('')).toEqual(records);
  });

  it('lists a record under a prefix whatever character follows the prefix', async () => {
    const port = await createStore().open();
    const under = new Map([
      ['p.', 'the prefix itself'],
      ['p.a', 'a letter'],
      ['p.~', 'the last of ASCII'],
      ['p.я', 'Cyrillic'],
      ['p.\u{ffff}z', 'the last of the basic plane'],
      ['p.\u{1f600}', 'beyond the basic plane'],
      ['p.\u{10ffff}', 'the last character there is'],
      ['p.\u{10ffff}\u{10ffff}z', 'and more after it'],
    ]);
    await port.write(
      new Map([
        ...under,
        ['p', 'shorter'],
        ['p-', 'the character before the dot'],
        ['p/', 'the character after the dot'],
        ['p/a', 'under the character after the dot'],
        ['q.a', 'another prefix'],
      ]),
    );

    expect(await port.list('p.')).toEqual(under);
  });

  it.each([
    ['the last character there is', 'p\u{10ffff}', 'q'],
    ['the last character there is, twice', 'p\u{10ffff}\u{10ffff}', 'q'],
    ['the last character before the surrogates', 'p\u{d7ff}', 'p\u{e000}'],
    ['the last character of the basic plane', 'p\u{ffff}', 'p\u{10000}'],
    ['a character beyond the basic plane', 'p\u{1f600}', 'p\u{1f601}'],
  ])('lists under a prefix that ends in %s', async (_, prefix, next) => {
    const port = await createStore().open();
    const under = new Map([
      [prefix, 'the prefix itself'],
      [`${prefix}a`, 'a letter'],
      [`${prefix}\u{10ffff}`, 'the last character there is'],
    ]);
    await port.write(
      new Map([...under, ['p', 'shorter'], [next, 'the next prefix'], [`${next}a`, 'under it']]),
    );

    expect(await port.list(prefix)).toEqual(under);
  });

  it('lists under a prefix of nothing but the last character there is', async () => {
    const port = await createStore().open();
    const under = new Map([
      ['\u{10ffff}', 'the prefix itself'],
      ['\u{10ffff}a', 'a letter'],
    ]);
    await port.write(new Map([...under, ['z', 'before it']]));

    expect(await port.list('\u{10ffff}')).toEqual(under);
  });

  it('applies writes made at the same time in the order they were made', async () => {
    const port = await createStore().open();

    await Promise.all(['1', '2', '3'].map((value) => port.write(new Map([['n', value]]))));

    expect(await port.get('n')).toBe('3');
  });

  it('shows a read made while a write is applied all of the write or none of it', async () => {
    const port = await createStore().open();
    const before = new Map([
      ['pair.a', 'old'],
      ['pair.b', 'old'],
    ]);
    const after = new Map([
      ['pair.a', 'new'],
      ['pair.b', 'new'],
    ]);
    await port.write(before);

    const written = port.write(after);
    const reads: Promise<ReadonlyMap<string, string>>[] = [];
    // A read at each turn of the write, from before its first change to after its last.
    for (let turn = 0; turn < 8; turn++) {
      reads.push(port.list('pair.'));
      await Promise.resolve();
    }
    await written;

    const whole = [Object.fromEntries(before), Object.fromEntries(after)];
    for (const read of await Promise.all(reads))
      expect(whole).toContainEqual(Object.fromEntries(read));
    expect(await port.list('pair.')).toEqual(after);
  });

  it('keeps the 0.4 records, whole lists included, and finds each kind by its prefix', async () => {
    const store = createStore();
    await (
      await store.open()
    ).write(
      new Map([
        ['activeDays.2026-10-13', 'true'],
        ['activeDays.2026-10-14', 'true'],
        ['notifications.times', '["09:00","13:00","19:00"]'],
        ['notifications.sound', 'false'],
        ['onboarding.finished', '"2026-10-14T06:30:00.000Z"'],
      ]),
    );

    const port = await store.open();
    expect(await port.get('notifications.times')).toBe('["09:00","13:00","19:00"]');
    expect(await port.get('notifications.sound')).toBe('false');
    expect(await port.get('onboarding.finished')).toBe('"2026-10-14T06:30:00.000Z"');
    expect([...(await port.list('activeDays.')).keys()].sort()).toEqual([
      'activeDays.2026-10-13',
      'activeDays.2026-10-14',
    ]);
    // A prefix that several kinds share still finds them all; the plan's prefix finds neither.
    expect(await port.list('notifications.')).toHaveProperty('size', 2);
    expect(await port.list('notifications.plan.')).toEqual(new Map());
    expect(await port.list('onboarding.')).toHaveProperty('size', 1);
  });

  it('keeps a Best result when it is opened again', async () => {
    const store = createStore();
    await (await store.open()).write(new Map([['game.best.guess-word', '13']]));

    expect(await (await store.open()).get('game.best.guess-word')).toBe('13');
  });

  it('stores an empty list of notification times as a record, so it never reads as absent', async () => {
    const store = createStore();
    await (await store.open()).write(new Map([['notifications.times', '[]']]));

    expect(await (await store.open()).get('notifications.times')).toBe('[]');
  });

  it('refuses a schema newer than the Core knows, and leaves it untouched', async () => {
    const store = createStore();
    await (
      await store.open()
    ).write(
      new Map([
        ['schema.version', '99'],
        ['kept', 'yes'],
      ]),
    );

    await expect(openTrackedUserState({ port: await store.open(), clock })).rejects.toThrow(
      UserStateTooNewError,
    );
    const port = await store.open();
    expect(await port.get('schema.version')).toBe('99');
    expect(await port.get('kept')).toBe('yes');
  });

  it('brings a 0.7 user state forward once: each Seen record holds the id of the current Cycle', async () => {
    const store = createStore();
    await (
      await store.open()
    ).write(
      new Map([
        ['schema.version', '3'],
        ['feed.cycle', '{"id":4,"seed":7}'],
        ['feed.seen.w_1', 'true'],
        ['feed.seen.c_1', 'true'],
      ]),
    );

    await openTrackedUserState({ port: await store.open(), clock });
    await openTrackedUserState({ port: await store.open(), clock });

    const port = await store.open();
    expect(await port.list('feed.seen.')).toEqual(
      new Map([
        ['feed.seen.w_1', '4'],
        ['feed.seen.c_1', '4'],
      ]),
    );
    expect(await port.get('schema.version')).toBe('10');
  });

  it("opens a new store at the Core's current schema", async () => {
    const store = createStore();
    const state = await openTrackedUserState({ port: await store.open(), clock });
    await state.write(new Map([['kept', 'yes']]));

    const port = await store.open();
    await openTrackedUserState({ port, clock });
    expect(await port.get('kept')).toBe('yes');
  });
});

describe('the user state in SQLite', () => {
  // The Core lists by prefix at dozens of places, most of them on every
  // launch: each must read its own records, not the whole table.
  it('reads a prefix as one range of the primary key, never the whole table', async () => {
    const db = nodeDriver(join(mkdtempSync(join(tmpdir(), 'slovo-user-state-')), 'user-state.db'));
    databases.push(db);
    const queries: { sql: string; params: string[] }[] = [];
    const port = await openSqliteUserState({
      ...db,
      getAllAsync: (sql, params) => {
        queries.push({ sql, params });
        return db.getAllAsync(sql, params);
      },
    });

    await port.list('favorites.');

    expect(queries).toHaveLength(1);
    for (const { sql, params } of queries) {
      const plan = await db.getAllAsync<{ detail: string }>(`EXPLAIN QUERY PLAN ${sql}`, params);
      expect(plan.map(({ detail }) => detail)).toEqual([
        'SEARCH records USING PRIMARY KEY (key>? AND key<?)',
      ]);
    }
  });

  // On a first launch the app opens the store, writes the onboarding and reads
  // while other connections hold the lock for a moment (MOBILE-2): each waits.
  it('waits while another connection holds the write lock, rather than failing', async () => {
    const file = join(mkdtempSync(join(tmpdir(), 'slovo-user-state-')), 'user-state.db');
    const other = lockFor(file, 300);
    await other.locked;
    const db = nodeDriver(file);
    databases.push(db);

    const port = await openSqliteUserState(db);
    await port.write(new Map([['a', 'one']]));

    await other.released;
    expect([await port.get('a'), await port.get('other')]).toEqual(['one', 'yes']);
  });

  it('waits to write while another connection writes, rather than failing', async () => {
    const file = join(mkdtempSync(join(tmpdir(), 'slovo-user-state-')), 'user-state.db');
    const db = nodeDriver(file);
    databases.push(db);
    const port = await openSqliteUserState(db);
    const other = lockFor(file, 300);
    await other.locked;

    await port.write(new Map([['a', 'one']]));

    await other.released;
    expect([await port.get('a'), await port.get('other')]).toEqual(['one', 'yes']);
  });
});

/**
 * Another connection, on a thread of its own, that takes the write lock of
 * the database, writes a record and holds the lock for `ms` before it commits.
 */
function lockFor(file: string, ms: number): { locked: Promise<void>; released: Promise<void> } {
  const worker = new Worker(
    `
    const { parentPort, workerData } = require('node:worker_threads');
    const { DatabaseSync } = require('node:sqlite');
    const db = new DatabaseSync(workerData.file);
    db.exec('PRAGMA journal_mode = WAL');
    db.exec('BEGIN IMMEDIATE');
    db.exec('CREATE TABLE IF NOT EXISTS records (key TEXT PRIMARY KEY, value TEXT NOT NULL) WITHOUT ROWID');
    db.exec("INSERT INTO records (key, value) VALUES ('other', 'yes')");
    parentPort.postMessage('locked');
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, workerData.ms);
    db.exec('COMMIT');
    db.close();
    `,
    { eval: true, workerData: { file, ms } },
  );
  const locked = new Promise<void>((resolve, reject) => {
    worker.once('message', () => {
      resolve();
    });
    worker.once('error', reject);
  });
  const released = new Promise<void>((resolve, reject) => {
    worker.once('exit', () => {
      resolve();
    });
    worker.once('error', reject);
  });
  return { locked, released };
}
