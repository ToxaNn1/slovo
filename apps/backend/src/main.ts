// The backend's entry point (`pnpm dev`, `pnpm start`).
import { existsSync } from 'node:fs';
import { join } from 'node:path';

import { openAppConfig, REPO_DIR } from '@slovo/language-pack/edition';
import { systemClock } from '@slovo/server-core';

import { createAppleRevoker, importAppleKey } from './account/apple-revoker';
import { createAppleVerifier } from './account/apple-verifier';
import { createGoogleVerifier } from './account/google-verifier';
import { createMailer } from './account/mailer';
import { ownerAlertsOf } from './alerts/owner-chat';
import { createTelegramBot } from './alerts/telegram-bot';
import { createWebAnalyticsClient } from './analytics/web-analytics';
import { createApp } from './app';
import { readConfig, ServerConfigSchema } from './config';
import { createDatabase } from './database/database';
import { deploymentPorts } from './deployment-ports';
import { createEasSource } from './development/eas-source';
import { createGitHubSource } from './development/github-source';
import { readEditions } from './edition/edition-folders';
import { createLogger } from './logger';
import { systemRandom } from './random';
import { sentryOf } from './quality/sentry-api';
import { createSentryReporter } from './sentry-reporter';
import { createNbuClient } from './services/nbu-client';
import { startServer } from './server';
import { createServiceStore } from './services/service-store';
import { usagePortsOf } from './services/usage-ports';
import { createVault, VAULT_OFF } from './services/vault';
import { createModelWriter } from './studio/generation/model-writer';
import { readRuntimeBuild } from './studio/freestyle/runtime-build';
import { httpRenderService } from './studio/render/http-render-service';
import { r2StudioFiles } from './studio/r2-studio-files';
import { settleCutOffWork } from './studio/studio-app';
import { memoryStudioFiles } from './studio/studio-fakes';
import type { StudioMessenger } from './studio/studio-ports';
import { createStudioMessenger } from './studio/telegram/telegram-messenger';

const config = readConfig(ServerConfigSchema, process.env);
const logger = createLogger();
const database = createDatabase(config.DATABASE_URL, logger);
const editions = readEditions(config.EDITIONS_DIR);
const appConfig = openAppConfig(REPO_DIR).config;
const ports = deploymentPorts(config, { clock: systemClock });
const mailer = createMailer(config.mail);
// The owner admin app as `pnpm --filter @slovo/admin build` leaves it; `pnpm dev:admin` serves it in Vite.
const adminDist = join(REPO_DIR, 'apps/admin/dist');
// The studio's page as `pnpm --filter @slovo/studio build` leaves it.
const studioDist = join(REPO_DIR, 'apps/studio/dist');

/** The studio's bot is the environment's: without TELEGRAM_BOT_TOKEN nothing is sent. */
function studioMessengerOf(groupId: string | undefined): StudioMessenger {
  const token = config.TELEGRAM_BOT_TOKEN;
  if (token === undefined) {
    return {
      postToGroup: () => Promise.resolve('off'),
      postAlbumToGroup: () => Promise.resolve('off'),
      tellOwner: () => Promise.resolve(false),
    };
  }
  const chatId = config.TELEGRAM_CHAT_ID;
  return createStudioMessenger({
    token,
    groupId,
    owner: chatId === undefined ? undefined : { bot: createTelegramBot({ token, chatId }), chatId },
  });
}
// Without the Sign in with Apple key a deleted Account stays authorised at Apple.
if (config.appleKey === undefined) {
  logger.warn(
    'APPLE_TEAM_ID, APPLE_KEY_ID and APPLE_PRIVATE_KEY are unset: Sign in with Apple is not revoked when an Account is deleted',
  );
}
const appleRevoker = createAppleRevoker({
  key: config.appleKey && (await importAppleKey(config.appleKey)),
  clock: systemClock,
});
// Sentry, or nothing without a DSN: the reports of 500s and the timings of served requests.
const sentry = await createSentryReporter(config.SENTRY_DSN, ports.sentryEnvironment);
const app = createApp({
  database,
  clock: systemClock,
  random: systemRandom,
  logger,
  app: appConfig,
  editions,
  mailer,
  alerts: ownerAlertsOf(database, config, logger),
  posthog: ports.posthog,
  webAnalytics: config.webAnalytics && createWebAnalyticsClient(config.webAnalytics),
  nbu: createNbuClient(),
  google: createGoogleVerifier({ clientIds: config.GOOGLE_CLIENT_IDS, clock: systemClock }),
  apple: createAppleVerifier({ clock: systemClock }),
  appleRevoker,
  github: createGitHubSource({
    token: config.GITHUB_TOKEN,
    repository: config.GITHUB_REPOSITORY,
    logger,
  }),
  eas: createEasSource({ token: config.EXPO_TOKEN, projectId: config.EAS_PROJECT_ID, logger }),
  authSecret: config.AUTH_SECRET,
  reporter: sentry,
  timings: sentry,
  trustedProxyHops: config.TRUSTED_PROXY_HOPS,
  edgeSecret: config.EDGE_SECRET,
  adminDist: existsSync(join(adminDist, 'index.html')) ? adminDist : undefined,
  // Студія Рупора, off while its variables are unset (ADR 0219).
  studio: config.studio && {
    host: config.studio.host,
    dist: existsSync(join(studioDist, 'index.html')) ? studioDist : undefined,
    passwordHash: config.studio.passwordHash,
    renderSecret: config.studio.render?.secret,
    freestyleRuntime: readRuntimeBuild(REPO_DIR),
    ports: {
      writer: createModelWriter(config.studio.anthropicKey),
      messenger: studioMessengerOf(config.studio.telegramGroupId),
      // The R2 folder `studio/` of the Media Store's bucket; in memory in development without R2.
      files:
        config.r2 === undefined
          ? memoryStudioFiles()
          : r2StudioFiles(config.r2, { clock: systemClock }),
      renderer:
        config.studio.render &&
        httpRenderService(config.studio.render.url, config.studio.render.secret),
    },
  },
  sentry: sentryOf(config, systemClock),
  // «Сервіси» reads usage with the keys Якість and the Аналітика already hold.
  usage: usagePortsOf(
    { ...config, R2_ACCOUNT_ID: config.r2?.accountId, R2_BUCKET: config.r2?.bucket },
    { clock: systemClock, logger, services: createServiceStore(database) },
  ),
  ciToken: config.CI_HISTORY_TOKEN,
  mediaBase: config.mediaBase,
  mediaStore: ports.mediaStore,
  // Without VAULT_KEY the Vault is off: no Service entry is written.
  vault: config.VAULT_KEY === undefined ? VAULT_OFF : createVault(config.VAULT_KEY),
});
// A free-style video the last process was writing can never finish: settle it before serving.
if (config.studio) await settleCutOffWork(database);
const server = await startServer({ app, database, port: config.PORT });

// A host stops the server with SIGTERM before it replaces it; Ctrl-C sends SIGINT.
// The handlers come before the line that says the server listens: until a
// process has one, a signal ends it at once, without stopping the server.
for (const signal of ['SIGTERM', 'SIGINT'] as const) {
  process.once(signal, () => {
    logger.info({ signal }, 'stopping');
    server.stop().then(
      () => {
        logger.info('stopped');
      },
      (error: unknown) => {
        logger.error({ err: error }, 'the server did not stop cleanly');
        process.exitCode = 1;
      },
    );
  });
}
logger.info({ port: server.port }, 'listening');
