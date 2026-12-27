import { sql } from 'drizzle-orm';
import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import pg from 'pg';
import type { Logger } from 'pino';

import * as schema from './schema';

/** The backend's one Postgres pool. */
export interface Database {
  /** Drizzle over the pool, for the adapters. */
  readonly db: NodePgDatabase<typeof schema>;
  /** Resolves when the database answers a query, and rejects when it doesn't. */
  ping(): Promise<void>;
  /** Waits for the queries in flight and closes every connection. */
  close(): Promise<void>;
}

/**
 * The most connections the process keeps, and so the most queries and
 * transactions it runs at once; more wait for one, up to 5 seconds. The API
 * is one process, and a Cron or a deploy runs another beside it.
 */
const MAX_CONNECTIONS = 10;

/**
 * How much longer than a statement may run the server waits for its answer,
 * in milliseconds: past it the connection is gone without a word.
 */
const ANSWER_GRACE_MS = 5000;

/** How long a transaction may hold its connection for nothing, in milliseconds. */
export interface TransactionLimits {
  /** The longest it waits for one lock another transaction holds. */
  readonly lockMs: number;
  /** The longest one of its statements runs, its waits included. */
  readonly statementMs: number;
  /** The longest it stays open between two statements. */
  readonly idleMs: number;
}

/**
 * The limits of the server's transactions. The longest honest wait is an
 * admin save behind another of the same Edition; the longest statement, the
 * deletion of an Account of 120 000 records, takes seconds.
 */
export const SERVER_TRANSACTION_LIMITS: TransactionLimits = {
  lockMs: 20_000,
  statementMs: 30_000,
  idleMs: 30_000,
};

/**
 * Opens the pool. With `limits`, each transaction starts by setting them for
 * itself alone (`set local`): the connection string is a pooled one, whose
 * PgBouncer refuses them as startup parameters and gives a `set` of the
 * session to whoever comes next. The process itself gives up on any query
 * unanswered past the statement limit, so a connection that died silently
 * holds up no work that waits for its answer. Only the server has limits: a migration, an
 * import and a Cron run as long as they need.
 */
export function createDatabase(
  url: string,
  logger: Logger,
  { limits }: { readonly limits?: TransactionLimits } = {},
): Database {
  const pool = new pg.Pool({
    connectionString: url,
    connectionTimeoutMillis: 5000,
    max: MAX_CONNECTIONS,
    keepAlive: true,
    // Kept by the driver, never sent to the database.
    ...(limits !== undefined && { query_timeout: limits.statementMs + ANSWER_GRACE_MS }),
  });
  // A connection that breaks (the database restarted, or ended a transaction
  // idle too long) fails at most the request that holds it: the pool drops it
  // and opens a new one when a query needs it. Without a listener of its own,
  // one that breaks between two statements of a transaction ends the process.
  pool.on('connect', (client) => {
    client.on('error', (error) => {
      logger.warn({ err: error }, 'a database connection broke');
    });
  });
  // The pool tells of an idle one again, already logged above.
  pool.on('error', () => undefined);
  const db = drizzle({ client: pool, schema });
  if (limits !== undefined) limitTransactions(db, limits);
  return {
    db,
    ping: async () => {
      await pool.query('select 1');
    },
    close: () => pool.end(),
  };
}

/** Makes every transaction of `db` start by setting the limits for itself. */
function limitTransactions(
  db: NodePgDatabase<typeof schema>,
  { lockMs, statementMs, idleMs }: TransactionLimits,
): void {
  // One text of three statements, so it takes one trip to the database.
  const setLimits = sql.raw(
    `set local lock_timeout = ${String(lockMs)}; ` +
      `set local statement_timeout = ${String(statementMs)}; ` +
      `set local idle_in_transaction_session_timeout = ${String(idleMs)}`,
  );
  const transaction = db.transaction.bind(db);
  db.transaction = (work, config) =>
    transaction(async (tx) => {
      await tx.execute(setLimits);
      return work(tx);
    }, config);
}
