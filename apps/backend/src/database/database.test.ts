import { sql } from 'drizzle-orm';
import { describe, expect, it, onTestFinished } from 'vitest';

import { silentLogger, testDatabaseUrl } from '../test-support';
import { createDatabase, type TransactionLimits } from './database';

/** Postgres's codes of a statement a limit ended. */
const LOCK_NOT_AVAILABLE = '55P03';
const QUERY_CANCELED = '57014';

const LONG = 60_000;

function open(limits?: TransactionLimits) {
  const database = createDatabase(
    testDatabaseUrl(),
    silentLogger,
    limits === undefined ? {} : { limits },
  );
  onTestFinished(() => database.close());
  return database.db;
}

/** The limits the connection has now, as Postgres shows them. */
const LIMITS_NOW = sql`select current_setting('lock_timeout') as lock,
  current_setting('statement_timeout') as statement,
  current_setting('idle_in_transaction_session_timeout') as idle`;

const NONE = { lock: '0', statement: '0', idle: '0' };

describe('a database with limits', () => {
  it('sets them for each transaction alone, so the connection goes back without them', async () => {
    const db = open({ lockMs: 1000, statementMs: 2000, idleMs: 3000 });

    const within = await db.transaction((tx) => tx.execute(LIMITS_NOW));
    const after = await db.execute(LIMITS_NOW);

    expect(within.rows).toEqual([{ lock: '1s', statement: '2s', idle: '3s' }]);
    expect(after.rows).toEqual([NONE]);
  });

  it('keeps the configuration of a transaction', async () => {
    const db = open({ lockMs: 1000, statementMs: 2000, idleMs: 3000 });

    const { rows } = await db.transaction(
      (tx) => tx.execute(sql`select current_setting('transaction_isolation') as isolation`),
      { isolationLevel: 'repeatable read', accessMode: 'read only' },
    );

    expect(rows).toEqual([{ isolation: 'repeatable read' }]);
  });

  it('ends a transaction that waits for a lock, runs or stays idle too long', async () => {
    const holder = open();
    const locked = open({ lockMs: 50, statementMs: LONG, idleMs: LONG });
    const slow = open({ lockMs: LONG, statementMs: 50, idleMs: LONG });
    const idle = open({ lockMs: LONG, statementMs: LONG, idleMs: 50 });
    const lock = sql`select pg_advisory_xact_lock(hashtext('database.test'))`;

    await holder.transaction(async (tx) => {
      await tx.execute(lock);
      await expect(locked.transaction((waiting) => waiting.execute(lock))).rejects.toMatchObject({
        cause: { code: LOCK_NOT_AVAILABLE },
      });
    });
    await expect(
      slow.transaction((tx) => tx.execute(sql`select pg_sleep(10)`)),
    ).rejects.toMatchObject({ cause: { code: QUERY_CANCELED } });
    await expect(
      idle.transaction(async (tx) => {
        await new Promise((resolve) => setTimeout(resolve, 500));
        await tx.execute(sql`select 1`);
      }),
    ).rejects.toThrow();
    // The pool gives a working connection after each.
    await expect(idle.execute(LIMITS_NOW)).resolves.toMatchObject({ rows: [NONE] });
  });
});

describe('a query of a database with limits that gets no answer', () => {
  it('fails, outside a transaction too', { timeout: 15_000 }, async () => {
    const db = open({ lockMs: LONG, statementMs: 50, idleMs: LONG });

    await expect(db.execute(sql`select pg_sleep(9)`)).rejects.toMatchObject({
      cause: { message: 'Query read timeout' },
    });
  });
});

describe('a database without limits, as a migration opens it', () => {
  it('cuts no transaction off', async () => {
    const { rows } = await open().transaction((tx) => tx.execute(LIMITS_NOW));

    expect(rows).toEqual([NONE]);
  });
});
