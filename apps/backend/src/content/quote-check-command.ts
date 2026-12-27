// `pnpm quote-check`: checks the quotes of every record changed since its last
// check on the database DATABASE_URL names, prints the counts and exits. The
// Railway Cron service runs it hourly (docs/deploy.md). A failed run is
// reported to Sentry and to the owner's Telegram chat.
import { systemClock } from '@slovo/server-core';

import { commandFailureOf } from '../alerts/command-failure';
import { QuoteCheckConfigSchema, readConfig } from '../config';
import { createDatabase } from '../database/database';
import { reachDatabase } from '../database/reach-database';
import { createLogger } from '../logger';
import { createQuoteCheck } from './quote-check';
import { networkSourcePages } from './source-pages';

async function main(): Promise<number> {
  const config = readConfig(QuoteCheckConfigSchema, process.env);
  const logger = createLogger();
  const database = createDatabase(config.DATABASE_URL, logger);
  try {
    await reachDatabase(database, logger);
    const counts = await createQuoteCheck({
      database,
      clock: systemClock,
      pages: networkSourcePages(),
    }).run();
    console.log(
      `quote check: ${String(counts.verified)} verified, ${String(counts.failed)} quote not found, ` +
        `${String(counts.unfetched)} left unverified: the page could not be fetched`,
    );
    return 0;
  } catch (error) {
    console.error(`quote check failed: ${error instanceof Error ? error.message : String(error)}`);
    await commandFailureOf(config, logger)('quote-check', error);
    return 1;
  } finally {
    await database.close();
  }
}

process.exitCode = await main();
