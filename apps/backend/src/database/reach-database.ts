import { setTimeout as pause } from 'node:timers/promises';

import type { Logger } from 'pino';

import type { Database } from './database';

/**
 * How many times a Cron asks the database for its first answer, and the pause
 * between asks: one connection lost at the start of a run (27.12: no
 * connection within the pool's 5 s, while the Crons after it had theirs) is
 * no failed run worth a message to the owner.
 */
const ATTEMPTS = 3;
const RETRY_PAUSE_MS = 5_000;

/**
 * Resolves once the database answers, on any of a few attempts, and rejects
 * with the last error when none does. A Cron calls it before its first query;
 * it repeats no work, for none has begun.
 */
export async function reachDatabase(
  database: Pick<Database, 'ping'>,
  logger: Logger,
  wait: (ms: number) => Promise<unknown> = pause,
): Promise<void> {
  for (let attempt = 1; ; attempt += 1) {
    try {
      await database.ping();
      return;
    } catch (error) {
      if (attempt === ATTEMPTS) throw error;
      logger.warn({ err: error, attempt }, 'the database did not answer; asking again');
      await wait(RETRY_PAUSE_MS);
    }
  }
}
