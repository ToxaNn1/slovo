// `pnpm cron`: one run of the Cron service, hourly at :00 on Railway
// (.railway/railway.ts): the alert checks (the Services' limits included), the
// daily digest after 09:00 Kyiv, then the messages to the owner's Telegram
// chat, one of them a Kyiv day when a check throws and one when the whole run
// fails; then the cleanup of expired Sign-in codes and their emails, and the
// studio's cleanup of its невдалі videos in R2. A run then exits.
import { fileURLToPath } from 'node:url';

import {
  createMonitor,
  createServiceUsage,
  runTold,
  systemClock,
  thresholdsOf,
  type Growth,
  type HealthProbe,
  type OpenBatches,
} from '@slovo/server-core';
import { count, gte, sql } from 'drizzle-orm';

import { cleanUpSignInCodes } from '../account/authenticator';
import { createPostHogClient, unavailablePostHog } from '../analytics/posthog-client';
import { CronConfigSchema, readConfig } from '../config';
import { createContentQueue } from '../content/content-queue';
import { createDatabase, type Database } from '../database/database';
import { reachDatabase } from '../database/reach-database';
import { accounts } from '../database/schema';
import { readEditions } from '../edition/edition-folders';
import { createLogger } from '../logger';
import { r2MediaStore } from '../media/media-store';
import { createCiRunStore } from '../quality/ci-run-store';
import { sentryOf } from '../quality/sentry-api';
import { createServiceStore } from '../services/service-store';
import { usagePortsOf } from '../services/usage-ports';
import { cleanUpStudioVideos } from '../studio/library/cleanup';
import { createAlertStore, createAlertThresholdStore } from './alert-store';
import { commandFailureOf } from './command-failure';
import { ownerChatOf } from './owner-chat';

/** How long the health check may take before the backend counts as down. */
const HEALTH_TIMEOUT_MS = 10_000;

/**
 * How many times the health check asks before the backend counts as down, and
 * the pause between asks: a few seconds of bad network from the Cron container
 * (15.12: the probe's request reached the proxy only after its 10 s timeout)
 * is no outage worth a message to the owner.
 */
const HEALTH_ATTEMPTS = 3;
const HEALTH_RETRY_PAUSE_MS = 5_000;

const pause = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/**
 * Whether the health URL answers 2xx on any of a few attempts; with no URL,
 * the backend counts as up.
 */
export function createHealthProbe(
  url: string | undefined,
  fetchWith: (input: string, init: RequestInit) => Promise<Response> = fetch,
  wait: (ms: number) => Promise<void> = pause,
): HealthProbe {
  async function answers(target: string): Promise<boolean> {
    try {
      const response = await fetchWith(target, {
        signal: AbortSignal.timeout(HEALTH_TIMEOUT_MS),
      });
      return response.ok;
    } catch {
      return false;
    }
  }
  return {
    async up() {
      if (url === undefined) return true;
      for (let attempt = 1; attempt <= HEALTH_ATTEMPTS; attempt += 1) {
        if (await answers(url)) return true;
        if (attempt < HEALTH_ATTEMPTS) await wait(HEALTH_RETRY_PAUSE_MS);
      }
      return false;
    },
  };
}

/** The open batches of the Content queue, each with the records it added and changed. */
export function openBatchesOf(
  queue: Pick<ReturnType<typeof createContentQueue>, 'batches'>,
): OpenBatches {
  return {
    async open() {
      const batches = await queue.batches();
      return batches.map(({ id, editionId, added, changed }) => ({
        id,
        editionId,
        records: added + changed,
      }));
    },
  };
}

/** How the database grows: the Accounts made and its size. */
export function growthOf({ db }: Database): Growth {
  return {
    async newAccounts(since) {
      const [made] = await db
        .select({ accounts: count() })
        .from(accounts)
        .where(gte(accounts.createdAt, since));
      return made?.accounts ?? 0;
    },
    async databaseBytes() {
      const [size] = await db
        .execute<{ bytes: string }>(sql`select pg_database_size(current_database()) as bytes`)
        .then(({ rows }) => rows);
      return Number(size?.bytes ?? 0);
    },
  };
}

async function main(): Promise<number> {
  const config = readConfig(CronConfigSchema, process.env);
  const logger = createLogger();
  const database = createDatabase(config.DATABASE_URL, logger);
  const clock = systemClock;
  const tellFailed = commandFailureOf(config, logger);
  /** Whether `runTold` told the owner of the failure already, once a Kyiv day. */
  let ownerTold = false;
  try {
    await reachDatabase(database, logger);
    const thresholds = createAlertThresholdStore(database);
    const chat = ownerChatOf(config, logger);
    const logFailure = (message: string, error: unknown) => {
      logger.error({ err: error }, message);
    };
    const store = createAlertStore(database);
    const monitor = createMonitor({
      settings: { thresholds: () => thresholdsOf(thresholds) },
      store,
      chat,
      sentry: sentryOf(config, clock),
      posthog:
        config.posthog === undefined ? unavailablePostHog : createPostHogClient(config.posthog),
      ciRuns: createCiRunStore(database),
      health: createHealthProbe(config.BACKEND_HEALTH_URL),
      batches: openBatchesOf(createContentQueue({ database, clock })),
      // One read of each provider in the first run of an hour; Railway's ports share one request.
      usage: createServiceUsage({
        ports: usagePortsOf(config, { clock, logger, services: createServiceStore(database) }),
        clock,
      }),
      growth: growthOf(database),
      editionIds: readEditions(config.EDITIONS_DIR).map(({ config: edition }) => edition.id),
      clock,
      logFailure,
    });
    await runTold({ monitor, store, chat, clock, logFailure }).catch((error: unknown) => {
      ownerTold = true;
      throw error;
    });
    // better-auth reads the system clock, so the codes expire by it.
    const cleaned = await cleanUpSignInCodes(database, new Date());
    logger.info(cleaned, 'sign-in codes cleaned up');
    if (config.r2 !== undefined) {
      const { deleted } = await cleanUpStudioVideos({
        database,
        files: r2MediaStore(config.r2, { clock }),
        clock,
      });
      logger.info({ deleted }, 'studio videos cleaned up');
    }
    logger.info('cron run done');
    return 0;
  } catch (error) {
    logger.error({ err: error }, 'cron run failed');
    await tellFailed('cron', error, { ownerTold });
    return 1;
  } finally {
    await database.close();
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) process.exitCode = await main();
