// `pnpm cron`: one run of the Cron service, hourly at :00 on Railway
// (.railway/railway.ts): the alert checks (the Services' limits included), the
// daily digest after 09:00 Kyiv, then the messages to the owner's Telegram
// chat, one of them when a check or the whole run fails; then the cleanup of expired Sign-in codes and their emails, and the
// studio's cleanup of its невдалі videos in R2. A run then exits.
import { fileURLToPath } from 'node:url';

import {
  createMonitor,
  createServiceUsage,
  systemClock,
  thresholdsOf,
  type HealthProbe,
  type Monitor,
  type OpenBatches,
  type OwnerChat,
} from '@slovo/server-core';

import { cleanUpSignInCodes } from '../account/authenticator';
import { createPostHogClient, unavailablePostHog } from '../analytics/posthog-client';
import { CronConfigSchema, readConfig } from '../config';
import { createContentQueue } from '../content/content-queue';
import { createDatabase } from '../database/database';
import { readEditions } from '../edition/edition-folders';
import { createLogger } from '../logger';
import { r2MediaStore } from '../media/media-store';
import { createCiRunStore } from '../quality/ci-run-store';
import { sentryOf } from '../quality/sentry-api';
import { createServiceStore } from '../services/service-store';
import { usagePortsOf } from '../services/usage-ports';
import { cleanUpStudioVideos } from '../studio/library/cleanup';
import { createAlertStore, createAlertThresholdStore } from './alert-store';
import { ownerChatOf } from './owner-chat';

/** How long the health check may take before the backend counts as down. */
const HEALTH_TIMEOUT_MS = 10_000;

/** Whether the health URL answers 2xx; with no URL, the backend counts as up. */
export function createHealthProbe(url: string | undefined, fetchWith = fetch): HealthProbe {
  return {
    async up() {
      if (url === undefined) return true;
      try {
        const response = await fetchWith(url, { signal: AbortSignal.timeout(HEALTH_TIMEOUT_MS) });
        return response.ok;
      } catch {
        return false;
      }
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

/**
 * Runs the monitor, and tells the owner's chat at once when the run itself
 * fails, as when the database is out of reach: no alert can be kept then, so
 * the message goes straight to the chat. The run's error is thrown on.
 */
export async function runTold({
  monitor,
  chat,
  logFailure,
}: {
  monitor: Monitor;
  chat: OwnerChat;
  logFailure: (message: string, error: unknown) => void;
}): Promise<void> {
  try {
    await monitor.run();
  } catch (error) {
    try {
      await chat.send({ kind: 'alert', alert: { kind: 'checks-failed', checks: 'all' } });
    } catch (chatError) {
      logFailure('the owner was not told of the failed run', chatError);
    }
    throw error;
  }
}

async function main(): Promise<number> {
  const config = readConfig(CronConfigSchema, process.env);
  const logger = createLogger();
  const database = createDatabase(config.DATABASE_URL, logger);
  const clock = systemClock;
  try {
    const thresholds = createAlertThresholdStore(database);
    const chat = ownerChatOf(config, logger);
    const logFailure = (message: string, error: unknown) => {
      logger.error({ err: error }, message);
    };
    const monitor = createMonitor({
      settings: { thresholds: () => thresholdsOf(thresholds) },
      store: createAlertStore(database),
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
      editionIds: readEditions(config.EDITIONS_DIR).map(({ config: edition }) => edition.id),
      clock,
      logFailure,
    });
    await runTold({ monitor, chat, logFailure });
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
    return 1;
  } finally {
    await database.close();
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) process.exitCode = await main();
