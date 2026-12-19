import type { UserStatePort } from '@slovo/core';

/**
 * The slice of an asynchronous SQLite driver the user state needs.
 * expo-sqlite's database matches it as is; other drivers, such as
 * `node:sqlite` in tests, need a thin wrapper.
 */
export interface UserStateDatabase {
  execAsync(sql: string): Promise<void>;
  getFirstAsync<T>(sql: string, params: string[]): Promise<T | null>;
  getAllAsync<T>(sql: string, params: string[]): Promise<T[]>;
  /**
   * Runs `task` in a transaction on a connection of its own, so the reads of
   * this one see none of its changes until it commits.
   */
  withExclusiveTransactionAsync(task: (txn: UserStateTransaction) => Promise<void>): Promise<void>;
}

/** The slice of a transaction's own connection a write needs. */
export interface UserStateTransaction {
  runAsync(sql: string, params: string[]): Promise<unknown>;
}

/**
 * One table of text records by key. The layout never changes: the Core owns
 * the keys and the schema version of what is stored in it.
 */
const LAYOUT = `
CREATE TABLE IF NOT EXISTS records (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
) WITHOUT ROWID;
`;

/**
 * Makes a connection wait up to 5 s for a lock another connection holds, as
 * a write commits, rather than fail at once with "database is locked"
 * (MOBILE-2). SQLite sets no wait by default, and it holds for one connection
 * alone: every connection to the database, each transaction's own included,
 * runs it first.
 */
export const WAIT_WHILE_LOCKED = 'PRAGMA busy_timeout = 5000';

const SQL = {
  get: 'SELECT value FROM records WHERE key = ?',
  // A range of the primary key, not LIKE or instr: LIKE ignores case and reads
  // % and _ as wildcards, and instr reads every record of the table.
  listBetween: 'SELECT key, value FROM records WHERE key >= ? AND key < ?',
  listFrom: 'SELECT key, value FROM records WHERE key >= ?',
  set: 'INSERT INTO records (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value',
  delete: 'DELETE FROM records WHERE key = ?',
};

const LAST_CODE_POINT = 0x10ffff;
// No text holds a surrogate, so the character after U+D7FF is U+E000.
const SURROGATES = { first: 0xd800, after: 0xe000 };

/**
 * The first key after every key that starts with `prefix`, or `undefined`
 * when no key can follow them. SQLite orders the keys by their UTF-8 bytes,
 * which is the order of their code points, so the count is in code points.
 */
function firstKeyAfter(prefix: string): string | undefined {
  const characters = Array.from(prefix);
  for (let last = characters.pop(); last !== undefined; last = characters.pop()) {
    const point = last.codePointAt(0) ?? LAST_CODE_POINT;
    // Nothing follows the last code point: the character before it moves on.
    if (point === LAST_CODE_POINT) continue;
    const next = point + 1 === SURROGATES.first ? SURROGATES.after : point + 1;
    return characters.join('') + String.fromCodePoint(next);
  }
  return undefined;
}

/**
 * The user-state adapter over a writable SQLite database, apart from the
 * Language Pack. Free of Node and Expo APIs, so the app and the tests run the
 * same code.
 */
export async function openSqliteUserState(db: UserStateDatabase): Promise<UserStatePort> {
  await db.execAsync(WAIT_WHILE_LOCKED);
  await db.execAsync(LAYOUT);
  // One transaction at a time: a write waits for the one before it. Each
  // runs on its own connection, so a read made meanwhile sees all of it or none.
  let lastWrite: Promise<unknown> = Promise.resolve();

  return {
    async get(key) {
      const row = await db.getFirstAsync<{ value: string }>(SQL.get, [key]);
      return row?.value;
    },
    async list(prefix) {
      const after = firstKeyAfter(prefix);
      const rows = await (after === undefined
        ? db.getAllAsync<{ key: string; value: string }>(SQL.listFrom, [prefix])
        : db.getAllAsync<{ key: string; value: string }>(SQL.listBetween, [prefix, after]));
      return new Map(rows.map(({ key, value }) => [key, value]));
    },
    write(changes) {
      const write = lastWrite.then(() =>
        db.withExclusiveTransactionAsync(async (txn) => {
          // Before the first write: the transaction has taken no lock yet.
          await txn.runAsync(WAIT_WHILE_LOCKED, []);
          for (const [key, value] of changes) {
            await (value === undefined
              ? txn.runAsync(SQL.delete, [key])
              : txn.runAsync(SQL.set, [key, value]));
          }
        }),
      );
      lastWrite = write.catch(() => undefined);
      return write;
    },
  };
}
